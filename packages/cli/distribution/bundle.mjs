// Single-file Luau loadstring bundler for Hula (roblox-ts + @hula/core + @rbxts/react + .css).
// Walks default.project.json using Rojo's exact tree/init/CSS rules and emits one standalone .luau file
// that executes via `local Lib = loadstring(game:HttpGet("..."))()` with full Luau JIT (no setfenv).

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** Picks a Luau long-bracket string literal [===[...]===] guaranteed not to collide with `text`. */
function luauLongString(text) {
	let eq = "";
	while (text.includes(`]${eq}]`) || text.endsWith(`]${eq}`)) eq += "=";
	// Lua strips a single leading newline immediately after `[=[`, so prepend one if text starts with \n or \r.
	const prefix = text.startsWith("\n") || text.startsWith("\r") ? "\n" : "";
	return `[${eq}[${prefix}${text}]${eq}]`;
}

function stripScriptExt(filename) {
	return filename
		.replace(/\.client\.luau?$/i, "")
		.replace(/\.server\.luau?$/i, "")
		.replace(/\.luau?$/i, "");
}

function shouldSkipFile(name) {
	const low = name.toLowerCase();
	if (low === "package.json" || low === "tsconfig.json" || low.endsWith(".d.ts") || low.endsWith(".tsbuildinfo")) return true;
	if (low.endsWith(".spec.lua") || low.endsWith(".spec.luau") || low.endsWith(".test.lua") || low.endsWith(".test.luau")) return true;
	if (low.endsWith(".md") || low.endsWith(".txt") || low.endsWith(".map") || low.endsWith(".lock")) return true;
	return false;
}

/**
 * Builds an in-memory virtual Rojo tree:
 * Node = { id, name, className, children: Map<string, Node>, source?: string, value?: string }
 */
