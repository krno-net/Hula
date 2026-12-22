-- Studio preview tools live outside the rendered tree and survive app remounts.
local DevTools = {}
local Tools = {}
Tools.__index = Tools

local presets = {
	desktop = { 1280, 720 },
	tablet = { 768, 1024 },
	mobile = { 390, 844 },
}
local gap, row, fontSize, rail = 8, 28, 14, 12
local overlayZ = 1100 -- Above the renderer's maximum CSS z-index.
local cssLimit = 16384

function DevTools.bind(plugin, toolbar, widget, current, applyCSS)
	local info = DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, true, 360, 540, 300, 360)
	local panel = plugin:CreateDockWidgetPluginGuiAsync("HulaDevTools", info)
	panel.Title = "Hula DevTools"
	local toggle = toolbar:CreateButton("HulaDevTools", "Inspect elements, resize Preview and apply CSS", "", "DevTools")
	toggle.ClickableWhenViewportHidden = true

	local self = setmetatable({
		widget = widget, panel = panel, toggle = toggle, current = current, applyCSS = applyCSS,
		connections = {}, colors = {}, buttons = {}, preset = "fit",
	}, Tools)
	self:buildPanel()
	self:buildOverlay()
	self:listen(toggle.Click, function() panel.Enabled = not panel.Enabled end)
	self:listen(widget:GetPropertyChangedSignal("Enabled"), function() self:visibility() end)
	self:listen(panel:GetPropertyChangedSignal("Enabled"), function() self:visibility() end)
	self:listen(settings().Studio.ThemeChanged, function() self:theme() end)
	self:theme()
	self:visibility()
	return {
		bounds = self.overlay,
		inputSize = function()
			if self.alert.Visible or self.shield.Visible then return nil end
			local size = self.overlay.AbsoluteSize
			return Vector2.new(size.X - (self.vertical.Visible and rail or 0),
				size.Y - (self.horizontal.Visible and rail or 0))
		end,
		destroy = function() self:destroy() end,
		error = function(text) self:showError(text) end,
		device = function(name) return self:device(name) end,
	}
end

function Tools:listen(signal, callback)
	table.insert(self.connections, signal:Connect(callback))
end

function Tools:destroy()
	if self.closed then return end
	self.closed = true
	if self.update then self.update:Disconnect() end
	for _, connection in self.connections do connection:Disconnect() end
	table.clear(self.connections)
	self:restore()
	self.selected = nil
	self.overlay:Destroy()
	self.panel:Destroy()
	self.toggle:Destroy()
	table.clear(self.colors)
end

local function bounded(text, limit)
	text = tostring(text)
	if #text <= limit then return text end
	local stop = utf8.offset(text, 0, limit + 1)
	return string.sub(text, 1, stop - 1) .. "…"
end

-- Keep theme bindings fixed for the lifetime of the two widgets.
function Tools:theme()
	local theme = settings().Studio.Theme
	local color = Enum.StudioStyleGuideColor
	for gui, roles in self.colors do
		for property, role in roles do gui[property] = theme:GetColor(color[role]) end
	end
	for name, button in self.buttons do
		button.BackgroundColor3 = theme:GetColor(name == self.preset and color.MainButton or color.Button)
		button.Font = name == self.preset and Enum.Font.SourceSansBold or Enum.Font.SourceSans
	end
end

function Tools:control(parent, class, name, position, size, background, text)
	local gui = Instance.new(class)
	gui.Name = name
	gui.Position, gui.Size = position, size
	gui.BorderSizePixel = 0
	gui.ZIndex = parent:IsA("GuiObject") and parent.ZIndex + 1 or 1
	local roles = { BackgroundColor3 = background }
	if not background then gui.BackgroundTransparency = 1 end
	if text then
		gui.Text, gui.TextSize = text, fontSize
		gui.Font = Enum.Font.SourceSans
		gui.RichText = false
		gui.Selectable = class ~= "TextLabel"
		roles.TextColor3 = "MainText"
		if class ~= "TextButton" then gui.TextXAlignment = Enum.TextXAlignment.Left end
	end
	self.colors[gui] = roles
	gui.Parent = parent
	return gui
end

