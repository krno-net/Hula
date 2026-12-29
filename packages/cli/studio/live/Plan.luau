-- Decide which modules run again after a change. Pure: records in, load order out.
local Plan = {}

-- Follow a change to its importers, stopping at modules that `accepts` says can be swapped alone.
-- Returns the modules with dependencies first, or nil when a start script is reached.
function Plan.order(records, changed, accepts)
	local plan = {}
	local function spread(def)
		if plan[def] then return true end
		plan[def] = true
		local record = records[def]
		if not record or record.entry or not next(record.importers) then return false end
		if accepts(record) then return true end
		for importer in record.importers do
			if not spread(importer) then return false end
		end
		return true
	end
	for def in changed do
		if not spread(def) then return nil end
	end

	local order, seen = {}, {}
	local function visit(def)
		if seen[def] then return end
		seen[def] = true
		for dependency in records[def].imports do
			if plan[dependency] then visit(dependency) end
		end
		table.insert(order, def)
	end
	for def in plan do visit(def) end
	return order
end

return Plan