function buildVirtualTree(projectJsonPath, includeServer = false) {
	const projectDir = dirname(resolve(projectJsonPath));
	const project = JSON.parse(readFileSync(projectJsonPath, "utf8"));
	let nextId = 1;
	const nodes = [];

	function makeNode(name, className) {
		const node = { id: nextId++, name, className, children: new Map(), source: undefined, value: undefined };
		nodes.push(node);
		return node;
	}

	function attachChild(parent, child) {
		parent.children.set(child.name, child);
		child.parent = parent;
		return child;
	}

	function renameNode(node, newName) {
		if (!newName || node.name === newName) return;
		if (node.parent) {
			node.parent.children.delete(node.name);
			node.name = newName;
			node.parent.children.set(newName, node);
		} else {
			node.name = newName;
		}
	}

	function ingestFsPath(fsPath, targetNode, visitedDirs) {
		if (!existsSync(fsPath)) return;
		const st = statSync(fsPath);
		if (st.isFile()) {
			const low = fsPath.toLowerCase();
			if (low.endsWith(".luau") || low.endsWith(".lua")) {
				targetNode.className = "ModuleScript";
				targetNode.source = readFileSync(fsPath, "utf8");
			} else if (low.endsWith(".css")) {
				targetNode.className = "StringValue";
				targetNode.value = readFileSync(fsPath, "utf8");
			}
			return;
		}
		if (!st.isDirectory()) return;

		const real = resolve(fsPath);
		if (visitedDirs.has(real)) return;
		visitedDirs.add(real);

		const entries = readdirSync(fsPath).sort();
		// Rojo rule: a directory containing default.project.json (e.g. @rbxts/react, @rbxts-js/react -> "React") delegates its tree and name to that project file.
		if (entries.includes("default.project.json") && resolve(fsPath) !== projectDir) {
			const nested = JSON.parse(readFileSync(join(fsPath, "default.project.json"), "utf8"));
			const nestedTree = nested.tree;
			if (nestedTree && typeof nestedTree === "object") {
				// Only rename folders inside @rbxts-js (where folder "react" exports as "React"), keep @rbxts/* npm package names intact
				if (nested.name && targetNode.parent?.name === "@rbxts-js") {
					renameNode(targetNode, nested.name);
				}
				if (nestedTree.$className) targetNode.className = nestedTree.$className;
				if (nestedTree.$path) ingestFsPath(resolve(fsPath, nestedTree.$path), targetNode, visitedDirs);
				for (const [k, v] of Object.entries(nestedTree)) {
					if (k.startsWith("$") || typeof v !== "object" || v === null) continue;
					const child = targetNode.children.get(k) ?? attachChild(targetNode, makeNode(k, v.$className ?? "Folder"));
					if (v.$path) ingestFsPath(resolve(fsPath, v.$path), child, visitedDirs);
				}
				return;
			}
		}

		// Rojo rule: init.luau / init.lua turns the directory itself into a ModuleScript.
		for (const initName of ["init.luau", "init.lua"]) {
			if (entries.includes(initName)) {
				targetNode.className = "ModuleScript";
				targetNode.source = readFileSync(join(fsPath, initName), "utf8");
				break;
			}
		}

		for (const entry of entries) {
			if (entry === "init.luau" || entry === "init.lua" || entry.startsWith(".") || shouldSkipFile(entry)) continue;
			const full = join(fsPath, entry);
			let entryStat;
			try {
				entryStat = statSync(full);
			} catch {
				continue;
			}
			if (entryStat.isDirectory()) {
				const child = targetNode.children.get(entry) ?? attachChild(targetNode, makeNode(entry, "Folder"));
				ingestFsPath(full, child, visitedDirs);
			} else if (entryStat.isFile()) {
				const low = entry.toLowerCase();
				if (low.endsWith(".server.luau") || low.endsWith(".server.lua")) {
					if (!includeServer) continue;
				}
				if (low.endsWith(".luau") || low.endsWith(".lua")) {
					const modName = stripScriptExt(entry);
					const child = targetNode.children.get(modName) ?? attachChild(targetNode, makeNode(modName, "ModuleScript"));
					child.className = "ModuleScript";
					child.source = readFileSync(full, "utf8");
				} else if (low.endsWith(".css")) {
					const cssName = entry.replace(/\.css$/i, "");
					const child = targetNode.children.get(cssName) ?? attachChild(targetNode, makeNode(cssName, "StringValue"));
					child.className = "StringValue";
					child.value = readFileSync(full, "utf8");
				}
			}
		}
	}

	function ingestTreeNode(name, spec, parent) {
		const className = spec.$className ?? "Folder";
		const node = parent.children.get(name) ?? attachChild(parent, makeNode(name, className));
		if (spec.$path) {
			ingestFsPath(resolve(projectDir, spec.$path), node, new Set());
		}
		for (const [k, v] of Object.entries(spec)) {
			if (k.startsWith("$") || typeof v !== "object" || v === null) continue;
			if (k === "ServerScriptService" && !includeServer) continue;
			ingestTreeNode(k, v, node);
		}
	}

	const root = makeNode("DataModel", "DataModel");
	const treeSpec = project.tree ?? {};
	for (const [k, v] of Object.entries(treeSpec)) {
		if (k.startsWith("$") || typeof v !== "object" || v === null) continue;
		if (k === "ServerScriptService" && !includeServer) continue;
		ingestTreeNode(k, v, root);
	}

	return { projectName: project.name ?? "hula-bundle", root, nodes };
}

function findByPath(root, dotOrSlashPath) {
	const parts = dotOrSlashPath
		.replace(/^\/+|\/+$/g, "")
		.split(/[/.]+/)
		.filter(Boolean);
	let cur = root;
	for (const part of parts) {
		const nextNode = cur.children.get(part);
		if (!nextNode) return undefined;
		cur = nextNode;
	}
	return cur;
}

