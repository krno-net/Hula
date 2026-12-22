#!/usr/bin/env node
// hula init [dir] [--module] [--local] [--tag vX.Y.Z] | hula add <theme|component...> | hula update [--check] [--to vX.Y.Z] | hula dev | hula stop [--stale] | hula restart | hula status | hula doctor | hula reload [full|client|part <name>] | hula build | hula export | hula --version
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportBundle, exportRuntimeBundle, exportUserAppBundle } from "./bundle.mjs";
import { doctor, printStatus, startDev } from "./dev.mjs";
import { ownDev, stopDev } from "./dev-session.mjs";
import { checkPlugin } from "./studio/plugin-file.mjs";
import { updateCursor } from "./studio/presence.mjs";
import { runAgent } from "./studio/agent.mjs";
import { requestReload } from "./studio/reload.mjs";
import { createProject, installGuide, projectGuide } from "./scaffold.mjs";
import { checkForUpdateNotice, updateProject } from "./updater.mjs";

const cliDir = dirname(fileURLToPath(import.meta.url));
const registry = join(cliDir, "registry");
const cliVersion = JSON.parse(readFileSync(join(cliDir, "package.json"), "utf8")).version;
const [command, ...args] = process.argv.slice(2);

function fail(message) {
	console.error(`hula: ${message}`);
	process.exit(1);
}

function readConfig() {
	if (!existsSync("hula.json")) fail("no hula.json here. Run this from a Hula project folder.");
	return JSON.parse(readFileSync("hula.json", "utf8"));
}

function setupGuide(args) {
	if (args.length > 2 || (args.length === 2 && args[1] !== "--print")) fail("usage: hula agent setup [--print]");
	const config = readConfig();
	if (!config || typeof config !== "object" || Array.isArray(config) || !existsSync("package.json")) {
		fail("Run setup from a Hula project with a valid hula.json and package.json.");
	}
	// Older app projects can omit mode. Never assume a library has a client.
	const mode = config.mode === undefined && existsSync("src/client") ? "app" : config.mode;
	const guide = projectGuide(mode);
	if (args[1] === "--print") process.stdout.write(guide);
	else console.log(installGuide(process.cwd(), guide));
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
let shutdownCode;

function run(cmd, cmdArgs, cwd = process.cwd(), { diagnostics, env, watch } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, cmdArgs, { cwd, env, stdio: diagnostics ? ["inherit", "pipe", "pipe"] : "inherit" });
		if (diagnostics) {
			diagnostics.attach(child.stdout, process.stdout);
			diagnostics.attach(child.stderr, process.stderr);
		}
		children.add(child);
		child.on("error", (e) => reject(e.code === "ENOENT" ? new Error(`${cmd} is not installed or not on PATH`) : e));
		child.on("close", (code) => {
			children.delete(child);
			if (shutdownCode !== undefined) {
				if (!children.size) process.exit(shutdownCode);
				return;
			}
			if (watch && code === 0) reject(new Error(`${cmd} stopped unexpectedly.`));
			else if (code === 0) resolve();
			else reject(new Error(`${cmd} exited with code ${code}`));
		});
	});
}

// When one dev process dies (or we are stopped), stop the rest so nothing is left running alone.
function shutdown(code) {
	if (shutdownCode !== undefined) return;
	shutdownCode = code;
	if (!children.size) process.exit(code);
	for (const child of children) child.kill();
	setTimeout(() => {
		for (const child of children) child.kill("SIGKILL");
	}, 2000).unref();
}
process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));
process.on("SIGHUP", () => shutdown(129));

function readFlag(list, flag) {
	const idx = list.indexOf(flag);
	return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : undefined;
}

function positionalArgs(list, valueFlags) {
	const result = [];
	for (let i = 0; i < list.length; i += 1) {
		const arg = list[i];
		if (valueFlags.has(arg)) {
			i += 1;
			continue;
		}
		if (!arg.startsWith("--")) result.push(arg);
	}
	return result;
}

const updateNoticePromise =
	command && !["update", "version", "--version", "-v", "cursor", "agent", "studio-plugin", "reload", "stop", "restart", "status", "doctor"].includes(command)
		? checkForUpdateNotice({ currentVersion: cliVersion })
		: Promise.resolve(null);

async function printUpdateNotice() {
	const notice = await updateNoticePromise;
	if (notice) console.error(notice);
}

