-- Runs game code so it can be replaced while a playtest runs. Only `hula dev` serves this module,
-- and outside a Studio playtest it runs every module once, untouched.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local HttpService = game:GetService("HttpService")

local Hot = {}
local live = RunService:IsStudio() and RunService:IsRunning()
local client = RunService:IsClient()
local shipped = ReplicatedStorage:WaitForChild("rbxts_include")

local Plan = require(script:WaitForChild("Plan"))
local Scopes = live and require(script:WaitForChild("Scopes"))
local Refresh = live and client and require(script:WaitForChild("Refresh"))
local Look = live and client and require(script:WaitForChild("Look"))

local loadSeconds = 10 -- a module that never finishes must not block the next save
local roots = {} -- { instance, name }
local session -- everything one start of the game code created
local staged -- records being replaced, until all of them loaded
local booting, busy = false, false
local defining, defined -- the copy being required and the body it handed over
local updates, last = 0, nil -- finished reloads, for tools that wait for one
local import

local function plainRuntime()
	return setmetatable({ hot = function(_, value) return value end }, { __index = require(shipped.RuntimeLib) })
end

local function findRoots()
	for _, root in HttpService:JSONDecode(script:GetAttribute("Roots") or "[]") do
		local item, first = game:GetService(root.path[1]), 2
		if client and root.path[2] == "StarterPlayerScripts" then
			item, first = game:GetService("Players").LocalPlayer:WaitForChild("PlayerScripts"), 3
		end
		if not (client and root.name == "server") then
			for i = first, #root.path do item = item:WaitForChild(root.path[i]) end
			table.insert(roots, { instance = item, name = root.name })
		end
	end
end

local function rootOf(item)
	for _, root in roots do
		if item:IsDescendantOf(root.instance) then return root end
	end
	return nil
end

-- "client/site/Header", also used as the script name so errors say where they came from.
local function nameOf(item)
	local root = rootOf(item)
	local path = item.Name
	local parent = item.Parent
	while root and parent and parent ~= root.instance do
		path = parent.Name .. "/" .. path
		parent = parent.Parent
	end
	return if root then root.name .. "/" .. path else item:GetFullName()
end

-- Find the same package in the copy this session uses.
local function translate(item)
	if session.include == shipped then return item end
	local path = {}
	while item ~= shipped do
		table.insert(path, 1, item.Name)
		item = item.Parent
	end
	local found = session.include
	for _, name in path do found = found:WaitForChild(name) end
	return found
end

local function newRecord(def)
	return { def = def, imports = {}, importers = {}, waiters = {}, pending = {} }
end

local function lookup(def)
	return (staged and staged[def]) or session.records[def]
end

-- Work started while a module loads ends with that module. Later work ends with the client.
local function own(record, cleanup)
	table.insert(if record.loading then record.scope.cleanups else session.cleanups, cleanup)
end

local function owning(record, result, name, unmount)
	return function(...)
		local value = result[name](...)
		own(record, function() unmount(value) end)
		return value
	end
end

local function package(record, item)
	item = translate(item)
	local result = session.runtime.import(session.include, item)
	if item == session.renderer then
		local function unmount(root) root:unmount() end
		return setmetatable({
			createRoot = owning(record, result, "createRoot", unmount),
			createBlockingRoot = owning(record, result, "createBlockingRoot", unmount),
			createLegacyRoot = owning(record, result, "createLegacyRoot", unmount),
		}, { __index = result })
	elseif item == session.core then
		if not session.followed then
			session.followed = true
			Look.follow(result)
		end
		return setmetatable({
			mount = owning(record, result, "mount", function(handle) handle.unmount() end),
			onUnload = function(cleanup) own(record, cleanup) end,
		}, { __index = result })
	end
	return result
end

-- "./util" starts at the script that asked, not at this one.
local function beside(def, path)
	local item = if path:sub(1, 5) == "@self" then def else def.Parent
	for part in path:gmatch("[^/]+") do
		if part == ".." then
			item = item.Parent
		elseif part ~= "." and part ~= "@self" then
			item = item:WaitForChild(part, 5) or error(`{nameOf(def)} cannot find {path}`, 0)
		end
	end
	return item
end

