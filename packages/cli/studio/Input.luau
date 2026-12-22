-- The preview's transparent root receives widget input without intercepting native controls.
local Input = {}

-- Release can arrive through InputEnded, the originating InputObject, or window blur.
function Input.tracker(emit, buttons)
	local active = {}
	local function finish(key, input, release)
		local record = active[key]
		if not record or record.input ~= input then return end
		active[key] = nil
		if record.connection then record.connection:Disconnect() end
		emit(release or input, record.processed)
	end
	-- A GUI mouse-up can have its own InputObject. Only the ordered widget
	-- event matches by button. Delayed state callbacks must match the press.
	local function ended(key, input)
		local record = active[key]
		if not record then return end
		finish(key, if buttons[key] then record.input else input, input)
	end
	local function leave()
		for key in buttons do
			local record = active[key]
			if record then finish(key, record.input) end
		end
	end
	local function begin(key, input, processed)
		if active[key] then finish(key, active[key].input) end
		local record = { input = input, processed = processed }
		active[key] = record
		return record
	end
	local function clear()
		for key, record in active do finish(key, record.input) end
	end
	return { begin = begin, finish = finish, ended = ended, leave = leave, clear = clear,
		held = function(key) return active[key] ~= nil end }
end

-- Only the isolated copy of @rbxts/services sees this adapter. Keep unrelated
-- service methods bound to their real receiver. Never change the game service.
function Input.service(real, source)
	local service = {
		IsKeyDown = function(_, key) return source().held(key) end,
		IsMouseButtonPressed = function(_, button) return source().held(button) end,
		GetMouseLocation = function() return source().mouse() end,
		GetFocusedTextBox = function() return source().focused() end,
	}
	local signals = { InputBegan = "began", InputChanged = "changed", InputEnded = "ended" }
	return setmetatable(service, { __index = function(_, name)
		if signals[name] then return source()[signals[name]] end
		local member = real[name]
		if type(member) == "function" then
			return function(_, ...) return member(real, ...) end
		end
		return member
	end })
end

function Input.bind(widget, host, bounds)
	local began, changed, ended = Instance.new("BindableEvent"), Instance.new("BindableEvent"), Instance.new("BindableEvent")
	local types = Enum.UserInputType
	local tracker = Input.tracker(function(input, processed) ended:Fire(input, processed) end, {
		[types.MouseButton1] = true, [types.MouseButton2] = true, [types.MouseButton3] = true,
	})
	local boxes = {}
	local focus
	local function add(child)
		if not child:IsA("TextBox") then return end
		boxes[child] = {
			child.Focused:Connect(function() focus = child end),
			child.FocusLost:Connect(function() if focus == child then focus = nil end end),
		}
	end
	local function remove(child)
		if not boxes[child] then return end
		for _, signal in boxes[child] do signal:Disconnect() end
		boxes[child] = nil
		if focus == child then focus = nil end
	end
	local function focused()
		if focus and focus:IsDescendantOf(host) and focus:IsFocused() then return focus end
		return nil
	end
	local function key(input)
		local kind = input.UserInputType
		if kind == Enum.UserInputType.Keyboard then return input.KeyCode end
		if kind == Enum.UserInputType.Touch then return input end
		return kind
	end
	local function start(input)
		local processed = input.UserInputType == Enum.UserInputType.Keyboard and focused() ~= nil
		local id = key(input)
		local record = tracker.begin(id, input, processed)
		local function check()
			local state = input.UserInputState
			if state == Enum.UserInputState.End or state == Enum.UserInputState.Cancel then tracker.finish(id, input) end
		end
		record.connection = input:GetPropertyChangedSignal("UserInputState"):Connect(check)
		began:Fire(input, processed)
		check()
	end
	local signals = {
		host.InputBegan:Connect(start),
		host.InputChanged:Connect(function(input) changed:Fire(input, false) end),
		host.InputEnded:Connect(function(input) tracker.ended(key(input), input) end),
		-- A device preset can be smaller or larger than the dock.
		host.MouseLeave:Connect(tracker.leave),
		bounds.MouseLeave:Connect(tracker.leave),
		host.DescendantAdded:Connect(add),
		host.DescendantRemoving:Connect(remove),
		widget.WindowFocusReleased:Connect(function()
			tracker.clear()
		end),
	}
	return {
		began = began.Event, changed = changed.Event, ended = ended.Event,
		held = tracker.held, focused = focused,
		mouse = function() return widget:GetRelativeMousePosition() end,
		destroy = function()
			for _, signal in signals do signal:Disconnect() end
			for child in boxes do remove(child) end
			tracker.clear()
			began:Destroy()
			changed:Destroy()
			ended:Destroy()
		end,
	}
end

return Input
