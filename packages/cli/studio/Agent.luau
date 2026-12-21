-- The Agent button authorizes requests only for this open Edit-mode preview.
local Inspect = require(script.Parent.Inspect)
local Capture = require(script.Parent.Capture)
local http = game:GetService("HttpService")
local Agent = {}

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

local function interact(widget, cmd)
	local size = widget.AbsoluteSize
	assert(integer(cmd.x, 0, size.X - 1) and integer(cmd.y, 0, size.Y - 1), "ERR_BOUNDS")
	local input = game:GetService("UserInputService"):CreateVirtualInput(widget)
	assert(input, "ERR_INPUT")
	local point = Vector2.new(cmd.x, cmd.y)
	input:SendMousePosition(point)
	if cmd.action == "click" then
		input:SendMouseButton(point, Enum.UserInputType.MouseButton1, true)
		input:SendMouseButton(point, Enum.UserInputType.MouseButton1, false)
	elseif cmd.action == "scroll" then
		assert(integer(cmd.wheel, -10, 10) and cmd.wheel ~= 0, "ERR_BOUNDS")
		input:SendPointerAction(point, { Wheel = cmd.wheel })
	end
	task.wait(0.2)
end

local function execute(view, widget, cmd, live)
	assert(live(), "ERR_CHANGED")
	local action = cmd.action
	if action == "hover" or action == "click" or action == "scroll" then
		interact(widget, cmd)
	else
		assert(action == "inspect" or action == "screenshot", "ERR_COMMAND")
	end
	assert(live() and view.document, "ERR_CHANGED")
	local report = Inspect.read(view.host, view.document.presence)
	if action == "screenshot" then
		assert(not report.truncated, "ERR_TOO_LARGE")
		report.rgba = Capture.read(view.host, live)
	end
	assert(live(), "ERR_CHANGED")
	return report
end

function Agent.bind(marker, widget, current)
	local closed, busy, last = false, false, nil
	local changed
	local function receive(value)
		if closed or busy or #value > 256 then return end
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
			assert(#raw <= 256, "ERR_COMMAND")
			local cmd = http:JSONDecode(raw)
			assert(type(cmd.ticket) == "string" and #cmd.ticket == 36 and cmd.ticket:match("^[%x%-]+$"), "ERR_COMMAND")
			local success, result = pcall(execute, view, widget, cmd, live)
			if not success then
				local code = tostring(result):match("ERR_[A-Z_]+")
				result = { error = code or (cmd.action == "screenshot" and "ERR_CAPTURE_UNAVAILABLE" or "ERR_INPUT") }
			end
			if not closed and (not success or live()) then post(url .. cmd.ticket, result) end
		end)
		busy = false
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
		added:Disconnect()
		removed:Disconnect()
		if changed then changed:Disconnect() end
	end
end

return Agent