local function requireFor(record)
	return function(target)
		if type(target) == "string" and (target:sub(1, 1) == "." or target:sub(1, 5) == "@self") then
			target = beside(record.def, target)
		end
		if typeof(target) ~= "Instance" then return require(target) end
		if rootOf(target) then return import(record, target) end
		if target:IsDescendantOf(shipped) then return package(record, target) end
		return require(target)
	end
end

local function runtimeFor(record)
	return setmetatable({
		import = function(_, target, ...)
			for _, name in { ... } do target = target:WaitForChild(name) end
			if rootOf(target) then return import(record, target) end
			if target:IsDescendantOf(shipped) then return package(record, target) end
			return session.runtime.import(record.def, target)
		end,
		hot = function(name, value, signature)
			local refresh = session.refresh
			return if refresh then refresh.register(record.def, name, value, signature, record.pending) else value
		end,
	}, { __index = session.runtime })
end

local function instanceFor(record)
	return setmetatable({
		new = function(class, parent)
			local item = Instance.new(class)
			item:AddTag(Scopes.tag)
			if record.loading then item:AddTag(record.scope.tag) end
			item.Parent = parent
			return item
		end,
	}, { __index = Instance })
end

local function evaluate(record)
	record.state = "loading"
	local def = record.def
	local copy = def:Clone()
	copy:ClearAllChildren()
	copy.Name = nameOf(def)
	defining, defined = copy, nil
	local ok, result = pcall(require, copy)
	local body = defined
	defining, defined = nil, nil
	if body then
		record.scope = Scopes.take()
		record.loading = true
		ok, result = Scopes.run(record.scope, function()
			return body(def, runtimeFor(record), requireFor(record), instanceFor(record))
		end)
		record.loading = false
	elseif not ok then
		result = copy.Name .. " does not compile. The Output shows the line."
	end
	if ok then record.exports = result else record.message = tostring(result) end
	record.state = if ok then "loaded" else "failed"
	for _, waiter in record.waiters do task.spawn(waiter) end
	table.clear(record.waiters)
end

function import(importer, def)
	assert(def:IsA("ModuleScript"), "Expected a ModuleScript, got " .. def:GetFullName())
	local record = lookup(def)
	if not record then
		record = newRecord(def)
		session.records[def] = record
	end
	importer.imports[def] = true
	record.importers[importer.def] = true
	importer.waits = def
	if not record.state then
		evaluate(record)
		if not (staged and staged[def]) and session.refresh and #record.pending > 0 then
			session.refresh.commit(record.pending, function(run) run() end)
		end
	elseif record.state == "loading" then
		local step = record
		while step and step.waits do
			if step.waits == importer.def then
				error(`{nameOf(importer.def)} and {nameOf(def)} import each other`, 0)
			end
			step = lookup(step.waits)
		end
		table.insert(record.waiters, coroutine.running())
		coroutine.yield()
	end
	importer.waits = nil
	if record.state == "failed" then error(record.message, 0) end
	return record.exports
end

-- React starts its timers on the thread that asked for work. Keep them on one that outlives modules.
local function keepAlive(owner, run)
	return function(...)
		if coroutine.status(owner.thread) ~= "suspended" then return run(...) end
		local args, result = table.pack(...), nil
		assert(coroutine.resume(owner.thread, function()
			result = table.pack(pcall(run, table.unpack(args, 1, args.n)))
		end))
		if not result[1] then error(result[2], 0) end
		return table.unpack(result, 2, result.n)
	end
end

local function find(item, ...)
	for _, name in { ... } do item = item and item:FindFirstChild(name) end
	return item
end

local function start(include)
	local amount = 1
	for _, root in roots do
		for _, item in root.instance:GetDescendants() do
			if item:IsA("ModuleScript") then amount += 1 end
		end
	end
	Scopes.prepare(amount)
	local runtime = require(include.RuntimeLib)
	local fresh = { include = include, runtime = runtime, records = {}, cleanups = {}, host = Scopes.take() }
	local react = client and find(include, "node_modules", "@rbxts", "react")
	if react then
		local scheduler = runtime.import(include, find(include, "node_modules", "@rbxts-js", "Scheduler"))
		fresh.scheduler = scheduler
		scheduler.unstable_scheduleCallback = keepAlive(fresh.host, scheduler.unstable_scheduleCallback)
		fresh.refresh = Refresh.new(runtime.import(include, react))
		fresh.renderer = find(include, "node_modules", "@rbxts", "react-roblox")
		fresh.core = find(include, "node_modules", "@hula", "core", "out")
	end
	session = fresh