function autoDetectEntry(root, hulaConfig) {
	if (hulaConfig?.entry) {
		const raw = hulaConfig.entry.replace(/\.tsx?$|\.luau?$/, "");
		const noIndex = raw.replace(/\/index$/, "");
		const candidates = [
			raw,
			noIndex,
			`ReplicatedStorage/TS/${raw.replace(/^shared\//, "")}`,
			`ReplicatedStorage/TS/${noIndex.replace(/^shared\//, "")}`,
			"ReplicatedStorage/TS",
			`StarterPlayer/StarterPlayerScripts/TS/${raw.replace(/^client\//, "")}`,
		];
		for (const c of candidates) {
			const found = findByPath(root, c);
			if (found && found.className === "ModuleScript") return found;
		}
		throw new Error(`entry "${hulaConfig.entry}" not found in compiled Rojo tree (check hula.json or pass --entry)`);
	}
	const defaults = [
		"ReplicatedStorage/TS/index",
		"ReplicatedStorage/TS",
		"StarterPlayer/StarterPlayerScripts/TS/index",
		"StarterPlayer/StarterPlayerScripts/TS/main",
	];
	for (const d of defaults) {
		const found = findByPath(root, d);
		if (found && found.className === "ModuleScript") return found;
	}
	throw new Error("could not auto-detect entry module. Pass --entry <path> (e.g. --entry ReplicatedStorage/TS/index)");
}

const RUNTIME_PRELUDE = `--[[
  Hula Single-File Luau Bundle (loadstring-compatible, zero-setfenv)
  Usage:
    local Lib = loadstring(game:HttpGet("https://.../bundle.luau"))()
]]
local __REAL_GAME = game
local __REAL_REQUIRE = require
local __NOOP_CONN = { Disconnect = function() end }
local __NOOP_SIGNAL = { Connect = function() return __NOOP_CONN end, Wait = function() end }

local __NODE_MT = {}
__NODE_MT.__index = function(self, k)
	if k == "FindFirstChild" then
		return function(s, name) return s._children[name] end
	elseif k == "WaitForChild" then
		return function(s, name)
			local c = s._children[name]
			if c == nil then error("Hula bundle: missing virtual child '" .. tostring(name) .. "' under " .. s:GetFullName(), 2) end
			return c
		end
	elseif k == "GetChildren" then
		return function(s)
			local out = {}
			for _, c in pairs(s._children) do table.insert(out, c) end
			return out
		end
	elseif k == "GetDescendants" then
		return function(s)
			local out = {}
			local function walk(n)
				for _, c in pairs(n._children) do
					table.insert(out, c)
					walk(c)
				end
			end
			walk(s)
			return out
		end
	elseif k == "IsA" then
		return function(s, cls) return s.ClassName == cls or cls == "Instance" end
	elseif k == "GetFullName" then
		return function(s)
			local parts = {}
			local cur = s
			while cur and cur.ClassName ~= "DataModel" do
				table.insert(parts, 1, cur.Name)
				cur = cur.Parent
			end
			return table.concat(parts, ".")
		end
	elseif k == "FindFirstAncestorWhichIsA" then
		return function(s, cls)
			local cur = s.Parent
			while cur do
				if cur.ClassName == cls then return cur end
				cur = cur.Parent
			end
			return nil
		end
	elseif k == "Changed" or k == "DescendantAdded" or k == "DescendantRemoving" then
		return __NOOP_SIGNAL
	end
	return self._children[k]
end

local __NODES = {}
local __MODULES = {}
local __CACHE = {}
local __LOADING = {}

local function __makeNode(id, name, className, parentId, value)
	local node = setmetatable({
		_id = id,
		Name = name,
		ClassName = className,
		Parent = parentId and __NODES[parentId] or nil,
		Value = value,
		_children = {},
	}, __NODE_MT)
	__NODES[id] = node
	if node.Parent then
		node.Parent._children[name] = node
	end
	return node
end
`;

