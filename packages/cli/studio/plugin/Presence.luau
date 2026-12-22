-- Cursors are data. Ignore unknown fields and expire highlights even if Rojo disconnects.
local Presence = {}
local states = { looking = true, editing = true, loading = true, done = true, idle = true }

local function text(value, limit)
	return type(value) == "string" and #value > 0 and #value <= limit and not value:find("%c") and value or nil
end

local function coordinate(value)
	return type(value) == "number" and value >= 0 and value <= 1 and value or nil
end

function Presence.active(list, now)
	local agents, seen = {}, {}
	local deadline
	if type(list) ~= "table" then return agents end
	for i = 1, math.min(#list, 16) do
		local item = list[i]
		local id = type(item) == "table" and text(item.agentId, 48)
		if not id or seen[id] then continue end
		local expiry = item.expiresAt
		if type(expiry) ~= "number" or not (expiry > now and expiry <= now + 30000) then continue end
		seen[id] = true
		deadline = math.min(deadline or expiry, expiry)
		local color = text(item.color, 7)
		table.insert(agents, {
			agentId = id,
			name = text(item.name, 64) or id,
			state = states[item.state] and item.state or "looking",
			status = text(item.status, 96),
			color = color and color:match("^#%x%x%x%x%x%x$"),
			target = text(item.target, 128),
			x = coordinate(item.x),
			y = coordinate(item.y),
			cursor = item.cursor ~= false,
		})
	end
	return agents, deadline
end

function Presence.bind(marker, manager)
	local http = game:GetService("HttpService")
	local changed, timer
	local function refresh()
		if timer then task.cancel(timer) end
		timer = nil
		if changed then changed:Disconnect() end
		local feed = marker:FindFirstChild("Agents")
		local list
		if feed and feed:IsA("StringValue") then
			changed = feed.Changed:Connect(refresh)
			if #feed.Value <= 32768 then
				local ok, decoded = pcall(http.JSONDecode, http, feed.Value)
				if ok then list = decoded end
			end
		end
		local now = DateTime.now().UnixTimestampMillis
		local agents, deadline = Presence.active(list, now)
		manager:setAgents(agents)
		if deadline then
			timer = task.delay((deadline - now) / 1000, function()
				timer = nil
				refresh()
			end)
		end
	end
	local added = marker.ChildAdded:Connect(refresh)
	local removed = marker.ChildRemoved:Connect(refresh)
	refresh()
	return function()
		added:Disconnect()
		removed:Disconnect()
		if changed then changed:Disconnect() end
		if timer then task.cancel(timer) end
	end
end

return Presence
