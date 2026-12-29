// Check source boundaries using the compiler already pinned by @hula/core.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire, isBuiltin } from "node:module";
import { posix as path } from "node:path";

const ts = createRequire(new URL("../packages/core/package.json", import.meta.url))("typescript");
const source = /\.(?:[cm]?js|tsx?|luau)$/;
const isTest = file => /(^|\/)tests?\/|\.test\./.test(file);
const publicFiles = {
	"@hula/core": "core/src/index.ts",
	"@hula/emulator": "emulator/index.ts",
	"@hula/emulator/luau-shim": "emulator/luau-shim.ts",
};

export function readPackages() {
	const files = new Map();
	function scan(dir) {
		for (const entry of readdirSync(path.join("packages", dir), { withFileTypes: true })) {
			const name = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				if (!["node_modules", "out", "dist", "coverage"].includes(entry.name)) scan(name);
			} else if (entry.isFile() && (source.test(name) || /\/(README\.md|package\.json)$/.test(name))) {
				files.set(name, readFileSync(path.join("packages", name), "utf8"));
			}
		}
	}
	scan("");
	return files;
}

export function checkArchitecture(files) {
	const errors = [];
	const graph = new Map();
	const folders = new Set();
	const packages = new Map();
	for (const [file, text] of files) {
		if (!file.endsWith("/package.json")) continue;
		const pkg = JSON.parse(text);
		packages.set(path.dirname(file), new Set(Object.keys({
			...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies,
		})));
	}
	const isolated = isolatedModules(files);
	for (const [file, text] of files) {
		if (!source.test(file)) continue;
		const dir = path.dirname(file);
		if (!file.startsWith("cli/registry/")) folders.add(dir);
		graph.set(file, []);
		if (file.endsWith(".luau")) {
			if (!/^cli\/studio\/(?:plugin|live)\//.test(file) && !isTest(file)) errors.push(`${file}: unexpected plugin location`);
			continue;
		}
		for (const { spec, typeOnly } of imports(file, text, errors, isolated)) {
			const target = resolve(files, dir, spec);
			if (target === null) {
				errors.push(`${file}: unresolved import ${spec}`);
				continue;
			}
			const reason = violation(file, target ?? spec);
			if (reason) errors.push(`${file} -> ${spec}: ${reason}`);
			else if (!target && !isBuiltin(spec) && spec !== "bun" && spec !== "bun:test") {
				const name = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
				const owner = file.startsWith("cli/registry/") ? "core" : file.split("/")[0];
				if (!packages.get(owner)?.has(name)) errors.push(`${file}: undeclared dependency ${name}`);
			}
			if (target && !typeOnly) graph.get(file).push(target);
		}
	}
	for (const dir of folders) {
		if (!files.get(dir + "/README.md")?.trim()) errors.push(`${dir}: missing README.md`);
	}
	for (const [file, text] of files) {
		if (!file.endsWith("/package.json")) continue;
		const manifest = JSON.parse(text);
		for (const name of Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies })) {
			if (Object.hasOwn(publicFiles, name) || name === "@hula/cloud" || name === "hula") {
				const reason = violation(file, name === "hula" ? "cli/hula.mjs" : publicFiles[name] ?? "cloud/src/server.ts");
				if (reason) errors.push(`${file} -> ${name}: ${reason}`);
			}
		}
		if (file === "cli/package.json") {
			for (const name of graph.keys()) {
				if (!name.startsWith("cli/") || isTest(name) || ["cli/pack-create.mjs", "cli/create-hula.mjs"].includes(name)) continue;
				if (!manifest.files?.includes(name.split("/")[1])) errors.push(`${name}: missing from CLI package`);
			}
		}
	}
	return [...errors, ...cycles(graph)];
}

// Bind only the modules with service restrictions. The two ambient declarations let
// the checker distinguish Roblox globals from local names and object properties.
function isolatedModules(files) {
	const options = { noResolve: true, noLib: true, types: [], target: ts.ScriptTarget.Latest };
	const modules = new Map([["services.d.ts", "declare const game: unknown, workspace: unknown;"]]);
	for (const [file, text] of files) {
		if (/^core\/src\/(css|layout)\/.*\.tsx?$/.test(file)) modules.set(file, text);
	}
	const host = ts.createCompilerHost(options);
	host.getSourceFile = (name) => modules.has(name) ? ts.createSourceFile(name, modules.get(name), options.target, true) : undefined;
	return ts.createProgram([...modules.keys()], options, host);
}