try {
	switch (command) {
		case "version":
		case "--version":
		case "-v":
			console.log(`hula v${cliVersion}`);
			break;
		case "init":
		case "create": {
			const [dirArg] = positionalArgs(args, new Set(["--tag"]));
			const target = dirArg ?? (command === "init" ? "." : undefined);
			if (!target) fail("usage: hula init [dir] [--module] [--local] [--tag vX.Y.Z]");
			const isModule = args.includes("--module");
			const local = args.includes("--local");
			const tag = readFlag(args, "--tag") ?? cliVersion;
			const created = createProject(target, {
				isModule,
				registryDir: registry,
				hulaVersion: tag,
				local,
				cliDir,
			});
			console.log(`created ${isModule ? "module" : "app"} project "${created.name}" in ${created.dir}`);
			console.log(created.guideMessage);
			const cdStep = target === "." ? "" : `cd ${target} && `;
			if (isModule) {
				console.log(`next: ${cdStep}pnpm install && pnpm export`);
			} else {
				console.log(`next: ${cdStep}pnpm install && pnpm dev`);
			}
			await printUpdateNotice();
			break;
		}
		case "update": {
			const result = await updateProject({
				cwd: process.cwd(),
				currentVersion: cliVersion,
				targetTag: readFlag(args, "--to"),
				checkOnly: args.includes("--check"),
				noInstall: args.includes("--no-install"),
				runInstall: (pm, pmArgs, cwd) => run(pm, pmArgs, cwd),
			});
			if (result.mode === "global") {
				if (result.isNewer) {
					console.log(`update available: v${result.currentVersion} -> ${result.targetTag}`);
					console.log(`global CLI update: pnpm add -g ${result.cliUrl}`);
				} else {
					console.log(`hula v${result.currentVersion} is up to date (latest: ${result.targetTag}).`);
				}
				break;
			}
			if (!result.changed) {
				console.log(`package.json already pins ${result.targetTag}. If installation was interrupted, run "${result.packageManager} install".`);
				break;
			}
			if (result.checkOnly) {
				console.log(`update available: v${result.installedVersion} -> ${result.targetTag}. Run "hula update" to apply.`);
				break;
			}
			console.log(`updated @hula/core and hula: v${result.installedVersion} -> ${result.targetTag}`);
			if (!result.installed) {
				console.log(`next: run "${result.packageManager} install" to finish upgrading.`);
			}
			console.log("Your src/ files and hula.json were kept unchanged.");
			break;
		}
		case "add":
			// "hula add --all" adds every item in the registry.
			add(
				args.includes("--all") ? [...registryItems().keys()] : args.filter((a) => !a.startsWith("--")),
				args.includes("--overwrite"),
			);
			await printUpdateNotice();
			break;
		case "status":
		case "doctor":
		case "stop":
		case "restart":
		case "dev": {
			if (command !== "dev" && !existsSync("hula.json") && !existsSync("default.project.json")) {
				fail(`Run hula ${command} from the project root.`);
			}
			if (command === "stop") {
				if (args.length > 1 || (args.length && args[0] !== "--stale")) fail("usage: hula stop [--stale]");
				console.log(await stopDev(process.cwd(), args[0] === "--stale"));
				break;
			}
			if (command !== "dev" && args.length) fail(`usage: hula ${command}`);
			if (command === "status") {
				printStatus(process.cwd());
				break;
			}
			const config = existsSync("hula.json") ? readConfig() : {};
			if (command === "doctor") {
				await doctor(process.cwd(), config);
				break;
			}
			if (command === "restart") {
				if (process.env.HULA_RESTART_PROJECT === process.cwd()) fail("The dev script must not call hula restart.");
				const pkg = existsSync("package.json") && JSON.parse(readFileSync("package.json", "utf8"));
				const script = pkg?.scripts?.dev?.trim();
				console.log(await stopDev(process.cwd(), false));
				if (script && script !== "hula dev") {
					await run("bun", ["run", "dev"], process.cwd(), {
						env: { ...process.env, HULA_RESTART_PROJECT: process.cwd() },
					});
					break;
				}
			}
			const release = ownDev(process.cwd(), () => shutdown(0), config?.dev?.recoverStaleSessions !== false);
			process.once("exit", release);
			await printUpdateNotice();
			if (existsSync("hula.json") && !existsSync("AGENTS.md")) {
				console.log("For project instructions, run hula agent setup or preview them with hula agent setup --print.");
			}
			await startDev(run, process.cwd(), config, release.setPort);
			shutdown(0);
			break;
		}
		case "studio-plugin": {
			if (args.length === 2 && ["--check", "--update"].includes(args[0])) {
				console.log(await checkPlugin(args[1], args[0] === "--update"));
				break;
			}
			const dest = "HulaPreview.rbxm";
			if (args.length || existsSync(dest)) fail("Run hula studio-plugin in a folder without HulaPreview.rbxm.");
			await run("rojo", ["build", join(cliDir, "studio/plugin.project.json"), "-o", dest]);
			console.log(`Built ${dest}. Copy it to Studio's local Plugins Folder and restart Studio.`);
			break;
		}
		case "agent":
			if (args[0] === "setup") {
				setupGuide(args);
			} else if (args.length === 1 && args[0] === "watch") {
				const { watchLayouts } = await import("./studio/watch.mjs");
				await watchLayouts(process.cwd());
			} else if (args.length === 1 && args[0] === "mcp") {
				const { serve } = await import("./studio/agent-mcp.mjs");
				await serve(process.cwd(), cliVersion);
			} else console.log(JSON.stringify(await runAgent(process.cwd(), args), null, 2));
			break;
		case "reload":
			requestReload(process.cwd(), args);
			console.log(`Requested ${args.join(" ") || "full"} UI reload through Rojo.`);
			break;
		case "cursor":
			updateCursor(process.cwd(), args);
			break;
		case "build":
			await run("rbxtsc", []);
			await run("rojo", ["build", "-o", "game.rbxl"]);
			await printUpdateNotice();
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
			await printUpdateNotice();
			break;
		}
		default:
			fail(
				"usage: hula init [dir] [--module] [--local] | hula add <component...> [--overwrite] | hula update [--check] [--to vX.Y.Z] | hula dev | hula stop [--stale] | hula restart | hula status | hula doctor | hula reload [full|client|part <name>] | hula studio-plugin [--check|--update path] | hula agent setup [--print] | hula agent <command> | hula cursor <agent> <target|--clear> [state] | hula build | hula export | hula --version",
			);
	}
} catch (e) {
	console.error(`hula: ${e.message}`);
	shutdown(1);
}
