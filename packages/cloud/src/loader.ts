// Generates the standalone Roblox Hot-Reload Loader script served at GET /loader.luau?id=<projectId>.
// Polls /p/<id>/version, cleanly tears down the previous build's ScreenGui/handle, and executes /p/<id>/latest.luau live.

export function renderHotReloadLoader(origin: string, projectId: string, intervalSeconds = 1.5, presenceSeconds = 0.25): string {
	const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
	const interval = Math.max(0.5, Math.min(intervalSeconds, 30));
	const presenceInterval = Math.max(0.15, Math.min(presenceSeconds, 10));
	const base = origin.replace(/\/+$/, "");

	return `-- Hula Cloud Hot-Reload Loader (project: ${safeId})
-- Paste & run once in Roblox. Edits and AI cursors auto-sync live.
local HttpService = game:GetService("HttpService")
local PROJECT_ID = ${JSON.stringify(safeId)}
local BASE_URL = ${JSON.stringify(base)}
local INTERVAL = ${interval}
local PRESENCE_INTERVAL = ${presenceInterval}

-- Expose Hula Cloud's Iconify PNG proxy so <svg data-icon="lucide:..."> auto-loads crisp PNGs via getcustomasset().
_G.__HulaIconBaseUrl = BASE_URL .. "/icons"

local function httpGet(url)
	local okGet, fn = pcall(function() return game.HttpGet end)
	if okGet and type(fn) == "function" then
		return fn(game, url)
	end
	local res = HttpService:RequestAsync({ Url = url, Method = "GET" })
	if not res.Success then error("HTTP " .. tostring(res.StatusCode) .. " " .. tostring(res.StatusMessage)) end
	return res.Body
end

local registry = _G.__HulaHotReload or {}
_G.__HulaHotReload = registry

-- Stop any previous hot-reload loop for this project
if registry[PROJECT_ID] and registry[PROJECT_ID].stop then
	pcall(registry[PROJECT_ID].stop)
end

local alive = true
local currentHandle = nil
local currentVersion = nil
local lastPresenceRev = -1
local lastAgents = nil

local function httpPostJson(url, payload)
	local okEnc, body = pcall(HttpService.JSONEncode, HttpService, payload)
	if not okEnc then return end
	local okReq, reqFn = pcall(function() return request or http_request end)
	if okReq and type(reqFn) == "function" then
		pcall(reqFn, { Url = url, Method = "POST", Headers = { ["Content-Type"] = "application/json" }, Body = body })
		return
	end
	pcall(function()
		HttpService:RequestAsync({ Url = url, Method = "POST", Headers = { ["Content-Type"] = "application/json" }, Body = body })
	end)
end

local function reportLiveSnapshot(ver)
	task.delay(0.3, function()
		if not alive or currentHandle == nil or type(currentHandle) ~= "table" then return end
		local sg = currentHandle.screenGui
		if typeof(sg) ~= "Instance" then return end
		local issues = {}
		local count = 0
		local function walk(node, parentGui, inScroll)
			local isGui = node:IsA("GuiObject")
			if isGui then
				if not node.Visible then return end
				count += 1
				local pos = node.AbsolutePosition
				local size = node.AbsoluteSize
				if parentGui and parentGui.AbsoluteSize.X > 20 and size.X > 0 and size.Y > 0 and not parentGui.ClipsDescendants and parentGui.Name ~= "HulaPresenceOverlay" then
					local pRight = parentGui.AbsolutePosition.X + parentGui.AbsoluteSize.X
					local cRight = pos.X + size.X
					if cRight > pRight + 4 and #issues < 30 then
						table.insert(issues, { kind = "overflow-x", node = node.ClassName .. "(" .. node.Name .. ")", overPx = math.round(cRight - pRight) })
					end
				end
				if (node:IsA("TextLabel") or node:IsA("TextButton")) and node.Text ~= "" and not node.TextFits and #issues < 30 then
					table.insert(issues, { kind = "text-clipped", node = node.ClassName .. "(" .. node.Name .. ")", text = string.sub(node.Text, 1, 40) })
				end
			end
			local nextScroll = inScroll or node:IsA("ScrollingFrame")
			local nextParent = if isGui then node else parentGui
			for _, child in ipairs(node:GetChildren()) do
				walk(child, nextParent, nextScroll)
			end
		end
		walk(sg, nil, false)
		httpPostJson(BASE_URL .. "/p/" .. PROJECT_ID .. "/snapshot", { version = ver, guiObjects = count, issues = issues })
	end)
end

local function applyPresence(agents)
	if currentHandle == nil or type(currentHandle) ~= "table" then return end
	if type(currentHandle.setPresence) == "function" then
		pcall(currentHandle.setPresence, agents or {})
	end
end

local function teardown()
	if currentHandle == nil then return end
	if type(currentHandle) == "table" then
		if type(currentHandle.unmount) == "function" then pcall(currentHandle.unmount, currentHandle)
		elseif type(currentHandle.Destroy) == "function" then pcall(currentHandle.Destroy, currentHandle)
		elseif type(currentHandle.Unmount) == "function" then pcall(currentHandle.Unmount, currentHandle)
		elseif type(currentHandle.destroy) == "function" then pcall(currentHandle.destroy, currentHandle) end
	elseif type(currentHandle) == "function" then
		pcall(currentHandle)
	end
	currentHandle = nil
end

local controller = {
	stop = function()
		alive = false
		teardown()
	end,
	getExports = function()
		return currentHandle
	end,
}
registry[PROJECT_ID] = controller

local function loadLatest(ver)
	local okFetch, src = pcall(httpGet, BASE_URL .. "/p/" .. PROJECT_ID .. "/latest.luau?v=" .. ver)
	if not okFetch then
		warn("[Hula HotReload] Fetch failed for " .. PROJECT_ID .. ": " .. tostring(src))
		return
	end
	local fn, compileErr = loadstring(src, "hula:" .. PROJECT_ID .. "@" .. ver)
	if not fn then
		currentVersion = ver
		warn("[Hula HotReload] Syntax error in " .. PROJECT_ID .. ": " .. tostring(compileErr))
		return
	end
	teardown()
	local ok, result = pcall(fn)
	currentVersion = ver
	if not ok then
		warn("[Hula HotReload] Runtime error in " .. PROJECT_ID .. ": " .. tostring(result))
		return
	end
	currentHandle = result
	if lastAgents ~= nil then applyPresence(lastAgents) end
	reportLiveSnapshot(ver)
	print("[Hula HotReload] Loaded " .. PROJECT_ID .. " (" .. ver .. ")")
end

-- Initial load
do
	local ok, ver = pcall(httpGet, BASE_URL .. "/p/" .. PROJECT_ID .. "/version")
	if ok and ver and #ver > 0 and ver ~= "none" then
		loadLatest(ver)
	else
		warn("[Hula HotReload] Waiting for first build of " .. PROJECT_ID .. "...")
	end
end

-- Background build poll loop
task.spawn(function()
	while alive do
		task.wait(INTERVAL)
		if not alive then break end
		local ok, ver = pcall(httpGet, BASE_URL .. "/p/" .. PROJECT_ID .. "/version")
		if ok and ver and #ver > 0 and ver ~= "none" and ver ~= currentVersion then
			loadLatest(ver)
		end
	end
end)

-- Fast AI cursor & component highlight presence poll loop
task.spawn(function()
	while alive do
		local ok, body = pcall(httpGet, BASE_URL .. "/p/" .. PROJECT_ID .. "/presence")
		if ok and body and #body > 0 then
			local okJson, parsed = pcall(HttpService.JSONDecode, HttpService, body)
			if okJson and type(parsed) == "table" and parsed.rev ~= lastPresenceRev then
				lastPresenceRev = parsed.rev
				lastAgents = parsed.agents or {}
				applyPresence(lastAgents)
			end
		end
		task.wait(PRESENCE_INTERVAL)
	end
end)

return controller
`;
}
