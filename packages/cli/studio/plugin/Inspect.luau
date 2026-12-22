-- Read only visible descendants of this dock. Never serialize input contents or asset URLs.
local Inspect = {}
-- The standalone Luau test runner has no Rojo ModuleScripts.
local maxNodes = if script then require(script.Parent.Protocol).limits.maxNodes else 600

local function hex(color)
	return "#" .. color:ToHex()
end

local function label(s)
	local count = utf8.offset(s, 161)
	return count and s:sub(1, count - 1) or s
end

function Inspect.read(host, presence, doc)
	local lookup = {}
	if presence and presence.getTarget then
		local keys = presence:listTargets(maxNodes)
		table.sort(keys)
		for _, key in keys do
			local gui = presence:getTarget(key)
			if gui and not lookup[gui] then lookup[gui] = label(key) end
		end
	end
	local origin, size = host.AbsolutePosition, host.AbsoluteSize
	local result = { width = math.round(size.X), height = math.round(size.Y), nodes = {}, truncated = false }
	local visited = 0
	local function walk(parent, index, depth)
		if depth > 40 then result.truncated = true return end
		for _, item in parent:GetChildren() do
			visited += 1
			if visited > 2500 or #result.nodes >= maxNodes then result.truncated = true return end
			if item:IsA("Folder") then
				walk(item, index, depth + 1)
			elseif item:IsA("GuiObject") and item.Visible then
				if item:IsA("CanvasGroup") and item.GroupTransparency == 1 then continue end
				local pos = item.AbsolutePosition - origin
				local dims = item.AbsoluteSize
				local node = {
					parent = index, kind = item.ClassName, target = lookup[item],
					x = math.round(pos.X), y = math.round(pos.Y),
					w = math.round(dims.X), h = math.round(dims.Y),
					z = item.ZIndex, background = hex(item.BackgroundColor3),
					opacity = 1 - item.BackgroundTransparency, clip = item.ClipsDescendants,
				}
				if doc and doc.inspectElement then node.details = doc:inspectElement(item) end
				if item:IsA("TextLabel") or item:IsA("TextButton") then
					node.text = label(item.ContentText)
					node.fits = item.TextFits
					node.font = label(item.FontFace.Family)
					node.weight = item.FontFace.Weight.Name
					node.size = item.TextSize
					node.color = hex(item.TextColor3)
					node.align = item.TextXAlignment.Name
				end
				if item:IsA("GuiButton") then node.active = item.Active and item.Interactable end
				if item:IsA("ScrollingFrame") then node.scrollY = math.round(item.CanvasPosition.Y) end
				table.insert(result.nodes, node)
				walk(item, #result.nodes, depth + 1)
			end
		end
	end
	walk(host, 0, 0)
	return result
end

return Inspect