function Tools:button(parent, name, position, size, callback)
	local button = self:control(parent, "TextButton", name, position, size, "Button", name)
	self:listen(button.Activated, callback)
	self:listen(button:GetPropertyChangedSignal("Interactable"), function()
		local role = button.Interactable and "MainText" or "DimmedText"
		self.colors[button].TextColor3 = role
		button.TextColor3 = settings().Studio.Theme:GetColor(Enum.StudioStyleGuideColor[role])
	end)
	self:focusRing(button, button.SelectionGained, button.SelectionLost)
	return button
end

function Tools:focusRing(gui, gained, lost)
	local focus = Instance.new("UIStroke")
	focus.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	focus.Thickness = 2
	focus.Enabled = false
	focus.Parent = gui
	self.colors[focus] = { Color = "LinkText" }
	self:listen(gained, function() focus.Enabled = true end)
	self:listen(lost, function() focus.Enabled = false end)
end

function Tools:scroll(parent, name, position, size, direction)
	local pane = self:control(parent, "ScrollingFrame", name, position, size, "InputFieldBackground")
	pane.CanvasSize = UDim2.new()
	pane.ScrollingDirection = direction
	pane.ScrollBarThickness = rail
	pane.ElasticBehavior = Enum.ElasticBehavior.Never
	self.colors[pane].ScrollBarImageColor3 = "ScrollBar"
	return pane
end

function Tools:textPane(parent, name, position, size, editable)
	local pane = self:scroll(parent, name, position, size, Enum.ScrollingDirection.Y)
	pane.AutomaticCanvasSize = Enum.AutomaticSize.Y
	local control = self:control(pane, editable and "TextBox" or "TextLabel", name,
		UDim2.fromOffset(gap, gap), UDim2.new(1, -2 * gap - rail, 0, row), nil, "")
	control.Font = Enum.Font.Code
	control.TextYAlignment = Enum.TextYAlignment.Top
	control.TextWrapped = true
	control.AutomaticSize = Enum.AutomaticSize.Y
	if editable then
		control.MultiLine = true
		control.ClearTextOnFocus = false
		self:focusRing(pane, control.Focused, control.FocusLost)
		local function resize()
			control.Size = UDim2.new(1, -2 * gap - rail, 0, math.max(row, pane.AbsoluteSize.Y - 2 * gap))
		end
		self:listen(pane:GetPropertyChangedSignal("AbsoluteSize"), resize)
		resize()
	end
	return control
end

function Tools:buildPanel()
	local root = self:control(self.panel, "Frame", "Tools", UDim2.new(), UDim2.fromScale(1, 1), "MainBackground")
	local step = row + gap
	local width = UDim2.new(1, -2 * gap, 0, row)
	self.dimensions = self:control(root, "TextLabel", "Viewport", UDim2.fromOffset(gap, 0), width, nil, "")
	for index, title in { "Fit", "Desktop", "Tablet", "Mobile" } do
		local name = string.lower(title)
		local x = (index - 1) / 4
		self.buttons[name] = self:button(root, title, UDim2.new(x, gap * (1 - x), 0, row),
			UDim2.new(0.25, -gap * 1.25, 0, row), function() self:device(name) end)
	end
	local half = UDim2.new(0.5, -1.5 * gap, 0, row)
	self.inspect = self:button(root, "Inspect element", UDim2.fromOffset(gap, 2 * step), half, function()
		self:pick(not self.shield.Visible)
	end)
	self.clear = self:button(root, "Clear selection", UDim2.new(0.5, gap / 2, 0, 2 * step), half, function()
		self:pick(false)
	end)
	self.details = self:textPane(root, "Element", UDim2.fromOffset(gap, 3 * step),
		UDim2.new(1, -2 * gap, 0.5, -3 * step), false)
	self:control(root, "TextLabel", "Styles", UDim2.new(0, gap, 0.5, 0), width, nil, "Live CSS · Preview only")
	self.editor = self:textPane(root, "CSS", UDim2.new(0, gap, 0.5, row),
		UDim2.new(1, -2 * gap, 0.5, -3 * step - row), true)
	self.apply = self:button(root, "Apply CSS", UDim2.new(0, gap, 1, -3 * step + gap), width, function()
		self:submit()
	end)
	self.status = self:control(root, "TextLabel", "Result", UDim2.new(0, gap, 1, -2 * step + gap),
		UDim2.new(1, -2 * gap, 0, 2 * row), nil, "")
	self.status.TextWrapped = true
	self.status.TextTruncate = Enum.TextTruncate.AtEnd
	self:listen(self.editor:GetPropertyChangedSignal("Text"), function()
		self.status.Text = self.widget.Enabled and "Unapplied changes" or ""
	end)
