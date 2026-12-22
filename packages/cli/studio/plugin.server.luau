-- Open only on an explicit click. Requiring the connected app executes trusted project code.
local RunService = game:GetService("RunService")
if not RunService:IsEdit() then return end

local Presence = require(script.Presence)
local Agent = require(script.Agent)
local storage = game:GetService("ReplicatedStorage")
local server = game:GetService("ServerStorage")
local Reload = require(script.Reload)
local Input = require(script.Input)
local toolbar = plugin:CreateToolbar("Hula")
local button = toolbar:CreateButton("HulaPreview", "Preview this trusted Hula app in Edit mode", "", "Preview")
button.ClickableWhenViewportHidden = true
local refresh = toolbar:CreateButton("HulaReload", "Unload the preview and reload all Hula UI modules", "", "Reload")
refresh.ClickableWhenViewportHidden = true
refresh.Enabled = false
local agentButton = toolbar:CreateButton("HulaAgent", "Allow local inspection, screenshots and test input for this preview", "", "Agent")
agentButton.ClickableWhenViewportHidden = true
agentButton.Enabled = false
local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, true, 640, 420, 240, 160)
local widget = plugin:CreateDockWidgetPluginGuiAsync("HulaPreview", info)
local title = "Hula Preview"
widget.Title = title

local function mount(view, session, marker)
	widget.Title = title
	local core = session.core
	local host = Instance.new("Frame")
	view.host = host
	host.Size = UDim2.fromScale(1, 1)
	host.BackgroundTransparency = 1
	host.Parent = widget
	view.input = Input.bind(widget, host)
	session.input = view.input
	if core.bindPreviewInput then
		view.unbindInput = core.bindPreviewInput(view.input)
	end
	local app, styles = session.load()
	if view.closed then return end
	local create = core.Hula.createElement
	view.root = session.renderer.createRoot(host)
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

local function start(marker, live)
	local runner = Reload.listen(live, storage, function(view, session)
		mount(view, session, marker)
	end, function(message)
		widget.Title = title .. " (load error, see Output)"
		warn("[Hula] " .. tostring(message))
	end, function(session)
		session.services.UserInputService = Input.service(session.services.UserInputService, function() return session.input end)
	end)
	refresh.Enabled = true
	local clicked = refresh.Click:Connect(function() runner.queue("full") end)
	local function close()
		widget.Enabled = false
	end
	local lostMarker = marker.AncestryChanged:Connect(close)
	local lostLive = live.AncestryChanged:Connect(close)
	local unbindAgent
	agentButton.Enabled = marker:FindFirstChild("AgentRequest") ~= nil
	local toggle = agentButton.Click:Connect(function()
		if unbindAgent then
			unbindAgent()
			unbindAgent = nil
		else
			unbindAgent = Agent.bind(marker, widget, runner.current)
		end
		agentButton:SetActive(unbindAgent ~= nil)
	end)
	return function()
		toggle:Disconnect()
		clicked:Disconnect()
		refresh.Enabled = false
		if unbindAgent then unbindAgent() end
		agentButton:SetActive(false)
		agentButton.Enabled = false
		lostMarker:Disconnect()
		lostLive:Disconnect()
		runner.stop()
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
	local live = marker and (marker:FindFirstChild("Live") or storage:FindFirstChild("HulaLive"))
	if not RunService:IsEdit() or not marker or not live or not live:FindFirstChild("Revision") then
		widget.Enabled = false
		warn("[Hula] Enable studioPreview, start the updated hula dev and connect Rojo in Edit mode first.")
		return
	end
	button:SetActive(true)
	stop = start(marker, live)
end)
local click = button.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)
plugin.Unloading:Connect(function()
	click:Disconnect()
	visibility:Disconnect()
	reset()
end)
