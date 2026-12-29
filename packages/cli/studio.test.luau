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

local Plan = require("./studio/live/Plan")
local function graph(edges)
	local records = {}
	for name in edges do records[name] = { imports = {}, importers = {}, entry = name == "main" } end
	for name, imports in edges do
		for _, dependency in imports do
			records[name].imports[dependency] = true
			records[dependency].importers[name] = true
		end
	end
	return records
end
local modules = graph({ main = { "App" }, App = { "Card", "store" }, Card = { "colors" }, colors = {}, store = { "colors" } })
local components = { App = true, Card = true }
local function isComponent(record) return components[record.name] end
for name, record in modules do record.name = name end
assert(table.concat(Plan.order(modules, { Card = true }, isComponent), " ") == "Card")
local order = Plan.order(modules, { colors = true }, isComponent)
assert(#order == 4 and order[1] == "colors" and order[4] == "App", "dependencies run first, up to the components")
assert(Plan.order(modules, { main = true }, isComponent) == nil, "a start script needs a restart")
assert(Plan.order(modules, { store = true }, function() return false end) == nil)
local circle = graph({ a = { "b" }, b = { "a" } })
assert(#Plan.order(circle, { a = true }, function() return false end) == 2)

local Refresh = require("./studio/live/Refresh")
local MEMO, FORWARD, CONTEXT = {}, {}, {}
local forced, seenDeps = 0, nil
local React = {
	createElement = function(kind, props) return { type = kind, props = props } end,
	useReducer = function(_, start) return start, function() forced += 1 end end,
	useLayoutEffect = function(run) run() end,
	useEffect = function(_, deps) seenDeps = deps end,
	useMemo = function(run) return run() end, useCallback = function(run) return run end, useImperativeHandle = function() end,
	memo = function(kind, compare) return { ["$$typeof"] = MEMO, type = kind, compare = compare } end,
	forwardRef = function(render) return { ["$$typeof"] = FORWARD, render = render } end,
	createContext = function(value) return { ["$$typeof"] = CONTEXT, value = value } end,
}
local refresh = Refresh.new(React)
local function batch(run) run() end
local function version(label)
	return function(props)
		React.useEffect(function() end, { props.id })
		return label .. props.id
	end
end
local pending = {}
local Card = refresh.register("Card", "Card", version("one "), "useEffect", pending)
local body = Card({ id = "a" })
assert(body.type(body.props) == "one a" and #seenDeps == 2, "deps carry the version")
local firstVersion = seenDeps[2]
assert(refresh.register("Card", "Card", version("two "), "useEffect", pending) == Card and #pending == 1, "identity is stable")
assert(refresh.commit(pending, batch) and forced == 1, "mounted components draw again")
local again = Card({ id = "a" })
assert(again.type == body.type and again.type(again.props) == "two a", "same hooks keep the state")
assert(seenDeps[2] ~= firstVersion, "effects run again with new code")
pending = {}
refresh.register("Card", "Card", version("three "), "useEffect,useState", pending)
assert(not refresh.commit(pending, batch) and Card({ id = "a" }).type ~= body.type, "other hooks start the state again")
pending = {}
refresh.register("Panel", "Panel", version("p"), "useTheme+", pending)
refresh.register("Panel", "Panel", version("p"), "useTheme+", pending)
assert(refresh.commit(pending, batch, false) and refresh.commit(pending, batch, true), "unmounted components have no state to lose")
local Theme = React.createContext("dark")
assert(refresh.register("Theme", "Theme", Theme, "", pending) == Theme)
assert(refresh.register("Theme", "Theme", React.createContext("light"), "", pending) == Theme, "consumers keep their provider")
local Row = refresh.register("Row", "Row", React.memo(function() return "row" end), "", pending)
pending = {}
assert(refresh.register("Row", "Row", React.memo(function() return "new row" end), "", pending) == Row and not pending.replaced)
refresh.register("Row", "Row", function() return "plain" end, "", pending)
assert(pending.replaced, "a different kind of component needs new importers")
assert(refresh.accepts({ Card = Card, Theme = Theme }) and not refresh.accepts({ Card = Card, size = 4 }))
assert(not refresh.accepts({}) and not refresh.accepts(nil))
assert(not refresh.broken())
for _, hooks in { "", "useState" } do
	pending = {}
	local crash = refresh.register("Crash" .. hooks, "Crash", function() error("boom", 0) end, hooks, pending)({})
	assert(not pcall(crash.type, crash.props) and refresh.broken(), "a crash while drawing is noticed")
	refresh.register("Crash" .. hooks, "Crash", function() return "ok" end, hooks, pending)
	refresh.commit(pending, batch)
	assert(crash.type(crash.props) == "ok" and not refresh.broken())
end
-- React keeps `ref` for itself: it never reaches a component as a prop.
local plainElement = React.createElement
React.createElement = function(kind, props)
	props = table.clone(props)
	local ref = props.ref
	props.ref = nil
	return plainElement(kind, props), ref
end
local strict = Refresh.new(React)
for _, hooks in { "", "useState" } do
	local Input = strict.register("Input" .. hooks, "Input", React.forwardRef(function(_, ref) return ref end), hooks, {})
	local drawn = Input.render({}, "the ref")
	while type(drawn) == "table" do drawn = drawn.type(drawn.props) end
	assert(drawn == "the ref", "forwardRef components receive their ref")
end
print("Live reload planning and component refresh passed")
