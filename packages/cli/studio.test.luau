-- Run with the Luau CLI. Parsing the agent snapshot needs no Studio services.
local Presence = require("./studio/Presence")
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
