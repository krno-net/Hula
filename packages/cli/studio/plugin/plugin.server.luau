-- Open only on an explicit click. Requiring the connected app executes trusted project code.
local RunService = game:GetService("RunService")
local Live = require(script.Live)
if not RunService:IsEdit() then
	Live.play()
	return
end
local stopLive = Live.edit()

local limits = require(script.Protocol).limits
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

local stories = toolbar:CreateButton("HulaStories", "Cycle through App and the entry's named Previews", "", "Next preview")
stories.ClickableWhenViewportHidden = true
stories.Enabled = false
local selected, names, current, override = "App", {}, nil, ""
local tools = require(script.DevTools).bind(plugin, toolbar, widget, function()
	return current and current()
end, function(css)
	local view = current and current()
	if not view or not view.render then return false, "Open a running preview first." end
	if type(css) ~= "string" or #css > limits.maxCssBytes then return false, "CSS must fit in 16 KiB." end
	override = css
	view.render()
	return true, "Applied to this preview."
end)

local function readSources(marker)
	if marker:GetAttribute("Inspector") == false then return nil end
	local source = marker:FindFirstChild("Sources")
	if source and source:IsA("StringValue") and #source.Value <= limits.maxSourceBytes then
		local http = game:GetService("HttpService")
		local ok, index = pcall(http.JSONDecode, http, source.Value)
		if ok and type(index) == "table" then return index end
	end
	return {}
end

local function mount(view, session, marker)
	local core = session.core
	local host = Instance.new("Frame")
	view.host = host
	host.Size = UDim2.fromScale(1, 1)
	host.BackgroundTransparency = 1
	host.Parent = widget
	view.input = Input.bind(widget, host, tools.bounds)
	view.inputSize = tools.inputSize
	session.input = view.input
	if core.bindPreviewInput then
		view.unbindInput = core.bindPreviewInput(view.input)
	end
	local app, styles, previews = session.load()
	if view.closed then return end
	names = {}
	if type(previews) == "table" then
		local count = 0
		for name, component in previews do
			count += 1
			if count > 64 then break end
			if type(name) == "string" and name ~= "App" and #name <= 48 and name:match("^[%w_%-]+$") and type(component) == "function" then
				table.insert(names, name)
			end
		end
	end
	table.sort(names)
	stories.Enabled = #names > 0
	table.insert(names, 1, "App")
	if not table.find(names, selected) then selected = "App" end
	if selected ~= "App" then app = previews[selected] end
	widget.Title = title .. " / " .. selected
	local create = core.Hula.createElement
	view.root = session.renderer.createRoot(host)
	view.device = tools.device
	local props = {
		styles = styles,
		previewSources = readSources(marker),
		previewState = if marker:GetAttribute("PreserveState") then session.state else nil,
		debug = marker:GetAttribute("Profile") == true,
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
			tools.error(tostring(message))
			warn("[Hula] " .. tostring(message))
		end,
	}
	view.render = function()
		local nextProps = table.clone(props)
		nextProps.css = if override ~= "" then {override} else nil
		view.root:render(create(core.HulaProvider, nextProps, create(app)))
	end
	view.render()
end

local function start(marker, live)
	local diagnostics = marker:FindFirstChild("Diagnostics")
	local function showDiagnostics()
		tools.error(if diagnostics then diagnostics.Value else "")
	end
	local diagnosticChange = diagnostics and diagnostics.Changed:Connect(showDiagnostics)
	showDiagnostics()
	local runner = Reload.listen(live, storage, function(view, session)
		showDiagnostics()
		mount(view, session, marker)
	end, function(message)
		tools.error(tostring(message))
		widget.Title = title .. " (load error, see Output)"
		warn("[Hula] " .. tostring(message))
	end, function(session)
		session.services.UserInputService = Input.service(session.services.UserInputService, function() return session.input end)
	end)
	current = runner.current
	tools.device(marker:GetAttribute("Device") or "fit")
	local nextStory = stories.Click:Connect(function()
		if #names < 2 then return end
		selected = names[(table.find(names, selected) or 1) % #names + 1]
		runner.queue("full")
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
		current = nil
		selected, names, override = "App", {}, ""
		nextStory:Disconnect()
		stories.Enabled = false
		if diagnosticChange then diagnosticChange:Disconnect() end
		tools.error("")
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
	stopLive()
	click:Disconnect()
	visibility:Disconnect()
	reset()
	tools.destroy()
end)
