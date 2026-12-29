-- Carry script and stylesheet changes from Edit into the running playtest.
-- Edit watches the folders `hula dev` serves. The same plugin in the playtest writes the change
-- there and asks the live runtime to replace the modules that use it.
local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Live = {}

local serverOnly = { ServerScriptService = true, ServerStorage = true }

local function connections(target, use)
	local ok, service = pcall(game.GetService, game, "PluginConnectionService")
	if not ok or not service:CanHaveConnectionType(target) then return nil end
	-- A connection can be listed and announced as well. Only one callback may be bound to it.
	local seen = setmetatable({}, { __mode = "k" })
	local function once(connection)
		if connection.Type ~= target or seen[connection] then return end
		seen[connection] = true
		use(connection)
	end
	local added = service.Connected:Connect(once)
	for _, connection in service:GetPluginConnectionsOfType(target) do once(connection) end
	return added
end

local function textOf(item)
	return if item:IsA("LuaSourceContainer") then "Source" elseif item:IsA("StringValue") then "Value" else nil
end

local function pathOf(item)
	local path = {}
	while item and item ~= game do
		table.insert(path, 1, if item.Parent == game then item.ClassName else item.Name)
		item = item.Parent
	end
	return if item then path else nil
end

local function watch(root, changed)
	local watched = {}
	local function add(item)
		local property = textOf(item)
		local path = pathOf(item)
		if not property or not path or watched[item] then return end
		local signal = item:GetPropertyChangedSignal(property):Connect(function() changed(item, path) end)
		-- A removed item has left the tree when its event arrives, so remember where it was.
		watched[item] = { signal = signal, path = path }
	end
	local added = root.DescendantAdded:Connect(function(item)
		add(item)
		if watched[item] then changed(item, watched[item].path) end
	end)
	local removed = root.DescendantRemoving:Connect(function(item)
		local entry = watched[item]
		if not entry then return end
		entry.signal:Disconnect()
		watched[item] = nil
		changed(item, entry.path, true)
	end)
	for _, item in root:GetDescendants() do add(item) end
	return function()
		added:Disconnect()
		removed:Disconnect()
		for _, entry in watched do entry.signal:Disconnect() end
	end
end

function Live.edit()
	local tests = {}
	local latest = {} -- the last change of each path, for a playtest that was still starting
	local queued, stops = {}, {}
	local flushing

	local function send(connection, messages)
		for _, message in messages do connection:SendMessage(HttpService:JSONEncode(message)) end
		connection:SendMessage('{"op":"apply"}')
	end
	local function flush()
		flushing = nil
		local messages = {}
		for _, message in queued do table.insert(messages, message) end
		table.clear(queued)
		for connection in tests do send(connection, messages) end
	end
	local function changed(item, path, removed)
		local key = table.concat(path, "/")
		local message = { op = if removed then "drop" else "put", path = path, class = item.ClassName }
		if not removed then message.text = item[textOf(item)] end
		queued[key] = message
		latest[key] = { at = os.clock(), message = message }
		-- One save can touch several files.
		if not flushing then flushing = task.delay(0.05, flush) end
	end
	local function stopWatching()
		for _, stop in stops do stop() end
		table.clear(stops)
	end
	local start
	function start(hot)
		stopWatching()
		table.insert(stops, watch(hot, changed)) -- line numbers for the inspector
		local moved = hot:GetAttributeChangedSignal("Roots"):Connect(function() start(hot) end)
		table.insert(stops, function() moved:Disconnect() end)
		local ok, roots = pcall(HttpService.JSONDecode, HttpService, hot:GetAttribute("Roots") or "[]")
		for _, root in if ok then roots else {} do
			local item = game
			for _, name in root.path do item = item and item:FindFirstChild(name) end
			if item then table.insert(stops, watch(item, changed)) end
		end
	end

	-- Rojo may still be adding the folders when HulaHot appears.
	local added = ReplicatedStorage.ChildAdded:Connect(function(item)
		if item.Name == "HulaHot" then task.delay(1, start, item) end
	end)
	local gone = ReplicatedStorage.ChildRemoved:Connect(function(item)
		if item.Name == "HulaHot" then stopWatching() end
	end)
	local current = ReplicatedStorage:FindFirstChild("HulaHot")
	if current then start(current) end

	local connected = connections(Enum.PluginConnectionTargetType.Test, function(connection)
		-- Sending while Studio still creates the playtest can freeze it. Wait until its plugin says hello.
		connection:BindToMessage(function(text)
			local hello = HttpService:JSONDecode(text)
			tests[connection] = true
			local missed = {}
			for _, change in latest do
				if os.clock() - change.at > hello.age then continue end
				local message = table.clone(change.message)
				message.again = true
				table.insert(missed, message)
			end
			if #missed > 0 then send(connection, missed) end
		end)
		connection:GetPropertyChangedSignal("Connected"):Once(function() tests[connection] = nil end)
	end)
	return function()
		stopWatching()
		added:Disconnect()
		gone:Disconnect()
		if connected then connected:Disconnect() end
		if flushing then task.cancel(flushing) end
	end