end

local function boot()
	while booting do task.wait() end
	if session then return end
	booting = true
	if client and not game:IsLoaded() then game.Loaded:Wait() end
	findRoots()
	start(shipped)
	booting = false
end

local function report(ok, mode, started, message)
	local result = { ok = ok, mode = mode, ms = math.round((os.clock() - started) * 1000), message = message }
	local line = `[Hula] {message}{if ok then ` ({result.ms} ms)` else ""}`
	if ok then print(line) else warn(line) end
	updates, last = updates + 1, result
	return result
end

-- React draws a new screen over several frames.
local function drawn(scheduler, seconds)
	local limit = os.clock() + seconds
	while scheduler and scheduler.unstable_getFirstCallbackNode() and os.clock() < limit do task.wait() end
end

local function sync(run)
	local renderer = session.renderer and session.runtime.import(session.include, session.renderer)
	if renderer then renderer.flushSync(run) else run() end
end

-- Unload everything the game code made, then run it again. The place and the players stay.
local function restart(reason)
	local started = os.clock()
	local old = session
	local entries = {}
	sync(function() Scopes.clean(old.cleanups) end)
	for _, record in old.records do
		if record.entry then table.insert(entries, record.def) end
		if record.scope then Scopes.clean(record.scope.cleanups) end
	end
	-- Let React finish the cleanup of effects before its threads go.
	drawn(old.scheduler, 1)
	for _, entry in entries do entry.Enabled = false end
	for _, record in old.records do
		if record.scope then Scopes.unload(record.scope) end
	end
	Scopes.unload(old.host)
	Scopes.destroyTagged(Scopes.tag)
	if old.include ~= shipped then old.include:Destroy() end
	local include = shipped:Clone()
	include.Name = "HulaInclude"
	include.Parent = if client then script else game:GetService("ServerStorage")
	start(include)
	for _, entry in entries do
		if entry.Parent then entry.Enabled = true end
	end
	local limit = os.clock() + 2
	local message
	repeat
		task.wait()
		local waiting = false
		for _, entry in entries do
			local record = session.records[entry]
			if entry.Parent and not (record and record.state ~= "running") then waiting = true end
			if record and record.state == "failed" then message = record.message end
		end
	until not waiting or message or os.clock() > limit
	if not message then drawn(session.scheduler, 5) end
	if session.refresh and session.refresh.broken() then
		session.broken = true
		message = "The first draw threw an error. The Output shows it."
	end
	if not client then script:SetAttribute("ServerStarts", (script:GetAttribute("ServerStarts") or 0) + 1) end
	if message then return report(false, "failed", started, `Restarted, but the start failed. {message}`) end
	return report(true, "restart", started, `Restarted the {if client then "client" else "server"}. {reason}`)
end

local function unloadStaged()
	for _, record in staged do
		if record.scope then Scopes.unload(record.scope) end
	end
	staged = nil
end

