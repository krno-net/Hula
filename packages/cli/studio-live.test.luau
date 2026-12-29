-- The Edit half of Live Play against a small fake of Studio. check-studio.mjs puts Live.luau below this part.
local function signal()
	local handlers = {}
	return {
		Connect = function(_, run)
			handlers[run] = true
			return { Disconnect = function() handlers[run] = nil end }
		end,
		Fire = function(_, ...) for run in table.clone(handlers) do run(...) end end,
	}
end
local clock, delayed = 100, {}
local os = { clock = function() return clock end }
local task = {
	delay = function(_, run, ...)
		local args = { ... }
		table.insert(delayed, function() run(table.unpack(args)) end)
		return run
	end,
	cancel = function() end,
}
local function settle()
	local runs = delayed
	delayed = {}
	for _, run in runs do run() end
end

local game = { ClassName = "DataModel" }
local function instance(class, name, parent)
	local item = { ClassName = class, Name = name, Parent = parent, children = {}, changed = signal() }
	item.DescendantAdded, item.DescendantRemoving = signal(), signal()
	item.ChildAdded, item.ChildRemoved = signal(), signal()
	function item:IsA(kind) return kind == class or (kind == "LuaSourceContainer" and class == "ModuleScript") end
	function item:GetPropertyChangedSignal() return self.changed end
	function item:GetDescendants() return self.children end
	item.rootsChanged = signal()
	function item:GetAttribute() return "roots" end
	function item:GetAttributeChangedSignal() return self.rootsChanged end
	function item:FindFirstChild(child)
		for _, found in self.children do if found.Name == child then return found end end
		return nil
	end
	if parent then table.insert(parent.children or {}, item) end
	return item
end
local storage = instance("ReplicatedStorage", "ReplicatedStorage", game)
local folder = instance("Folder", "TS", storage)
local hot = instance("Folder", "HulaHot", storage)
local card = instance("ModuleScript", "Card", folder)
card.Source = "old"

local roots = { { path = { "ReplicatedStorage", "TS" } } }
local connected = signal()
local services = {
	ReplicatedStorage = storage,
	RunService = {},
	-- Messages stay tables here.
	HttpService = {
		JSONEncode = function(_, value) return value end,
		JSONDecode = function(_, value)
			return if value == "roots" then roots else value
		end,
	},
	PluginConnectionService = {
		Connected = connected,
		CanHaveConnectionType = function() return true end,
		GetPluginConnectionsOfType = function() return {} end,
	},
}
function game:GetService(name) return services[name] end
game.FindFirstChild = function(_, name) return services[name] end
local Enum = { PluginConnectionTargetType = { Test = "Test", Edit = "Edit" } }

local function test()
	local connection = { Type = "Test", sent = {}, binds = 0 }
	function connection:SendMessage(message) table.insert(self.sent, message) end
	function connection:BindToMessage(run) self.binds += 1 self.hello = run end
	function connection:GetPropertyChangedSignal() return { Once = function(_, run) self.close = run end } end
	return connection
end
--LIVE--
local stop = Live.edit()
local function save(text)
	card.Source = text
	card.changed:Fire()
	settle()
end

save("long ago")
clock += 60
local play = test()
connected:Fire(play)
connected:Fire(play)
assert(play.binds == 1, "one callback per connection")
save("while starting")
assert(#play.sent == 0, "nothing is sent before the playtest is ready")
play.hello({ age = 12 })
assert(#play.sent == 2 and play.sent[1].text == "while starting" and play.sent[1].again)
save("while playing")
assert(#play.sent == 4 and play.sent[3].text == "while playing" and not play.sent[3].again)
assert(table.concat(play.sent[3].path, "/") == "ReplicatedStorage/TS/Card")

clock += 60
local quiet = test()
connected:Fire(quiet)
quiet.hello({ age = 12 })
assert(#quiet.sent == 0, "older saves are already in the playtest")
quiet.close()

-- The event arrives after the script has left the tree.
card.Parent = nil
folder.DescendantRemoving:Fire(card)
settle()
assert(play.sent[5].op == "drop" and table.concat(play.sent[5].path, "/") == "ReplicatedStorage/TS/Card")
assert(#quiet.sent == 0, "a closed playtest gets nothing")
-- Turning on server updates changes the watched folders without a new HulaHot.
local serverFolder = instance("Folder", "Server", storage)
local service = instance("ModuleScript", "Service", serverFolder)
service.Source = "server"
table.insert(roots, { path = { "ReplicatedStorage", "Server" } })
hot.rootsChanged:Fire()
service.changed:Fire()
settle()
assert(play.sent[7].text == "server", "new folders are watched")
stop()
print("Live Play waits for the playtest and sends saves and removals")