function imports(file, text, errors, program) {
	const result = [];
	const isolated = program.getSourceFile(file);
	const checker = isolated && program.getTypeChecker();
	function add(node, typeOnly = false) {
		if (node && ts.isStringLiteralLike(node)) result.push({ spec: node.text, typeOnly });
	}
	function visit(node) {
		if (checker && ts.isIdentifier(node) && (node.text === "game" || node.text === "workspace")) {
			const symbol = ts.isShorthandPropertyAssignment(node.parent)
				? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
			if (symbol?.valueDeclaration?.getSourceFile().fileName === "services.d.ts") {
				errors.push(`${file}: pass service data to CSS and layout as values`);
			}
		}
		if (ts.isImportDeclaration(node)) {
			const clause = node.importClause;
			const named = clause?.namedBindings;
			const types = named && ts.isNamedImports(named) && named.elements.length && named.elements.every(e => e.isTypeOnly);
			add(node.moduleSpecifier, clause?.isTypeOnly || (!clause?.name && types));
		} else if (ts.isExportDeclaration(node)) {
			const named = node.exportClause;
			const types = named && ts.isNamedExports(named) && named.elements.length && named.elements.every(e => e.isTypeOnly);
			add(node.moduleSpecifier, node.isTypeOnly || types);
		} else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
			add(node.argument.literal, true);
		} else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
			add(node.moduleReference.expression, node.isTypeOnly);
		} else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
			(ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
			add(node.arguments[0]);
		}
		ts.forEachChild(node, visit);
	}
	visit(isolated ?? ts.createSourceFile(file, text, ts.ScriptTarget.Latest));
	return result;
}

function resolve(files, dir, spec) {
	if (Object.hasOwn(publicFiles, spec)) return files.has(publicFiles[spec]) ? publicFiles[spec] : null;
	if (/^(?:@hula\/(?:core|emulator|cloud)|hula)(?:\/|$)/.test(spec)) return null;
	if (!spec.startsWith(".")) return undefined;
	const base = path.join(dir, spec);
	if (base.startsWith("../examples/starter/") && existsSync(path.join("packages", base))) return base;
	for (const suffix of ["", ".ts", ".tsx", ".mjs", ".js", ".cjs", "/index.ts", "/index.tsx", "/index.js"]) {
		if (files.has(base + suffix)) return base + suffix;
	}
	return null;
}

function violation(file, target) {
	if (isTest(file)) return;
	if (isTest(target)) return "production code cannot import tests";
	if (target.startsWith("../") && file !== "emulator/dev-server.ts") return "only the emulator demo may load starter sources";
	const owner = file.split("/")[0];
	const other = target.split("/")[0];
	if (file.startsWith("core/src/css/") && !target.startsWith("core/src/css/")) return "CSS must stay independent";
	if (file.startsWith("core/src/layout/") && !/^core\/src\/(css|layout)\//.test(target)) return "layout may only import CSS and layout";
	if (target.startsWith("emulator/src/") && owner !== "emulator") return "use the emulator entry point";
	if (file.startsWith("cli/studio/") && target.startsWith("cli/commands/")) return "Studio cannot depend on command dispatch";
	if (owner === other || !["core", "cli", "emulator", "cloud"].includes(other)) return;
	if (owner === "cloud" && ["core/src/index.ts", "cli/api.mjs", "emulator/index.ts"].includes(target)) return;
	// The two hosts that run Hula in the emulator.
	if (["emulator/dev-server.ts", "emulator/lab/runtime.ts"].includes(file) && target === "core/src/index.ts") return;
	if (file.startsWith("cli/registry/") && target === "core/src/index.ts") return;
	return "undeclared package boundary";
}

function cycles(graph) {
	const done = new Set(), active = new Set(), errors = [];
	function visit(file) {
		if (active.has(file)) {
			const stack = [...active];
			errors.push("Import cycle: " + [...stack.slice(stack.indexOf(file)), file].join(" -> "));
			return;
		}
		if (done.has(file)) return;
		active.add(file);
		for (const next of graph.get(file) ?? []) visit(next);
		active.delete(file);
		done.add(file);
	}
	for (const file of graph.keys()) visit(file);
	return errors;
}
