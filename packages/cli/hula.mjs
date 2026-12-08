#!/usr/bin/env node
// hula create <dir> [--module] | hula add <theme|component...> | hula dev | hula build | hula export [--entry <path>] [--out <file>]
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, readdirSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportBundle, exportRuntimeBundle, exportUserAppBundle } from "./bundle.mjs";
import { createProject } from "./scaffold.mjs";

const registry = join(dirname(fileURLToPath(import.meta.url)), "registry");
const [command, ...args] = process.argv.slice(2);

function fail(message) {
	console.error(`hula: ${message}`);
	process.exit(1);
}

function readConfig() {
	if (!existsSync("hula.json")) fail("no hula.json here. Run this from a Hula project folder.");
	return JSON.parse(readFileSync("hula.json", "utf8"));
}

// The registry is shadcn-html's own CSS (see registry/SOURCE and registry/LICENSE-shadcn-html), plus React
// components (registry/ui) for the parts shadcn-html builds with a script that creates elements: toast, combobox...
// Each item maps to its files: { css, tsx }.
function registryItems() {
	const items = new Map([["theme", { css: join(registry, "theme.css") }]]);
	for (const f of readdirSync(join(registry, "components"))) items.set(f.replace(/\.css$/, ""), { css: join(registry, "components", f) });
	for (const f of readdirSync(join(registry, "ui"))) {
		const name = f.replace(/\.tsx$/, "");
		items.set(name, { ...(items.get(name) ?? {}), tsx: join(registry, "ui", f) });
	}
	return items;
}

function copy(from, dest, overwrite) {
	if (existsSync(dest) && !overwrite) {
		console.log(`skipped ${dest} (already exists, pass --overwrite to replace it)`);
		return;
	}
	mkdirSync(dirname(dest), { recursive: true });
	copyFileSync(from, dest);
	console.log(`added ${dest}`);
}

function add(names, overwrite) {
	const items = registryItems();
	const available = [...items.keys()].join(", ");
	if (names.length === 0) fail(`name what to add. Available: ${available}`);
	// Names come from the command line: only accept ones in the registry (no path tricks), and check all before copying any.
	const unknown = names.filter((n) => !items.has(n));
	if (unknown.length > 0) fail(`unknown "${unknown.join(", ")}". Available: ${available}`);
	const config = readConfig();
	const styles = join("src", config.styles);
	const ui = join("src", config.ui ?? "client/ui");
	for (const name of names) {
		const item = items.get(name);
		if (item.css) copy(item.css, name === "theme" ? join(styles, "theme.css") : join(styles, "components", `${name}.css`), overwrite);
		if (item.tsx) copy(item.tsx, join(ui, `${name}.tsx`), overwrite);
	}
}

const children = new Set();

function run(cmd, cmdArgs) {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, cmdArgs, { stdio: "inherit" });
		children.add(child);
		child.on("error", (e) => reject(e.code === "ENOENT" ? new Error(`${cmd} is not installed or not on PATH`) : e));
		child.on("exit", (code) => {
			children.delete(child);
			code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`));
		});
	});
}

// When one dev process dies (or we are stopped), stop the rest so nothing is left running alone.
function stopChildren() {
	for (const child of children) child.kill();
}
process.on("SIGINT", () => (stopChildren(), process.exit(130)));
process.on("SIGTERM", () => (stopChildren(), process.exit(143)));

function readFlag(list, flag) {
	const idx = list.indexOf(flag);
	return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : undefined;
}

try {
	switch (command) {
		case "create": {
			const target = args.find((a) => !a.startsWith("--"));
			if (!target) fail("usage: hula create <dir> [--module]");
			const isModule = args.includes("--module");
			const created = createProject(target, { isModule, registryDir: registry });
			console.log(`created ${isModule ? "module" : "app"} project "${created.name}" in ${created.dir}`);
			if (isModule) {
				console.log(`next: cd ${target} && pnpm install && pnpm export`);
			} else {
				console.log(`next: cd ${target} && pnpm install && pnpm dev`);
			}
			break;
		}
		case "add":
			// "hula add --all" adds every item in the registry.
			add(
				args.includes("--all") ? [...registryItems().keys()] : args.filter((a) => !a.startsWith("--")),
				args.includes("--overwrite"),
			);
			break;
		case "dev":
			// roblox-ts recompiles on save, rojo serve pushes the output into Studio.
			await run("rojo", ["--version"]); // fail before starting the watcher, so it is not left running alone
			await Promise.all([run("rbxtsc", ["-w"]), run("rojo", ["serve"])]);
			break;
		case "build":
			await run("rbxtsc", []);
			await run("rojo", ["build", "-o", "game.rbxl"]);
			break;
		case "export": {
			const config = existsSync("hula.json") ? readConfig() : {};
			const isRuntime = args.includes("--runtime");
			const isApp = args.includes("--app");
			if (!args.includes("--no-build") && !isRuntime) await run("rbxtsc", []);
			const result = isRuntime
				? exportRuntimeBundle({ out: readFlag(args, "--out") })
				: isApp
					? exportUserAppBundle({ hulaConfig: config, entry: readFlag(args, "--entry"), out: readFlag(args, "--out") })
					: exportBundle({
							hulaConfig: config,
							entry: readFlag(args, "--entry"),
							out: readFlag(args, "--out"),
						});
			const kb = (result.bytes / 1024).toFixed(1);
			console.log(
				`exported ${result.outputPath} (${kb} KB, ${result.moduleCount} modules, ${result.cssCount} CSS sheets, entry: ${result.entryPath})`,
			);
			if (isRuntime) {
				console.log(`runtime usage: local Runtime = loadstring(game:HttpGet("<url-to-${result.outputPath}>"))()`);
			} else if (isApp) {
				console.log(`app usage: local App = loadstring(game:HttpGet("<url-to-${result.outputPath}>"))()(Runtime)`);
			} else {
				console.log(`loadstring usage: local Lib = loadstring(game:HttpGet("<url-to-${result.outputPath}>"))()`);
			}
			break;
		}
		default:
			fail("usage: hula create <dir> [--module] | hula add <component...> [--overwrite] | hula dev | hula build | hula export [--entry <path>] [--out <file>]");
	}
} catch (e) {
	stopChildren();
	fail(e.message);
}