local function reload(defs)
	local started = os.clock()
	local names, changed = {}, {}
	for _, def in defs do
		if session.records[def] then
			changed[def] = true
			table.insert(names, nameOf(def))
		end
	end
	if #names == 0 then return report(true, "none", started, "Saved. No running code uses this yet.") end
	table.sort(names)
	local what = table.concat(names, ", ", 1, math.min(#names, 4)) .. (if #names > 4 then ` and {#names - 4} more` else "")
	for _, record in session.records do
		if record.state == "failed" then return restart(what .. " changed after an error.") end
	end
	if session.broken or (session.refresh and session.refresh.broken()) then
		return restart(what .. " changed after a drawing error.")
	end
	local order = Plan.order(session.records, changed, function(record)
		return session.refresh and record.state == "loaded" and session.refresh.accepts(record.exports)
	end)
	if not order then return restart(what .. " changed.") end

	staged = {}
	for _, def in order do
		staged[def] = newRecord(def)
		staged[def].importers = table.clone(session.records[def].importers)
	end
	local pending, replaced, hooksChanged = {}, false, false
	for _, def in order do
		local record = staged[def]
		if not record.state then task.spawn(evaluate, record) end
		local limit = os.clock() + loadSeconds
		while record.state == "loading" and os.clock() < limit do task.wait() end
		if record.state == "loading" then
			unloadStaged()
			return report(false, "failed", started, `Kept the old version of {what}. {nameOf(def)} was still loading after {loadSeconds} seconds.`)
		end
		if record.state == "failed" then
			local message = record.message
			unloadStaged()
			return report(false, "failed", started, `Kept the old version of {what}. {message}`)
		end
		local refresh = session.refresh
		if record.pending.replaced or (refresh.accepts(session.records[def].exports) and not refresh.accepts(record.exports)) then
			replaced = true
		end
		if type(record.exports) == "table" then
			for name in record.exports do
				if type(name) == "string" and name:find("^use%u") then hooksChanged = true end
			end
		end
		table.move(record.pending, 1, #record.pending, #pending + 1, pending)
	end
	if replaced then
		unloadStaged()
		return restart(what .. " changed what it exports.")
	end

	local old = {}
	for def, record in staged do
		local before = session.records[def]
		old[def] = before
		session.records[def] = record
		for dependency in before.imports do
			local target = lookup(dependency)
			if target and not record.imports[dependency] then target.importers[def] = nil end
		end
	end
	staged = nil
	local ok, kept = pcall(session.refresh.commit, pending, sync, hooksChanged)
	for _, record in old do
		if record.scope then Scopes.unload(record.scope) end
	end
	if not ok or session.refresh.broken() then
		session.broken = true
		return report(false, "failed", started, `{what} failed while drawing. Fix it and save. {if ok then "" else tostring(kept)}`)
	end
	return report(true, "refresh", started, `Updated {what}.{if kept then "" else " Its state started again."}`)
end

local function status()
	return { updates = updates, last = last, busy = busy }
end

-- One reload at a time. The Hula plugin and Studio tools call this through HulaHot.Live.
local function handle(action, payload)
	if action == "status" then return status() end
	if action == "wait" then
		local seen, limit = if type(payload) == "number" then payload else updates, os.clock() + 15
		while updates <= seen and os.clock() < limit do task.wait() end
		return status()
	end
	if action == "find" and Look then return Look.find(payload) end
	boot()
	while busy do task.wait() end
	busy = true
	local ok, result = pcall(function()
		if action == "restart" then return restart("Requested.") end
		assert(action == "reload" and type(payload) == "table", "Use status, wait, find, restart, or reload with a list of scripts")
		if client or script:GetAttribute("Server") then return reload(payload) end
		for _, def in payload do
			if session.records[def] then
				return report(true, "none", os.clock(), `The server still runs the old {nameOf(def)}. Set studioPreview.play to "server" to update it too.`)
			end
		end
		return { ok = true, mode = "none", ms = 0 }
	end)
	busy = false
	if ok then return result end
	staged = nil
	session.broken = true
	return report(false, "failed", os.clock(), "Reload failed. The next save restarts the code. " .. tostring(result))
end

function Hot.module(self, run)
	if self == defining then
		defined = run
		return true
	end
	if not live then return run(self, plainRuntime(), require, Instance) end
	-- A script outside this project required the module. It keeps this version until it runs again.
	boot()
	return import(newRecord(script), self)
end

function Hot.entry(self, run)
	if not live then return run(self, plainRuntime(), require, Instance) end
	boot()
	local record = newRecord(self)
	record.entry = true
	record.state = "running"
	session.records[self] = record
	local ok, message = xpcall(run, function(err)
		return if type(err) == "string" then debug.traceback(err, 2) else tostring(err)
	end, self, runtimeFor(record), requireFor(record), instanceFor(record))
	record.message = message
	record.state = if ok then "loaded" else "failed"
	if not ok then error(message, 0) end
end

if live then
	local channel = Instance.new("BindableFunction")
	channel.Name = if client then "Live" else "LiveServer"
	channel.OnInvoke = handle
	channel.Parent = script
	if client then
		script:GetAttributeChangedSignal("ServerStarts"):Connect(function() handle("restart") end)
	end
end

return Hot
