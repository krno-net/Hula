-- Swap React components while their state stays. Each component keeps one stable identity,
-- `outer`, for as long as the client runs. Only the function behind it changes.
local Refresh = {}

local hooksWithDeps = { "useEffect", "useLayoutEffect", "useMemo", "useCallback", "useImperativeHandle" }

function Refresh.new(React)
	local self = {}
	local byModule = {} -- [module] = { [name] = family }
	local known = setmetatable({}, { __mode = "k" }) -- every outer and context
	local create = React.createElement
	local useReducer, useLayoutEffect = React.useReducer, React.useLayoutEffect
	local version -- of the component rendering now
	local MEMO = React.memo(function() end)["$$typeof"]
	local FORWARD = React.forwardRef(function() end)["$$typeof"]
	local CONTEXT = React.createContext(nil)["$$typeof"]

	-- New code must run its effects and memos again, even when their dependencies are equal.
	for _, name in hooksWithDeps do
		local original = React[name]
		local position = if name == "useImperativeHandle" then 3 else 2
		React[name] = function(...)
			local args = table.pack(...)
			local deps = args[position]
			if version and type(deps) == "table" then
				deps = table.clone(deps)
				local last = 0
				for index in deps do
					if type(index) == "number" and index > last then last = index end
				end
				deps[last + 1] = version
				args[position] = deps
			end
			return original(table.unpack(args, 1, math.max(args.n, position)))
		end
	end

	local function callable(value)
		if type(value) == "function" then return value end
		if value["$$typeof"] == MEMO then return callable(value.type) end
		return value.render
	end

	local function increment(n) return n + 1 end

	-- An error leaves `unfinished` set. React removes a prop named `ref`, so it travels as `forwarded`.
	local function draw(family, args)
		family.unfinished = true
		version = family.version
		local result = family.render(args.props, args.forwarded)
		version = nil
		family.unfinished = false
		return result
	end

	-- A new body is a new component to React, so its state starts again.
	local function newBody(family)
		return function(args) return draw(family, args) end
	end

	local function host(family, args)
		local _, force = useReducer(increment, 0)
		useLayoutEffect(function()
			family.mounted[force] = true
			return function() family.mounted[force] = nil end
		end, {})
		if family.hooked then return create(family.body, args) end
		return draw(family, args)
	end

	local function newOuter(family, value)
		local outer
		if family.hooked then
			outer = function(props, ref) return host(family, { props = props, forwarded = ref }) end
		else
			-- Without hooks a component may also be called as a plain function, any number of times.
			local function inner(args) return host(family, args) end
			outer = function(props, ref) return create(inner, { props = props, forwarded = ref }) end
		end
		if type(value) == "function" then return outer end
		local inside = if value["$$typeof"] == MEMO then value.type else value
		if type(inside) == "table" then outer = React.forwardRef(outer) end
		if value["$$typeof"] == MEMO then
			outer = React.memo(outer, if value.compare then function(a, b) return family.compare(a, b) end else nil)
		end
		return outer
	end

	local function kindOf(value)
		if type(value) == "function" then return "function" end
		local kind = type(value) == "table" and value["$$typeof"]
		if kind == CONTEXT then return "context" end
		if kind == MEMO then return if type(value.type) == "table" then "memo ref" else "memo" end
		return if kind == FORWARD then "ref" else nil
	end

	-- Called where a module defines a component. Returns what the module should use instead.
	function self.register(module, name, value, signature, pending)
		local kind = kindOf(value)
		if not kind or known[value] then return value end
		if kind == "memo" or kind == "memo ref" then
			kind ..= if value.compare then " compare" else ""
		end
		local families = byModule[module] or {}
		byModule[module] = families
		local family = families[name]
		if family and family.kind == kind then
			if kind == "context" then return family.outer end
			table.insert(pending, { family = family, value = value, signature = signature })
			return family.outer
		end
		-- Importers still hold the old identity, for example after wrapping a component in memo().
		if family then pending.replaced = true end
		family = {
			kind = kind, signature = signature, hooked = signature ~= "", version = {}, mounted = {},
			compare = type(value) == "table" and value.compare,
		}
		family.body = newBody(family)
		if kind == "context" then
			family.outer = value
		else
			family.render = callable(value)
			family.outer = newOuter(family, value)
		end
		families[name] = family
		known[family.outer] = true
		return family.outer
	end

	-- Put new versions in place and draw them. Components using a hook that changed start again.
	function self.commit(pending, batch, hooksChanged)
		local force = {}
		local kept = true
		for _, change in pending do
			local family, signature = change.family, change.signature
			local custom = hooksChanged and signature:sub(-1) == "+"
			if signature ~= family.signature or custom then
				family.body = newBody(family)
				if family.signature ~= "" and next(family.mounted) then kept = false end
			end
			family.signature = signature
			family.hooked = signature ~= ""
			family.render = callable(change.value)
			family.compare = type(change.value) == "table" and change.value.compare
			family.version = {}
			for update in family.mounted do force[update] = true end
		end
		batch(function()
			for update in force do update() end
		end)
		return kept
	end

	-- A component that never finished rendering threw an error, and React removed the screen.
	function self.broken()
		for _, families in byModule do
			for _, family in families do
				if family.unfinished then return true end
			end
		end
		return false
	end

	-- Only modules that export nothing but components can be swapped on their own.
	function self.accepts(exports)
		if type(exports) ~= "table" or next(exports) == nil then return false end
		for _, value in exports do
			if (type(value) ~= "function" and type(value) ~= "table") or not known[value] then return false end
		end
		return true
	end

	return self
end

return Refresh