end

function Tools:submit()
	if self.busy or self.closed then return end
	local text = self.editor.Text
	if #text > cssLimit then
		self.status.Text = "CSS exceeds the 16 KiB limit."
		return
	end
	local view = self.current()
	if not view then
		self.status.Text = "Wait for Preview to load, then try again."
		return
	end
	self.busy = true
	self.apply.Interactable = false
	self.apply.Text = "Applying…"
	local ok, success, message = pcall(self.applyCSS, text)
	if self.closed then return end
	self.busy = false
	self.apply.Interactable = true
	self.apply.Text = "Apply CSS"
	if not self.widget.Enabled or text ~= self.editor.Text then return end
	if self.current() ~= view then
		self.status.Text = "Preview changed. Check the result and retry."
		return
	end
	if message == "" then message = nil end
	if ok and success == true then
		self.status.Text = bounded(message or "Applied to Preview.", 256)
	else
		self.status.Text = bounded(ok and message or "Could not apply CSS. Check the rules and retry.", 256)
	end
	self:refresh()
end

function Tools:buildOverlay()
	local root = self:control(self.widget, "Frame", "HulaDevTools", UDim2.new(), UDim2.fromScale(1, 1))
	root.ZIndex = overlayZ
	self.overlay = root
	local shield = self:control(root, "TextButton", "Pick element", UDim2.new(), UDim2.fromScale(1, 1), nil, "")
	shield.AutoButtonColor = false
	shield.Visible = false
	self.shield = shield
	self:listen(shield.Activated, function() self:hit(true) end)
	self:listen(shield.InputBegan, function(input)
		if input.KeyCode == Enum.KeyCode.Escape then self:pick(false) end
	end)
	self:listen(shield.MouseLeave, function()
		if shield.Visible then self:select(nil) end
	end)
	self.box = self:control(root, "Frame", "Highlight", UDim2.new(), UDim2.new(), "LinkText")
	self.box.Visible = false
	self.box.BackgroundTransparency = 0.85
	local border = Instance.new("UIStroke")
	border.Thickness = 2
	border.Parent = self.box
	self.colors[border] = { Color = "LinkText" }

	-- These tracks move the host without reparenting it or scaling layout measurements.
	self.horizontal = self:scroll(root, "Horizontal", UDim2.new(0, 0, 1, -rail),
		UDim2.new(1, 0, 0, rail), Enum.ScrollingDirection.X)
	self.vertical = self:scroll(root, "Vertical", UDim2.new(1, -rail, 0, 0),
		UDim2.new(0, rail, 1, 0), Enum.ScrollingDirection.Y)
	for _, track in { self.horizontal, self.vertical } do
		track.Visible = false
		track.ZIndex = overlayZ + 3
		self:listen(track:GetPropertyChangedSignal("CanvasPosition"), function() self:pan() end)
	end
	self:listen(root:GetPropertyChangedSignal("AbsoluteSize"), function() self:layout() end)

	local alert = self:control(root, "Frame", "Preview error", UDim2.new(), UDim2.fromScale(1, 1), "MainBackground")
	alert.ZIndex = overlayZ + 4
	alert.Active = true
	alert.Visible = false
	self.alert = alert
	local title = self:control(alert, "TextLabel", "Error", UDim2.fromOffset(gap, gap),
		UDim2.new(1, -2 * gap, 0, row), nil, "Preview error")
	title.Font = Enum.Font.SourceSansBold
	self.colors[title].TextColor3 = "ErrorText"
	self:button(alert, "Dismiss", UDim2.new(0.5, 0, 0, gap), UDim2.new(0.5, -gap, 0, row), function()
		self:showError(nil)
	end)
	self.message = self:textPane(alert, "Message", UDim2.fromOffset(gap, row + 2 * gap),
		UDim2.new(1, -2 * gap, 1, -row - 3 * gap), false)
end