end

-- Write one change into this side of the playtest. Returns the script or value it touched.
local function write(message)
	local server, path = RunService:IsServer(), message.path
	if not server and serverOnly[path[1]] then return nil end
	local parent, first = game:GetService(path[1]), 2
	local mine = server
	if not server and path[2] == "StarterPlayerScripts" then
		parent, first, mine = game:GetService("Players").LocalPlayer:WaitForChild("PlayerScripts"), 3, true
	end
	for i = first, #path - 1 do
		local child = parent:FindFirstChild(path[i])
		if not child and not mine then child = parent:WaitForChild(path[i], 2) end
		if not child then
			child = Instance.new("Folder")
			child.Name = path[i]
			child.Parent = parent
		end
		parent = child
	end
	local name = path[#path]
	local item = parent:FindFirstChild(name)
	if message.op == "drop" then
		if item and mine then item:Destroy() end
		return nil
	end
	-- The server creates shared files. They reach the client a moment later.
	if not item and not mine then item = parent:WaitForChild(name, 2) end
	local created = not item or item.ClassName ~= message.class
	if created then
		local old = item
		item = Instance.new(message.class)
		item.Name = name
		if old then
			for _, child in old:GetChildren() do child.Parent = item end
			old:Destroy()
		end
	end
	local property = textOf(item)
	if message.again then
		-- Equal text can mean the server wrote it after this client had already run the old version.
		if item[property] == message.text then return if item:GetAttribute("HulaLate") then item else nil end
		if server then item:SetAttribute("HulaLate", true) end
	end
	item[property] = message.text
	if created then item.Parent = parent end
	return item
end

function Live.play()
	local started = os.clock()
	-- Other places have no live runtime, so they get no connection either.
	if not ReplicatedStorage:WaitForChild("HulaHot", 30) then return end
	local changes = {}
	local function apply()
		local modules, styles = {}, {}
		for _, message in changes do
			local ok, item = pcall(write, message)
			if not ok then
				warn(`[Hula] Could not update {table.concat(message.path, "/")}. {item}`)
			elseif item and item:IsA("StringValue") then
				if message.path[2] ~= "HulaHot" then table.insert(styles, item.Name) end
			elseif item then
				table.insert(modules, item)
			end
		end
		table.clear(changes)
		local server = RunService:IsServer()
		if #styles > 0 and not server then print(`[Hula] Updated {table.concat(styles, ", ")}.`) end
		local hot = ReplicatedStorage:FindFirstChild("HulaHot")
		local channel = hot and hot:FindFirstChild(if server then "LiveServer" else "Live")
		if #modules > 0 and channel then channel:Invoke("reload", modules) end
	end
	connections(Enum.PluginConnectionTargetType.Edit, function(connection)
		connection:BindToMessage(function(text)
			local message = HttpService:JSONDecode(text)
			if message.op == "apply" then apply() else table.insert(changes, message) end
		end)
		-- Studio copies the place a few seconds before plugins run in the playtest.
		connection:SendMessage(HttpService:JSONEncode({ age = os.clock() - started + 10 }))
	end)
end

return Live
