-- Disposable Studio Play harness for the starter's named App component.
local Play = {}

function Play.start(owner, live)
	assert(game:GetService("RunService"):IsStudio(), "Hula Play reload is Studio only")
	local player = game:GetService("Players").LocalPlayer
	local gui = assert(player:WaitForChild("PlayerGui", 10), "PlayerGui unavailable")
	local storage = game:GetService("ReplicatedStorage")
	local Reload = require(assert(live:WaitForChild("Reload", 10)))
	assert(live:WaitForChild("Revision", 10), "Missing Hula revision")
	local runner = Reload.listen(live, storage, function(view, session)
		local app, styles = session.load()
		if view.closed then return end
		local host = Instance.new("ScreenGui")
		view.host = host
		host.Name = "HulaPlay"
		host.ResetOnSpawn = false
		host.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
		host.Parent = gui
		local create = session.core.Hula.createElement
		view.root = session.renderer.createRoot(host)
		view.root:render(create(session.core.HulaProvider, {
			styles = styles, className = "dark",
			previewState = if live:GetAttribute("PreserveState") then session.state else nil,
			onDocument = function(doc) if not view.closed then view.document = doc end end,
		}, create(app)))
	end, function(message)
		warn("[Hula Play] " .. tostring(message))
	end)
	local connections = {}
	local function stop()
		for _, signal in connections do signal:Disconnect() end
		runner.stop()
	end
	table.insert(connections, owner.Destroying:Connect(stop))
	table.insert(connections, live.Destroying:Connect(stop))
	table.insert(connections, gui.Destroying:Connect(stop))
end

return Play
