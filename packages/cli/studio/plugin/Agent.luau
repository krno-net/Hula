-- The Agent button authorizes requests only for this open Edit-mode preview.
local protocol = require(script.Parent.Protocol)
local Inspect = require(script.Parent.Inspect)
local Capture = require(script.Parent.Capture)
local http = game:GetService("HttpService")
local Agent = {}

local devices = protocol.devices
local limits = protocol.limits

local function post(url, data)
	local response = http:RequestAsync({
		Url = url, Method = "POST", Headers = { ["Content-Type"] = "application/json" },
		Body = http:JSONEncode(data),
	})
	assert(response.Success, "ERR_TRANSPORT")
	return response.Body
end

local function integer(n, low, high)
	return type(n) == "number" and n % 1 == 0 and n >= low and n <= high
end

local function pointInside(size, x, y)
	local maximum = limits.maxDimension - 1
	assert(integer(x, 0, math.min(size.X - 1, maximum)) and integer(y, 0, math.min(size.Y - 1, maximum)), "ERR_BOUNDS")
	return Vector2.new(x, y)
end

local function validateInput(cmd, size)
	if cmd.action == "key" then
		assert(type(cmd.key) == "string" and table.find(protocol.keys, cmd.key), "ERR_COMMAND")
	elseif cmd.action == "text" then
		local text = cmd.text
		assert(type(text) == "string" and #text > 0 and #text <= limits.maxTextBytes and utf8.len(text), "ERR_COMMAND")
		for _, code in utf8.codes(text) do
			assert(code >= 32 and (code < 127 or code > 159) and code ~= 0x2028 and code ~= 0x2029, "ERR_COMMAND")
		end
	else
		local point = pointInside(size, cmd.x, cmd.y)
		if cmd.action == "drag" then
			return point, pointInside(size, cmd.toX, cmd.toY)
		elseif cmd.action == "scroll" then
			assert(integer(cmd.wheel, -limits.maxWheel, limits.maxWheel) and cmd.wheel ~= 0, "ERR_BOUNDS")
		end
		return point
	end
end

local function release(held)
	if not held.up then return end
	local up = held.up
	held.up = nil
	if not pcall(up) then up() end
end

local function interact(view, widget, cmd, live, held)
	local host = view.host
	local size, origin = host.AbsoluteSize, host.AbsolutePosition
	local visible = view.inputSize()
	assert(visible, "ERR_OVERLAY")
	local point, destination = validateInput(cmd, size)
	local function toWidget(position)
		local p = position + origin - widget.AbsolutePosition
		return pointInside(visible, math.round(p.X), math.round(p.Y))
	end
	local function checkTarget()
		assert(live() and host.AbsoluteSize == size and host.AbsolutePosition == origin
			and view.inputSize() == visible, "ERR_CHANGED")
	end
	local input = game:GetService("UserInputService"):CreateVirtualInput(widget)
	assert(input, "ERR_INPUT")
	if cmd.action == "text" then
		local box = view.input and view.input.focused()
		assert(box and box:IsA("TextBox") and box:IsDescendantOf(view.host)
			and box.TextEditable and box:IsFocused(), "ERR_FOCUS")
		input:SendTextInput(cmd.text)
	elseif cmd.action == "key" then
		local key = Enum.KeyCode[cmd.key]
		input:SendKey(true, key, false)
		held.up = function() input:SendKey(false, key, false) end
	else
		point = toWidget(point)
		if destination then destination = toWidget(destination) end
		input:SendMousePosition(point)
		checkTarget()
		if cmd.action == "scroll" then
			input:SendPointerAction(point, { Wheel = cmd.wheel })
		elseif cmd.action == "click" or destination then
			local button = Enum.UserInputType.MouseButton1
			input:SendMouseButton(point, button, true)
			held.up = function() input:SendMouseButton(point, button, false) end
		end
		if destination then
			local start = point
			for step = 1, 8 do
				task.wait()
				checkTarget()
				local nextPoint = start:Lerp(destination, step / 8)
				input:SendMousePosition(nextPoint)
				point = nextPoint
			end
		end
	end
	release(held)
	task.wait(0.2)
end

local function inspect(view, live, preset)
	if preset then
		-- Let the provider's resize debounce and deferred restyle finish.
		task.wait(0.6)
		assert(live() and view.device() == preset, "ERR_CHANGED")
	end
	assert(live() and view.document, "ERR_CHANGED")
	local doc = view.document
	return Inspect.read(view.host, doc.presence, doc)
end

local function selectDevice(view, name, live)
	assert(live(), "ERR_CHANGED")
	assert(table.find(devices, name) and view.device and view.device(name) == true, "ERR_DEVICE")
end

local function auditDevices(view, widget, live)
	local original = view.device and view.device()
	assert(table.find(devices, original), "ERR_DEVICE")
	local reports = {}
	local selected
	local ok, message = pcall(function()
		for _, name in devices do
			selectDevice(view, name, live)
			selected = name
			reports[name] = inspect(view, live, name)
		end
	end)
	-- A closed dock resets itself. Leave a manual preset change alone.
	if widget.Enabled and view.device() == selected then
		assert(view.device(original) == true, "ERR_DEVICE")
	end
	if not ok then error(message) end
	assert(live(), "ERR_CHANGED")
	return reports
end

local function inputReport(view, widget, cmd, live, held)
	interact(view, widget, cmd, live, held)
	return inspect(view, live)
end

local handlers = {
	inspect = function(view, widget, cmd, live)
		return inspect(view, live)
	end,
	screenshot = function(view, widget, cmd, live)
		local report = inspect(view, live)
		assert(not report.truncated, "ERR_TOO_LARGE")
		report.rgba = Capture.read(view.host, live)
		return report
	end,
	device = function(view, widget, cmd, live)
		selectDevice(view, cmd.name, live)
		return inspect(view, live, cmd.name)
	end,
	["audit-devices"] = function(view, widget, cmd, live)
		return auditDevices(view, widget, live)
	end,
	hover = inputReport,
	click = inputReport,
	scroll = inputReport,
	drag = inputReport,
	key = inputReport,
	text = inputReport,
}

local function execute(view, widget, cmd, live, held)
	assert(live(), "ERR_CHANGED")
	local action = cmd.action
	local allowed = protocol.actions[action]
	local handle = handlers[action]
	assert(allowed and handle and not protocol.localActions[action], "ERR_COMMAND")
	for _, field in allowed do
		assert(cmd[field] ~= nil, "ERR_COMMAND")
	end
	for field in cmd do
		assert(field == "ticket" or field == "action" or table.find(allowed, field), "ERR_COMMAND")
	end
	local report = handle(view, widget, cmd, live, held)
	assert(live(), "ERR_CHANGED")
	return report
end

function Agent.bind(marker, widget, current)
	for name in protocol.actions do
		assert(handlers[name] and not protocol.localActions[name], "ERR_COMMAND")
	end
	for name in handlers do
		assert(protocol.actions[name], "ERR_COMMAND")
	end
	local closed, busy, last = false, false, nil
	local held = {}
	local changed, pending
	local function receive(value)
		if closed or #value > limits.maxCommandBytes then return end
		-- The next replay step can arrive while the previous POST finishes.
		if busy then pending = value return end
		local ok, request = pcall(http.JSONDecode, http, value)
		if not ok or type(request) ~= "table" or not integer(request.port, 1024, 65535) then return end
		local id = request.id
		local now = DateTime.now().UnixTimestampMillis
		if type(id) ~= "string" or #id ~= 36 or not id:match("^[%x%-]+$") or id == last then return end
		if not integer(request.expires, now + 1, now + 21000) then return end
		local view = current()
		local function live()
			return not closed and view and not view.closed and current() == view and widget.Enabled
				and game:GetService("RunService"):IsEdit() and DateTime.now().UnixTimestampMillis < request.expires
		end
		local url = "http://127.0.0.1:" .. request.port .. "/hula/" .. id .. "/"
		last, busy = id, true
		local delivered = pcall(function()
			local raw = post(url .. "claim", { version = 1 })
			assert(#raw <= limits.maxCommandBytes, "ERR_COMMAND")
			local cmd = http:JSONDecode(raw)
			assert(type(cmd.ticket) == "string" and #cmd.ticket == 36 and cmd.ticket:match("^[%x%-]+$"), "ERR_COMMAND")
			local success, result = pcall(execute, view, widget, cmd, live, held)
			if not success then
				pcall(release, held)
				local code = tostring(result):match("ERR_[A-Z_]+")
				result = { error = code or (cmd.action == "screenshot" and "ERR_CAPTURE_UNAVAILABLE" or "ERR_INPUT") }
			end
			if not closed and (not success or live()) then post(url .. cmd.ticket, result) end
		end)
		busy = false
		if pending and not closed then
			task.defer(receive, pending)
			pending = nil
		end
		if not delivered and not closed then warn("[Hula] Agent request failed. Check localhost HTTP access and retry.") end
	end
	local function connect()
		if changed then changed:Disconnect() end
		local feed = marker:FindFirstChild("AgentRequest")
		if feed and feed:IsA("StringValue") then
			changed = feed.Changed:Connect(receive)
			task.defer(receive, feed.Value)
		end
	end
	local added = marker.ChildAdded:Connect(connect)
	local removed = marker.ChildRemoved:Connect(connect)
	connect()
	return function()
		closed = true
		pending = nil
		pcall(release, held)
		added:Disconnect()
		removed:Disconnect()
		if changed then changed:Disconnect() end
	end
end

return Agent