const RUNTIME_EPILOGUE = `
local __VFS_RS = __NODES[1] and __NODES[1]._children["ReplicatedStorage"] or nil
local __REAL_RS = __REAL_GAME:GetService("ReplicatedStorage")

local __RS_PROXY = setmetatable({}, {
	__index = function(_, k)
		if k == "FindFirstChild" then
			return function(_, name, recursive)
				if __VFS_RS and __VFS_RS._children[name] then return __VFS_RS._children[name] end
				return __REAL_RS:FindFirstChild(name, recursive)
			end
		elseif k == "WaitForChild" then
			return function(_, name, timeout)
				if __VFS_RS and __VFS_RS._children[name] then return __VFS_RS._children[name] end
				return __REAL_RS:WaitForChild(name, timeout)
			end
		end
		if __VFS_RS and __VFS_RS._children[k] then return __VFS_RS._children[k] end
		local v = __REAL_RS[k]
		if type(v) == "function" then
			return function(_, ...) return v(__REAL_RS, ...) end
		end
		return v
	end,
})

local __GAME_PROXY = setmetatable({}, {
	__index = function(_, k)
		if k == "GetService" then
			return function(_, name)
				if name == "ReplicatedStorage" then return __RS_PROXY end
				return __REAL_GAME:GetService(name)
			end
		elseif k == "ReplicatedStorage" then
			return __RS_PROXY
		end
		local v = __REAL_GAME[k]
		if type(v) == "function" then
			return function(_, ...) return v(__REAL_GAME, ...) end
		end
		return v
	end,
})

local function __require(target)
	if type(target) == "table" and target._id ~= nil then
		local id = target._id
		if __CACHE[id] ~= nil then return __CACHE[id] end
		local fn = __MODULES[id]
		if fn == nil then
			error("Hula bundle: no module body for " .. target:GetFullName(), 2)
		end
		if __LOADING[id] then
			error("Hula bundle: circular require at " .. target:GetFullName(), 2)
		end
		__LOADING[id] = true
		local result = fn(target, __require, __GAME_PROXY)
		__LOADING[id] = nil
		__CACHE[id] = result
		return result
	end
	return __REAL_REQUIRE(target)
end
`;

const RUNTIME_SPLIT_FOOTER = `
local __USER_ID_START = 100000
local __SPS_NODE = __NODES[1]._children["StarterPlayer"] or __makeNode(99998, "StarterPlayer", "StarterPlayer", 1, nil)
local __SPS_SCRIPTS = __SPS_NODE._children["StarterPlayerScripts"] or __makeNode(99999, "StarterPlayerScripts", "StarterPlayerScripts", __SPS_NODE._id, nil)

local function __clearUserTree()
	for id, _ in pairs(__NODES) do
		if id >= __USER_ID_START then
			__NODES[id] = nil
			__MODULES[id] = nil
			__CACHE[id] = nil
			__LOADING[id] = nil
		end
	end
	if __VFS_RS then __VFS_RS._children["TS"] = nil end
	__SPS_SCRIPTS._children["TS"] = nil
end

local function __loadUserBundle(registerFn)
	__clearUserTree()
	local entryId, stylesId = registerFn(__makeNode, __MODULES, __VFS_RS._id, __SPS_SCRIPTS._id)
	local css = {}
	local stylesNode = stylesId and __NODES[stylesId] or (__VFS_RS and __VFS_RS._children["TS"] and __VFS_RS._children["TS"]._children["styles"]) or nil
	if stylesNode then
		local desc = stylesNode:GetDescendants()
		table.sort(desc, function(a, b) return a:GetFullName() < b:GetFullName() end)
		for _, d in ipairs(desc) do
			if d.ClassName == "StringValue" and type(d.Value) == "string" then
				table.insert(css, d.Value)
			end
		end
	end
	local exports = __require(__NODES[entryId])
	return {
		exports = exports,
		css = css,
		styles = stylesNode,
	}
end

local __NM = __VFS_RS:WaitForChild("rbxts_include"):WaitForChild("node_modules")
local __CORE = __require(__NM:WaitForChild("@hula"):WaitForChild("core"):WaitForChild("out"))
local __REACT = __require(__NM:WaitForChild("@rbxts"):WaitForChild("react"))
local __REACT_ROBLOX = __require(__NM:WaitForChild("@rbxts"):WaitForChild("react-roblox"))
local __SERVICES = __require(__NM:WaitForChild("@rbxts"):WaitForChild("services"))

return {
	Hula = __CORE.Hula,
	HulaProvider = __CORE.HulaProvider,
	mount = __CORE.mount,
	HulaErrorBoundary = __CORE.HulaErrorBoundary,
	useHulaDocument = __CORE.useHulaDocument,
	DocumentRegistry = __CORE.DocumentRegistry,
	IconRegistry = __CORE.IconRegistry,
	PresenceManager = __CORE.PresenceManager,
	HtmlView = __CORE.HtmlView,
	parseHtml = __CORE.parseHtml,
	isCtrlDown = __CORE.isCtrlDown,
	isCtrlKey = __CORE.isCtrlKey,
	onInputBegan = __CORE.onInputBegan,
	onInputChanged = __CORE.onInputChanged,
	onInputEnded = __CORE.onInputEnded,
	HULA_WEB_PARITY_SPEC = __CORE.HULA_WEB_PARITY_SPEC,
	cn = __CORE.cn,
	React = __REACT,
	ReactRoblox = __REACT_ROBLOX,
	Services = __SERVICES,
	__loadUserBundle = __loadUserBundle,
}
`;