function Tools:showError(text)
	if self.closed then return end
	self.alert.Visible = self.widget.Enabled and text ~= nil and text ~= ""
	self.message.Text = self.alert.Visible and bounded(text, 4096) or ""
	self.message.Parent.CanvasPosition = Vector2.zero
	if self.alert.Visible then self:pick(false) end
end

function Tools:device(name)
	if name == nil then return self.preset end
	if self.closed or (name ~= "fit" and not presets[name]) then return false end
	self.preset = name
	self.horizontal.CanvasPosition = Vector2.zero
	self.vertical.CanvasPosition = Vector2.zero
	self:theme()
	self:layout()
	self:monitor()
	return true
end

function Tools:restore()
	local host = self.host
	if host and host.Parent == self.widget then
		host.Position, host.Size = self.origin, self.size
		host.ClipsDescendants = self.clip
	end
	self.host = nil
	self.horizontal.Visible = false
	self.vertical.Visible = false
end

function Tools:layout()
	local host = self.host
	local size = self.overlay.AbsoluteSize
	local device = presets[self.preset]
	local width = device and device[1] or math.round(size.X)
	local height = device and device[2] or math.round(size.Y)
	self.dimensions.Text = string.format("Viewport   %d × %d px", width, height)
	if not host or host.Parent ~= self.widget then return end
	host.Size = device and UDim2.fromOffset(width, height) or self.size
	host.ClipsDescendants = device ~= nil or self.clip
	local x, y = width > size.X, height > size.Y
	x = device ~= nil and (x or (y and width > size.X - rail))
	y = device ~= nil and (y or (x and height > size.Y - rail))
	self.horizontal.Visible, self.vertical.Visible = x, y
	self.horizontal.Size = UDim2.new(1, y and -rail or 0, 0, rail)
	self.vertical.Size = UDim2.new(0, rail, 1, x and -rail or 0)
	self.horizontal.CanvasSize = UDim2.fromOffset(width, 0)
	self.vertical.CanvasSize = UDim2.fromOffset(0, height)
	self:pan()
end

function Tools:pan()
	local host = self.host
	if not host or host.Parent ~= self.widget then return end
	local x = self.horizontal.Visible and self.horizontal.CanvasPosition.X or 0
	local y = self.vertical.Visible and self.vertical.CanvasPosition.Y or 0
	host.Position = presets[self.preset] and UDim2.fromOffset(-x, -y) or self.origin
	self:highlight()
end

function Tools:visibility()
	if self.closed then return end
	local enabled = self.widget.Enabled
	self.toggle.Enabled = enabled
	if not enabled then
		self.panel.Enabled = false
		self:showError(nil)
		self:restore()
		self.editor.Text = ""
		self.status.Text = ""
		self:device("fit")
	end
	self.toggle:SetActive(self.panel.Enabled)
	if not self.panel.Enabled then
		self:pick(false)
		if self.editor:IsFocused() then self.editor:ReleaseFocus() end
	end
	self:monitor()
end

-- current() may change after the host was parented, once the document is ready.
-- Stop watching entirely when neither inspection nor device emulation needs it.
function Tools:monitor()
	if self.update then
		self.update:Disconnect()
		self.update = nil
	end
	if not self.widget.Enabled or (not self.panel.Enabled and self.preset == "fit") then
		self:restore()
		self:select(nil)
		return
	end
	self:refresh()
	local elapsed = 0
	self.update = game:GetService("RunService").Heartbeat:Connect(function(dt)
		elapsed += dt
		if elapsed < (self.shield.Visible and 1 / 30 or 0.2) then return end
		elapsed = 0
		self:refresh()
	end)
end

-- Text, shadow and border instances can sit inside the registered HTML element.
local function element(document, gui, host)
	if document and type(document.inspectElement) == "function" then
		local item = gui
		for _ = 1, 40 do
			if not item or item == host then break end
			if item:IsA("GuiObject") then
				local ok, values = pcall(document.inspectElement, document, item)
				if not ok then break end
				if type(values) == "table" then return item, values end
			end
			item = item.Parent
		end
	end
	return gui, nil
end

