-- Answer questions about the running UI for agents: what is on screen, where, and why it looks so.
local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local Look = {}

local limit = 40
local documents = setmetatable({}, { __mode = "k" })

-- Where each element is written, "div#menu" to "src/client/Menu.tsx:12". Absent when the inspector is off.
local function readSources(holder)
	if not holder then return nil end
	local sources = {}
	local function read()
		local ok, index = pcall(HttpService.JSONDecode, HttpService, holder.Value)
		if not ok or type(index) ~= "table" then return end
		table.clear(sources)
		for key, place in index do sources[key] = place end
	end
	holder.Changed:Connect(read)
	read()
	return sources
end
local sources = readSources(script.Parent:FindFirstChild("Sources"))

-- Remember every Hula document, so elements can be found by their id and explained.
function Look.follow(core)
	core.DocumentRegistry.devSources = sources
	local new = core.DocumentRegistry.new
	core.DocumentRegistry.new = function(...)
		local document = new(...)
		documents[document] = true
		return document
	end
end

local function targets()
	local found = {}
	for document in documents do
		for _, key in document.presence:listTargets(600) do
			local item = document.presence:getTarget(key)
			if item then found[item] = key end
		end
	end
	return found
end

local function details(item)
	for document in documents do
		local ok, result = pcall(document.inspectElement, document, item)
		if ok and result and next(result) then return result end
	end
	return nil
end

-- Match "#id" or an element's text. Without a query, list everything that has text or an id.
-- x and y are the centre in the coordinates Studio's mouse tool uses, below the top bar.
function Look.find(query)
	assert(query == nil or type(query) == "string", "Use find with a text or #id")
	local wanted = query and query:lower()
	local ids = targets()
	local matches, items, total = {}, {}, 0
	local function visit(parent, clip)
		for _, item in parent:GetChildren() do
			if item:IsA("GuiObject") then
				if not item.Visible then continue end
				local corner, size = item.AbsolutePosition, item.AbsoluteSize
				local center = corner + size / 2
				local text = (item:IsA("TextLabel") or item:IsA("TextButton")) and item.ContentText or ""
				local id = ids[item]
				local match
				if not wanted then
					match = text ~= "" or id ~= nil
				elseif wanted:sub(1, 1) == "#" then
					match = id ~= nil and id:lower() == wanted:sub(2)
				else
					match = text:lower():find(wanted, 1, true) ~= nil
				end
				if match then
					total += 1
					if #matches < limit then
						table.insert(items, item)
						table.insert(matches, {
							id = id, text = if text ~= "" then text:sub(1, 160) else nil, kind = item.ClassName,
							x = math.round(center.X), y = math.round(center.Y),
							w = math.round(size.X), h = math.round(size.Y),
							onScreen = center.X >= clip.Min.X and center.Y >= clip.Min.Y and center.X <= clip.Max.X and center.Y <= clip.Max.Y,
						})
					end
				end
				local inside = clip
				if item.ClipsDescendants then
					inside = Rect.new(clip.Min:Max(corner), (clip.Max:Min(corner + size)):Max(clip.Min:Max(corner)))
				end
				visit(item, inside)
			elseif item:IsA("ScreenGui") then
				if item.Enabled then
					local start = item.AbsolutePosition
					visit(item, Rect.new(start, start + item.AbsoluteSize))
				end
			else
				visit(item, clip)
			end
		end
	end
	visit(Players.LocalPlayer:WaitForChild("PlayerGui"), Rect.new())
	if #items <= 3 then
		for i, item in items do matches[i].details = details(item) end
	end
	return { total = total, matches = matches }
end

return Look