export function exportRuntimeBundle({ projectJson = "default.project.json", out }) {
	if (!existsSync(projectJson)) {
		throw new Error(`no ${projectJson} found. Run this from a Hula project folder.`);
	}
	const { root, nodes } = buildVirtualTree(projectJson, false);
	// Keep only DataModel -> ReplicatedStorage -> rbxts_include subtree (zero user TS or CSS)
	const keep = new Set();
	const collectSubtree = (n) => {
		if (!n) return;
		keep.add(n.id);
		for (const c of n.children.values()) collectSubtree(c);
	};
	keep.add(root.id);
	const rs = root.children.get("ReplicatedStorage");
	if (rs) {
		keep.add(rs.id);
		collectSubtree(rs.children.get("rbxts_include"));
	}

	const parentById = new Map();
	const walkParents = (node) => {
		for (const child of node.children.values()) {
			if (keep.has(child.id)) {
				parentById.set(child.id, node.id);
				walkParents(child);
			}
		}
	};
	walkParents(root);

	const lines = [RUNTIME_PRELUDE];
	let moduleCount = 0;
	for (const n of nodes) {
		if (!keep.has(n.id)) continue;
		const pid = parentById.get(n.id);
		lines.push(`__makeNode(${n.id}, ${JSON.stringify(n.name)}, ${JSON.stringify(n.className)}, ${pid ?? "nil"}, nil)`);
	}
	for (const n of nodes) {
		if (!keep.has(n.id) || n.source === undefined) continue;
		moduleCount++;
		lines.push(`__MODULES[${n.id}] = function(script, require, game)`);
		lines.push(n.source);
		lines.push("end");
	}
	lines.push(RUNTIME_EPILOGUE);
	lines.push(RUNTIME_SPLIT_FOOTER);

	const outputPath = out ?? join("dist", "hula-runtime.luau");
	mkdirSync(dirname(resolve(outputPath)), { recursive: true });
	const content = lines.join("\n") + "\n";
	writeFileSync(outputPath, content, "utf8");
	return { outputPath, bytes: Buffer.byteLength(content, "utf8"), moduleCount, cssCount: 0, entryPath: "hula-runtime" };
}

