-- Isolated roblox-ts runtime shared by the dock and the opt-in Play harness.
local Reload = {}

local function clone(source, parent, name)
	local copy = assert(source:Clone(), "Cannot clone " .. source:GetFullName())
	copy.Name = name
	copy.Parent = parent
	return copy
end

local function child(parent, path)
	for name in string.gmatch(path, "[^/]+") do
		parent = assert(parent:FindFirstChild(name), "Missing " .. name .. " under " .. parent:GetFullName())
	end
	return parent
end

local function create(live, storage)
	local root = Instance.new("Folder")
	root.Name = "HulaSession"
	local runtime
	local function drop(tree)
		if runtime then
			for _, module in tree:GetDescendants() do
				if _G[module] == runtime then _G[module] = nil end
			end
		end
		tree:Destroy()
	end
	local session = { count = 0, root = root, state = {} }
	function session.destroy()
		drop(root)
		runtime = nil
	end
	function session.init(adaptServices)
		local include = clone(child(storage, "rbxts_include"), root, "rbxts_include")
		clone(child(live, "Shared"), root, "TS")
		local modules = child(include, "node_modules")
		runtime = require(child(include, "RuntimeLib"))
		local import = runtime.import
		function runtime.import(context, target, ...)
			assert(runtime, "Preview closed")
			if target == storage then
				local name = ...
				assert(name == "rbxts_include" or name == "TS", "Unsupported preview import under ReplicatedStorage")
				target = root
			elseif not target:IsDescendantOf(root) then
				error("Unsupported absolute preview import from " .. target:GetFullName(), 2)
			end
			return import(context, target, ...)
		end
		session.renderer = runtime.import(script, child(modules, "@rbxts/react-roblox"))
		session.services = runtime.import(script, child(modules, "@rbxts/services"))
		-- Older Hula versions cache UserInputService at module initialization.
		if adaptServices then adaptServices(session) end
		session.core = runtime.import(script, child(modules, "@hula/core/out"))
	end
	function session.load()
		if session.client then drop(session.client) end
		session.client = clone(child(live, "Client"), root, "Client")
		session.count += 1
		local entry = child(session.client, live:GetAttribute("Entry"))
		assert(entry:IsA("ModuleScript"), "The preview entry must be a ModuleScript")
		local exports = runtime.import(script, entry)
		local app = exports.App
		assert(type(app) == "function", "Export function App() from the preview entry")
		return app, child(child(storage, "TS"), live:GetAttribute("Styles")), exports.Previews
	end
	return session
end

-- Merge Rojo bursts. A full invalidation always wins over a client edit.
function Reload.scope(previous, incoming)
	return if previous == "full" or incoming ~= "client" then "full" else "client"
end

function Reload.resetPart(view, name)
	local doc = view and not view.dirty and view.document
	local reset = doc and doc.reloadParts and doc.reloadParts[name]
	if type(reset) ~= "function" then return false end
	reset()
	return true
end

function Reload.listen(live, storage, mount, failed, adaptServices)
	local current, session, pending, scope
	local stopped = false
	local function dispose(full)
		local view = current
		current = nil
		if view then
			view.closed = true
			if view.timeout then task.cancel(view.timeout) end
			if view.loader then task.cancel(view.loader) end
			if view.unbind then view.unbind() end
			if view.root then
				local ok, message = pcall(function() view.root:unmount() end)
				if not ok then warn("[Hula] " .. tostring(message)) end
			end
			if view.unbindInput then view.unbindInput() end
			if view.input then view.input.destroy() end
			if view.host then view.host:Destroy() end
		end
		if full and session then
			session.destroy()
			session = nil
		end
	end
	local function reload()
		pending = nil
		-- RuntimeLib retains registered modules. Periodically drop its whole cache.
		local full = scope == "full" or not session or session.count >= 12 or (current and current.loader ~= nil)
		scope = nil
		dispose(full)
		if stopped then return end
		local view = {}
		current = view
		local function fail(message)
			if current ~= view then return end
			dispose(true)
			failed(message)
		end
		view.timeout = task.delay(10, function()
			view.timeout = nil
			fail("Timed out loading App. Check the preview entry and its imports.")
		end)
		view.loader = task.defer(function()
			local ok, message = pcall(function()
				if not session then
					session = create(live, storage)
					session.init(adaptServices)
				end
				if not view.closed then mount(view, session) end
			end)
			if current ~= view then return end
			view.loader = nil
			task.cancel(view.timeout)
			view.timeout = nil
			if not ok then fail(message) end
		end)
	end
	local function queue(kind)
		if stopped then return end
		scope = Reload.scope(scope, kind)
		if current then current.dirty = true end
		if pending then task.cancel(pending) end
		pending = task.delay(0.3, reload)
	end
	local revision = child(live, "Revision")
	local connection = revision.Changed:Connect(function(value)
		local name = string.match(value, "^part:([%w_%-]+):")
		if name and #name <= 64 then
			if not Reload.resetPart(current, name) then warn("[Hula] No active ReloadBoundary named " .. name) end
		elseif string.sub(value, 1, 7) == "client:" then
			queue("client")
		elseif string.sub(value, 1, 5) == "full:" then
			queue("full")
		end
	end)
	queue("full")
	return {
		current = function()
			if current and not current.dirty and current.document then return current end
			return nil
		end,
		queue = queue,
		stop = function()
			stopped = true
			connection:Disconnect()
			if pending then task.cancel(pending) end
			dispose(true)
		end,
	}
end

return Reload
