-- One small script per module. Roblox stops every connection and thread a script's thread started
-- when that script is destroyed, so running a module on its own script makes it unloadable.
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")
local Scopes = {}

local client = RunService:IsClient()
local template = script.Parent:WaitForChild(if client then "ClientScope" else "ServerScope")
-- Marks instances game code creates. Clones carry the mark too. Each side only removes its own.
Scopes.tag = if client then "HulaLiveClient" else "HulaLiveServer"
local waiting = {}
local spare = {}
local count = 0

local function home()
	if client then return game:GetService("Players").LocalPlayer:WaitForChild("PlayerScripts") end
	return game:GetService("ServerScriptService")
end

-- Called by each scope script. The thread stays here and runs the jobs it is given.
function Scopes.enter(owner)
	local scope = waiting[owner]
	if not scope then return end
	waiting[owner] = nil
	scope.thread = coroutine.running()
	while true do
		local job = coroutine.yield()
		job()
	end
end

-- Scripts start one frame after they are parented. Making many at once still costs one frame.
function Scopes.prepare(amount)
	local parent, made = home(), {}
	for _ = #spare + 1, amount do
		count += 1
		local owner = template:Clone()
		owner.Name = "HulaScope"
		local scope = { script = owner, tag = Scopes.tag .. count, cleanups = {} }
		waiting[owner] = scope
		owner.Parent = parent
		table.insert(made, scope)
	end
	for _, scope in made do
		while not scope.thread do task.wait() end
		table.insert(spare, scope)
	end
end

function Scopes.take()
	if #spare == 0 then Scopes.prepare(1) end
	return table.remove(spare)
end

-- Run a job on the scope's thread and wait for it, also when it yields. Returns pcall results.
function Scopes.run(scope, job)
	local result, waiter
	local ok, message = coroutine.resume(scope.thread, function()
		result = table.pack(xpcall(job, function(err)
			return if type(err) == "string" then debug.traceback(err, 2) else err
		end))
		if waiter then task.spawn(waiter) end
	end)
	if not ok then return false, message end
	if not result then
		waiter = coroutine.running()
		coroutine.yield()
	end
	return table.unpack(result, 1, result.n)
end

function Scopes.clean(cleanups)
	for i = #cleanups, 1, -1 do
		local cleanup = cleanups[i]
		cleanups[i] = nil
		task.spawn(function()
			local ok, message = pcall(cleanup)
			if not ok then warn("[Hula] Cleanup failed: " .. tostring(message)) end
		end)
	end
end

function Scopes.destroyTagged(tag)
	for _, item in CollectionService:GetTagged(tag) do pcall(item.Destroy, item) end
end

function Scopes.unload(scope)
	Scopes.clean(scope.cleanups)
	Scopes.destroyTagged(scope.tag)
	scope.script:Destroy()
end

return Scopes