export function exportUserAppBundle({ projectJson = "default.project.json", hulaConfig = {}, entry, out }) {
	if (!existsSync(projectJson)) {
		throw new Error(`no ${projectJson} found. Run this from a Hula project folder.`);
	}
	const { projectName, root } = buildVirtualTree(projectJson, false);
	const entryNode = entry ? findByPath(root, entry) ?? autoDetectEntry(root, { entry }) : autoDetectEntry(root, hulaConfig);

	const rsTs = root.children.get("ReplicatedStorage")?.children.get("TS");
	const spsTs = root.children.get("StarterPlayer")?.children.get("StarterPlayerScripts")?.children.get("TS");
	const stylesNode = rsTs?.children.get("styles");

	// Reassign user node IDs starting at 100001 so they attach cleanly onto the shared runtime VFS.
	let nextUserId = 100001;
	const userIdMap = new Map();
	const userNodes = [];
	const userParentExpr = new Map();

	const collectUser = (node, parentExpr) => {
		if (!node) return;
		const uid = nextUserId++;
		userIdMap.set(node, uid);
		userNodes.push(node);
		userParentExpr.set(uid, parentExpr);
		for (const child of node.children.values()) collectUser(child, String(uid));
	};
	collectUser(rsTs, "__RS_ID");
	collectUser(spsTs, "__SPS_ID");

	const entryUid = userIdMap.get(entryNode);
	if (entryUid === undefined) {
		throw new Error(`entry "${entryNode.name}" is outside ReplicatedStorage/TS or StarterPlayerScripts/TS`);
	}
	const stylesUid = stylesNode ? userIdMap.get(stylesNode) : undefined;

	const lines = [
		`-- Hula User App Chunk (requires hula-runtime.luau)`,
		`-- Usage: local App = loadstring(chunk)()(Runtime)`,
		`return function(Runtime)`,
		`\treturn Runtime.__loadUserBundle(function(__makeNode, __MODULES, __RS_ID, __SPS_ID)`,
	];

	let moduleCount = 0;
	let cssCount = 0;
	for (const n of userNodes) {
		const uid = userIdMap.get(n);
		const pExpr = userParentExpr.get(uid);
		const valLit = n.value !== undefined ? luauLongString(n.value) : "nil";
		if (n.value !== undefined) cssCount++;
		lines.push(`\t\t__makeNode(${uid}, ${JSON.stringify(n.name)}, ${JSON.stringify(n.className)}, ${pExpr}, ${valLit})`);
	}
	for (const n of userNodes) {
		if (n.source === undefined) continue;
		const uid = userIdMap.get(n);
		moduleCount++;
		lines.push(`\t\t__MODULES[${uid}] = function(script, require, game)`);
		lines.push(n.source);
		lines.push(`\t\tend`);
	}
	lines.push(`\t\treturn ${entryUid}, ${stylesUid ?? "nil"}`);
	lines.push(`\tend)`);
	lines.push(`end`);

	const outputPath = out ?? join("dist", `${projectName}.app.luau`);
	mkdirSync(dirname(resolve(outputPath)), { recursive: true });
	const content = lines.join("\n") + "\n";
	writeFileSync(outputPath, content, "utf8");
	return { outputPath, bytes: Buffer.byteLength(content, "utf8"), moduleCount, cssCount, entryPath: entryNode.name };
}

export function exportBundle({ projectJson = "default.project.json", hulaConfig = {}, entry, out }) {
	if (!existsSync(projectJson)) {
		throw new Error(`no ${projectJson} found. Run this from a Hula project folder.`);
	}
	const { projectName, root, nodes } = buildVirtualTree(projectJson, false);
	const entryNode = entry ? findByPath(root, entry) ?? autoDetectEntry(root, { entry }) : autoDetectEntry(root, hulaConfig);

	const parentById = new Map();
	const walkParents = (node) => {
		for (const child of node.children.values()) {
			parentById.set(child.id, node.id);
			walkParents(child);
		}
	};
	walkParents(root);

	const lines = [RUNTIME_PRELUDE];
	let moduleCount = 0;
	let cssCount = 0;

	for (const n of nodes) {
		const pid = parentById.get(n.id);
		const valLit = n.value !== undefined ? luauLongString(n.value) : "nil";
		if (n.value !== undefined) cssCount++;
		lines.push(`__makeNode(${n.id}, ${JSON.stringify(n.name)}, ${JSON.stringify(n.className)}, ${pid ?? "nil"}, ${valLit})`);
	}

	for (const n of nodes) {
		if (n.source === undefined) continue;
		moduleCount++;
		lines.push(`__MODULES[${n.id}] = function(script, require, game)`);
		lines.push(n.source);
		lines.push("end");
	}

	lines.push(RUNTIME_EPILOGUE);
	lines.push(`return __require(__NODES[${entryNode.id}])`);

	const outputPath = out ?? join("dist", `${projectName}.luau`);
	mkdirSync(dirname(resolve(outputPath)), { recursive: true });
	const content = lines.join("\n") + "\n";
	writeFileSync(outputPath, content, "utf8");

	return {
		outputPath,
		bytes: Buffer.byteLength(content, "utf8"),
		moduleCount,
		cssCount,
		entryPath: entryNode.name,
	};
}
