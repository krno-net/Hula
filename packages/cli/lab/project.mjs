// Compile a project's TSX in memory and collect its stylesheets. Nothing is written to the project.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, relative, resolve } from "node:path";
import { pausable, waitingMethods } from "./pausable.mjs";

const packages = new Set(["@hula/core", "@rbxts/react", "@rbxts/react-roblox", "@rbxts/services"]);
const maxModules = 2000;
const posix = (path) => path.replaceAll("\\", "/");

export function readSettings(cwd) {
	const file = join(cwd, "hula.json");
	if (!existsSync(file)) throw new Error("No hula.json here. Run the lab from a Hula project folder.");
	const config = JSON.parse(readFileSync(file, "utf8"));
	return { entry: config.studioPreview?.entry ?? "App", styles: config.styles ?? "shared/styles" };
}

/** A path from the project root, a path under src/client, or "app" for the real client entry. */
export function findEntry(cwd, entry) {
	if (entry === "app") {
		const app = ["src/client/main.client.tsx", "src/client/index.client.tsx", "src/client/main.client.ts"].find((path) => existsSync(join(cwd, path)));
		if (!app) throw new Error("No src/client/main.client.tsx to run.");
		return { file: resolve(cwd, app), mode: "app" };
	}
	const base = resolve(cwd);
	for (const root of [cwd, join(cwd, "src/client"), join(cwd, "src")]) {
		for (const suffix of ["", ".tsx", ".ts", "/index.tsx"]) {
			const file = resolve(root, entry + suffix);
			const path = relative(base, file);
			if (path.startsWith("..") || isAbsolute(path) || !/\.tsx?$/.test(file) || !existsSync(file) || !statSync(file).isFile()) continue;
			return { file, mode: /\.client\.tsx?$/.test(file) ? "app" : "component" };
		}
	}
	throw new Error(`No ${entry}.tsx under src/client. Pass the path of a TSX file that exports App.`);
}

function loadTypeScript(cwd) {
	const project = createRequire(join(resolve(cwd), "package.json"));
	for (const from of [project, () => createRequire(project.resolve("roblox-ts/package.json"))]) {
		try {
			return (from === project ? project : from())("typescript");
		} catch {}
	}
	throw new Error("The lab needs the project's TypeScript. Install the project's dependencies first.");
}

export class Project {
	#cwd;
	#ts;
	#options;
	#cache = new Map();
	/** What functions that wait are called, anywhere in the project. */
	#pausing = new Set(waitingMethods);

	constructor(cwd) {
		this.#cwd = resolve(cwd);
		this.#ts = loadTypeScript(cwd);
		const ts = this.#ts;
		const file = join(this.#cwd, "tsconfig.json");
		const config = existsSync(file) ? ts.parseJsonConfigFileContent(ts.readConfigFile(file, ts.sys.readFile).config, ts.sys, this.#cwd).options : {};
		this.#options = {
			...config, module: ts.ModuleKind.CommonJS, importHelpers: false, noEmitHelpers: false,
			// Async functions compile to plain promises, so they use the lab's Promise and its clock.
			target: ts.ScriptTarget.ES2016, sourceMap: false, inlineSourceMap: false,
			declaration: false, incremental: false, composite: false, tsBuildInfoFile: undefined, noLib: true, isolatedModules: true,
			jsx: ts.JsxEmit.React, jsxFactory: config.jsxFactory ?? "Hula.createElement", jsxFragmentFactory: config.jsxFragmentFactory ?? "Hula.Fragment",
		};
	}

	/** Every module the entry reaches, keyed by its path in the project. */
	compile(entryFile) {
		// A file can call a function that a later file turns out to pause, so go round until no new names turn up.
		for (;;) {
			const known = this.#pausing.size;
			const compiled = this.#compile(entryFile);
			if (this.#pausing.size === known) return compiled;
		}
	}

	#compile(entryFile) {
		const modules = {};
		const queue = [entryFile];
		const id = (file) => posix(relative(this.#cwd, file));
		while (queue.length) {
			const file = queue.pop();
			if (modules[id(file)]) continue;
			if (Object.keys(modules).length >= maxModules) throw new Error("The preview imports too many modules.");
			const { code, imports } = this.#transpile(file);
			modules[id(file)] = { code, imports: Object.fromEntries(imports.map((item) => [item.spec, item.file ? id(item.file) : item.spec])) };
			for (const item of imports) if (item.file) queue.push(item.file);
		}
		return { modules, entry: id(entryFile) };
	}

	#transpile(file) {
		const { mtimeMs } = statSync(file);
		const cached = this.#cache.get(file);
		if (cached?.mtimeMs === mtimeMs && cached.names === this.#pausing.size) return cached;
		const ts = this.#ts;
		const text = readFileSync(file, "utf8");
		const { outputText, diagnostics } = ts.transpileModule(text, {
			fileName: file, compilerOptions: this.#options, reportDiagnostics: true, transformers: { before: [pausable(ts, this.#pausing)] },
		});
		const problem = diagnostics?.find(({ category }) => category === ts.DiagnosticCategory.Error);
		if (problem) {
			const at = problem.file?.getLineAndCharacterOfPosition(problem.start ?? 0);
			throw new Error(`${posix(relative(this.#cwd, file))}:${(at?.line ?? 0) + 1} ${ts.flattenDiagnosticMessageText(problem.messageText, "\n")}`);
		}
		const imports = [...new Set([...outputText.matchAll(/\brequire\("([^"\n]+)"\)/g)].map((match) => match[1]))].map((spec) => ({ spec, file: this.#resolve(spec, file) }));
		const result = { mtimeMs, names: this.#pausing.size, code: outputText, imports };
		this.#cache.set(file, result);
		return result;
	}

	#resolve(spec, from) {
		if (packages.has(spec)) return;
		const { resolvedModule } = this.#ts.resolveModuleName(spec, from, this.#options, this.#ts.sys);
		const file = resolvedModule?.resolvedFileName;
		if (!file || /\.d\.ts$/.test(file) || posix(file).includes("/node_modules/")) return;
		return file;
	}

	styles(setting) {
		const root = join(this.#cwd, "src", setting);
		const styles = [];
		const visit = (dir) => {
			for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
				const path = join(dir, entry.name);
				if (entry.isDirectory()) visit(path);
				else if (entry.name.endsWith(".css")) styles.push({ path: posix(relative(root, path)).replace(/\.css$/, ""), css: readFileSync(path, "utf8") });
			}
		};
		if (existsSync(root)) visit(root);
		return { styles, stylesPath: ["TS", ...setting.split("/").slice(1)] };
	}
}

/** Newest change below src, to notice edits between calls. */
export function lastChange(cwd) {
	const latest = { code: 0, css: 0 };
	const visit = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) visit(path);
			else {
				const kind = entry.name.endsWith(".css") ? "css" : /\.tsx?$/.test(entry.name) ? "code" : undefined;
				// A broken link or a file that was just removed has no time.
				if (kind) latest[kind] = Math.max(latest[kind], statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0);
			}
		}
	};
	const root = join(cwd, "src");
	if (existsSync(root)) visit(root);
	return latest;
}
