-- Run with the Luau CLI. Parsing the agent snapshot needs no Studio services.
local Presence = require("./studio/plugin/Presence")
local now = 1000000
local list, deadline = Presence.active({
	false,
	{ agentId = "expired", expiresAt = now },
	{ agentId = "stale", expiresAt = now + 31000 },
	{ agentId = "Lead", target = "welcome", state = "editing", expiresAt = now + 20000 },
	{ agentId = "Lead", target = "duplicate", expiresAt = now + 10 },
	{ agentId = "review", expiresAt = now + 5000, state = "bogus", color = "#zzzzzz", x = 5, y = 0.3 },
}, now)
assert(#list == 2 and deadline == now + 5000)
assert(list[1].target == "welcome" and list[1].state == "editing" and list[1].name == "Lead")
assert(list[2].state == "looking" and list[2].color == nil and list[2].x == nil and list[2].y == 0.3)
assert(#Presence.active(nil, now) == 0)
local many = {}
for i = 1, 50 do
	table.insert(many, { agentId = tostring(i), expiresAt = now + 1 })
end
assert(#Presence.active(many, now) == 16)
assert(#Presence.active(many, now + 1) == 0)
print("Studio presence validation passed")

local Inspect = require("./studio/plugin/Inspect")
local function gui(class, children)
	local position = vector.create(22, 38, 0)
	local color = { ToHex = function() return "abcdef" end }
	return {
		ClassName = class, Visible = true, AbsolutePosition = position,
		AbsoluteSize = vector.create(100, 50, 0), BackgroundTransparency = 0.25,
		ClipsDescendants = true, BackgroundColor3 = color, TextColor3 = color,
		FontFace = { Family = "Sans", Weight = { Name = "Bold" } },
		TextXAlignment = { Name = "Center" }, TextFits = false, TextSize = 14,
		GetChildren = function() return children or {} end,
		IsA = function(_, kind) return kind == class or kind == "GuiObject" end,
	}
end
local hidden = gui("TextLabel")
hidden.Visible = false
local label = gui("TextLabel")
label.ContentText = string.rep("a", 200)
local input = gui("TextBox")
input.Text = "private input"
local host = gui("Frame", { hidden, gui("Frame", { label }), input })
host.AbsolutePosition = vector.create(2, 8, 0)
local report = Inspect.read(host, {
	listTargets = function() return { "title" } end,
	getTarget = function() return label end,
})
assert(not report.truncated and #report.nodes == 3)
local title = report.nodes[2]
assert(title.parent == 1 and title.x == 20 and title.y == 30)
assert(title.target == "title" and #title.text == 160 and title.fits == false)
assert(title.opacity == 0.75 and title.color == "#abcdef")
assert(report.nodes[3].text == nil)
local detailed = Inspect.read(host, nil, {
	inspectElement = function(_, item)
		if item == label then return { source = "src/client/App.tsx:8", color = "red" } end
	end,
})
assert(detailed.nodes[2].details.source == "src/client/App.tsx:8")
assert(detailed.nodes[3].details == nil and detailed.nodes[3].text == nil)
assert(Inspect.read(gui("Frame", table.create(601, input))).truncated)
print("Studio inspection validation passed")

local Capture = require("./studio/plugin/Capture")
local borderPixel = string.char(35, 202, 141, 255)
local pixels = buffer.fromstring(string.rep(borderPixel, 6 * 5))
local region = string.char(255, 0, 0, 255, 0, 255, 0, 255)
buffer.writestring(pixels, (2 * 6 + 2) * 4, region)
assert(buffer.tostring(Capture.extract(pixels, 2, 1)) == region)
buffer.writeu8(pixels, 0, 255)
assert(not pcall(Capture.extract, pixels, 2, 1))
assert(not pcall(Capture.extract, buffer.create(0), 2, 1))
print("Studio capture boundary and pixel extraction passed")

local Input = require("./studio/plugin/Input")
local released, disconnected = {}, 0
local tracker = Input.tracker(function(input, processed)
	table.insert(released, { input, processed })
end, {left = true, right = true})
local drag, key = {}, {}
tracker.begin("left", drag, false).connection = {
	Disconnect = function() disconnected += 1 end,
}
tracker.begin("K", key, true)
assert(tracker.held("K") and tracker.held("left"))
tracker.finish("left", {}) -- a stale release cannot end the current drag
assert(#released == 0)
tracker.finish("left", drag)
tracker.finish("left", drag)
assert(#released == 1 and disconnected == 1 and not tracker.held("left"))
tracker.clear()
tracker.clear()
assert(#released == 2 and released[2][2] and not tracker.held("K"))
-- The widget can report mouse-up on a different control with a new object.
local up, touch = {}, {}
tracker.begin("left", drag, false)
tracker.begin("right", {}, false)
tracker.begin("K", key, true)
tracker.begin(touch, touch, false)
tracker.ended("left", up)
tracker.finish("left", drag)
tracker.ended("left", up)
assert(#released == 3 and released[3][1] == up and not tracker.held("left"))
assert(tracker.held("right"))
tracker.begin("left", {}, false)
tracker.finish("left", drag) -- late state callback from the previous press
assert(tracker.held("left"))
tracker.leave()
tracker.leave()
assert(#released == 5 and not tracker.held("left") and not tracker.held("right"))
assert(tracker.held("K") and tracker.held(touch))
tracker.clear()
assert(#released == 7)
local real = { InputBegan = "game", name = "real" }
function real:Read() return self.name end
local source = { began = "dock", held = tracker.held, mouse = function() return 23 end, focused = function() return "box" end }
local proxy = Input.service(real, function() return source end)
assert(proxy.InputBegan == "dock" and real.InputBegan == "game" and proxy:Read() == "real")
tracker.begin("K", key, false)
assert(proxy:IsKeyDown("K") and proxy:GetMouseLocation() == 23 and proxy:GetFocusedTextBox() == "box")
source = { began = "fresh" }
assert(proxy.InputBegan == "fresh")
local Reload = require("./studio/plugin/Reload")
assert(Reload.scope(nil, "client") == "client")
assert(Reload.scope("full", "client") == "full")
assert(Reload.scope("client", "full") == "full")
local resets = 0
local view = { document = { reloadParts = { hud = function() resets += 1 end } } }
assert(Reload.resetPart(view, "hud") and not Reload.resetPart(view, "menu"))
view.dirty = true
assert(not Reload.resetPart(view, "hud") and resets == 1)
print("Dock input cleanup, service routing and reload priority passed")