local function describe(host, gui, values)
	local pos, size = gui.AbsolutePosition - host.AbsolutePosition, gui.AbsoluteSize
	local lines = {
		bounded(gui.Name, 128) .. "  ·  " .. gui.ClassName,
		string.format("%d × %d px   x %d   y %d   z %d", math.round(size.X), math.round(size.Y),
			math.round(pos.X), math.round(pos.Y), gui.ZIndex),
		string.format("Background #%s   %.0f%%", gui.BackgroundColor3:ToHex(), (1 - gui.BackgroundTransparency) * 100),
	}
	if gui:IsA("TextLabel") or gui:IsA("TextButton") or gui:IsA("TextBox") then
		table.insert(lines, string.format("Text #%s   %g px", gui.TextColor3:ToHex(), gui.TextSize))
	end
	local entries = {}
	if values then
		local count = 0
		for key, value in values do
			count += 1
			if count > 64 then break end
			if type(key) == "string" and type(value) == "string" then
				table.insert(entries, bounded(key, 64) .. ": " .. bounded(value, 256))
			end
		end
	end
	table.sort(entries)
	table.insert(lines, #entries == 0 and "\nNo computed styles available." or "\nElement and computed styles")
	for _, entry in entries do table.insert(lines, entry) end
	return table.concat(lines, "\n")
end

function Tools:highlight()
	local gui = self.selected
	self.box.Visible = gui ~= nil and gui.Visible and self.panel.Enabled
	if not self.box.Visible then return end
	local offset, size = gui.AbsolutePosition - self.overlay.AbsolutePosition, gui.AbsoluteSize
	self.box.Position = UDim2.fromOffset(offset.X, offset.Y)
	self.box.Size = UDim2.fromOffset(size.X, size.Y)
	self.box.Rotation = gui.AbsoluteRotation
end

function Tools:select(gui, values)
	if self.selected ~= gui then self.details.Parent.CanvasPosition = Vector2.zero end
	self.selected = gui
	self.clear.Interactable = gui ~= nil and not self.shield.Visible
	self:highlight()
	local text
	if gui then
		text = describe(self.host, gui, values)
	elseif not self.host then
		text = "Waiting for a running preview."
	elseif self.shield.Visible then
		text = "Hover in Preview, then click to select an element."
	else
		text = "Choose Inspect element to see dimensions and styles."
	end
	if self.details.Text ~= text then self.details.Text = text end
end

function Tools:pick(active)
	self.shield.Visible = active and self.host ~= nil and not self.alert.Visible
	self.inspect.Text = self.shield.Visible and "Cancel inspection" or "Inspect element"
	self:select(nil)
end

local function underPointer(widget, host)
	local point = widget:GetRelativeMousePosition()
	local size = widget.AbsoluteSize
	if point.X < 0 or point.Y < 0 or point.X >= size.X or point.Y >= size.Y then return nil end
	for index, gui in widget:GetGuiObjectsAtPosition(point.X, point.Y) do
		if index > 128 then break end
		if gui:IsA("GuiObject") and gui:IsDescendantOf(host) and gui.Name ~= "HulaPresenceOverlay"
			and not gui:FindFirstAncestor("HulaPresenceOverlay") then
			return gui
		end
	end
	return nil
end

function Tools:hit(pin)
	if not self.shield.Visible then return end
	local view = self.current()
	if not view or view.host ~= self.host then
		self:pick(false)
		return
	end
	local ok, gui = pcall(underPointer, self.widget, self.host)
	if not ok then
		self:pick(false)
		self.details.Text = "Element picking is unavailable. Update Studio and retry."
		return
	end
	if not gui then
		self:select(nil)
		return
	end
	if pin then self:pick(false) end
	self:select(element(view.document, gui, self.host))
end

function Tools:refresh()
	local view = self.widget.Enabled and self.current() or nil
	local host = view and view.host
	if host and host.Parent ~= self.widget then host = nil end
	if host ~= self.host then
		self:restore()
		self.host = host
		if host then
			self.origin, self.size, self.clip = host.Position, host.Size, host.ClipsDescendants
			self:layout()
		end
		self:pick(false)
	end
	if not self.panel.Enabled then return end
	self.inspect.Interactable = host ~= nil and not self.alert.Visible
	self.apply.Interactable = host ~= nil and not self.busy
	if self.shield.Visible then
		self:hit(false)
	elseif self.selected and host and self.selected:IsDescendantOf(host) then
		self:select(element(view.document, self.selected, host))
	elseif self.selected or self.details.Text == "" then
		self:select(nil)
	end
end

return DevTools
