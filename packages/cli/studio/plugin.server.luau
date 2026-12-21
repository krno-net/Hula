-- Open only on an explicit click. Requiring the connected app executes trusted project code.
local RunService = game:GetService("RunService")
if not RunService:IsEdit() then return end

local Presence = require(script.Presence)
local Agent = require(script.Agent)
local storage = game:GetService("ReplicatedStorage")
local server = game:GetService("ServerStorage")
local starter = game:GetService("StarterPlayer")
local toolbar = plugin:CreateToolbar("Hula")
local button = toolbar:CreateButton("HulaPreview", "Preview this trusted Hula app in Edit mode", "", "Preview")
button.ClickableWhenViewportHidden = true
local agentButton = toolbar:CreateButton("HulaAgent", "Allow local inspection, screenshots and test input for this preview", "", "Agent")
agentButton.ClickableWhenViewportHidden = true
agentButton.Enabled = false
local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, true, 640, 420, 240, 160)
local widget = plugin:CreateDockWidgetPluginGuiAsync("HulaPreview", info)
local title = "Hula Preview"
widget.Title = title

local function child(parent, path)
	for name in string.gmatch(path, "[^/]+") do
		parent = assert(parent:FindFirstChild(name), "Missing " .. name .. " under " .. parent:GetFullName())
	end
	return parent
end

local function mount(view, marker)
	local include = child(storage, "rbxts_include")
	local runtime = require(child(include, "RuntimeLib"))
	local packages = child(include, "node_modules")
	local renderer = runtime.import(script, child(packages, "@rbxts/react-roblox"))
	local core = runtime.import(script, child(packages, "@hula/core/out"))
	local styles = child(child(storage, "TS"), marker:GetAttribute("Styles"))
	local entry = child(view.client, marker:GetAttribute("Entry"))
	assert(entry:IsA("ModuleScript"), "The preview entry must be a ModuleScript")
	local app = require(entry).App
	assert(type(app) == "function", "Export function App() from the preview entry")
	if view.closed then return end

	local host = Instance.new("Frame")
	view.host = host
	host.Size = UDim2.fromScale(1, 1)
	host.BackgroundTransparency = 1
	host.Parent = widget
	local create = core.Hula.createElement
	view.root = renderer.createRoot(host)
	view.root:render(create(core.HulaProvider, {
		styles = styles,
		className = "dark",
		enableZoom = false,
		onDocument = function(doc)
			if view.closed then return end
			view.document = doc
			if view.unbind then view.unbind() end
			view.unbind = Presence.bind(marker, doc.presence)
		end,
		onError = function(message)
			if view.closed then return end
			view.document = nil
			widget.Title = title .. " (render error, see Output)"
			warn("[Hula] " .. tostring(message))
		end,
	}, create(app)))
end

local function dispose(view)
	if not view then return end
	view.closed = true
	if view.timeout then task.cancel(view.timeout) end
	if view.loader then task.cancel(view.loader) end
	if view.unbind then view.unbind() end
	if view.root then
		local ok, message = pcall(function() view.root:unmount() end)
		if not ok then warn("[Hula] " .. tostring(message)) end
	end
	if view.host then view.host:Destroy() end
	if view.client then view.client:Destroy() end
end

local function start(marker, client)
	local signals = {}
	local current, pending
	local function disconnect()
		for _, signal in signals do signal:Disconnect() end
		table.clear(signals)
	end
	local function reload()
		pending = nil
		disconnect()
		if current then current.dirty = true end
		local function queue()
			if current then current.dirty = true end
			if pending then task.cancel(pending) end
			pending = task.delay(0.2, reload)
		end
		local function watch(signal)
			table.insert(signals, signal:Connect(queue))
		end
		watch(client.DescendantAdded)
		watch(client.DescendantRemoving)
		watch(marker.AttributeChanged)
		for _, module in client:GetDescendants() do
			if module:IsA("ModuleScript") then
				watch(module:GetPropertyChangedSignal("Source"))
				watch(module:GetPropertyChangedSignal("Name"))
			end
		end
		dispose(current)
		-- A fresh, detached client tree resets the ModuleScript cache for relative imports.
		-- LocalScripts never enter the DataModel. HulaProvider observes live CSS separately.
		local view = { client = client:Clone() }
		current = view
		widget.Title = title
		local function fail(message)
			dispose(view)
			current = nil
			widget.Title = title .. " (load error, see Output)"
			warn("[Hula] " .. tostring(message))
		end
		view.timeout = task.delay(10, function()
			view.timeout = nil
			fail("Timed out loading App. Check imports and avoid waiting for a player in Edit mode.")
		end)
		view.loader = task.defer(function()
			local ok, message = pcall(mount, view, marker)
			if current ~= view then return end
			view.loader = nil
			task.cancel(view.timeout)
			view.timeout = nil
			if not ok then fail(message) end
		end)
	end
	local function close()
		widget.Enabled = false
	end
	local lostMarker = marker.AncestryChanged:Connect(close)
	local lostClient = client.AncestryChanged:Connect(close)
	local unbindAgent
	agentButton.Enabled = marker:FindFirstChild("AgentRequest") ~= nil
	local toggle = agentButton.Click:Connect(function()
		if unbindAgent then
			unbindAgent()
			unbindAgent = nil
		else
			unbindAgent = Agent.bind(marker, widget, function()
				if current and not current.dirty and current.document then return current end
				return nil
			end)
		end
		agentButton:SetActive(unbindAgent ~= nil)
	end)
	pending = task.defer(reload)
	return function()
		toggle:Disconnect()
		if unbindAgent then unbindAgent() end
		agentButton:SetActive(false)
		agentButton.Enabled = false
		lostMarker:Disconnect()
		lostClient:Disconnect()
		if pending then task.cancel(pending) end
		disconnect()
		dispose(current)
		current = nil
	end
end

local stop
local function reset()
	if stop then stop() end
	stop = nil
	button:SetActive(false)
end

local visibility = widget:GetPropertyChangedSignal("Enabled"):Connect(function()
	reset()
	if not widget.Enabled then return end
	local marker = server:FindFirstChild("HulaPreview") or game:GetService("ServerScriptService"):FindFirstChild("HulaPreview")
	local scripts = starter:FindFirstChild("StarterPlayerScripts")
	local client = scripts and scripts:FindFirstChild("TS")
	if not RunService:IsEdit() or not marker or not client then
		widget.Enabled = false
		warn("[Hula] Enable studioPreview, start hula dev and connect Rojo in Edit mode first.")
		return
	end
	button:SetActive(true)
	stop = start(marker, client)
end)
local click = button.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)
plugin.Unloading:Connect(function()
	click:Disconnect()
	visibility:Disconnect()
	reset()
end)
