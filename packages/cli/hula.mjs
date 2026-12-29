#!/usr/bin/env node
// hula init [dir] [--module] [--local] [--tag vX.Y.Z] | hula add <theme|component...> | hula update [--check] [--to vX.Y.Z] | hula dev | hula stop [--stale] | hula restart | hula status | hula doctor | hula reload [full|client|part <name>] | hula build | hula export | hula --version
import { add } from "./commands/add.mjs";
import { run, shutdown } from "./dev/processes.mjs";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportBundle, exportRuntimeBundle, exportUserAppBundle } from "./distribution/bundle.mjs";
import { checkPlugin } from "./studio/bridge/plugin-file.mjs";
import { updateCursor } from "./studio/bridge/presence.mjs";
import { requestReload } from "./studio/bridge/reload.mjs";
import { createProject, installGuide, projectGuide } from "./scaffold/project.mjs";
import { checkForUpdateNotice, updateProject } from "./distribution/updater.mjs";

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
	command && !["update", "version", "--version", "-v", "cursor", "agent", "lab", "studio-plugin", "reload", "stop", "restart", "status", "doctor"].includes(command)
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
			add(registry, args, readConfig);
			await printUpdateNotice();
			break;
		case "status":
		case "doctor":
		case "stop":
		case "restart":
		case "dev": {
			const { manageDev } = await import("./commands/dev.mjs");
			await manageDev(command, args, readConfig, printUpdateNotice);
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
				const { watchLayouts } = await import("./studio/agent/watch.mjs");
				await watchLayouts(process.cwd());
			} else if (args.length === 1 && args[0] === "mcp") {
				const { serve } = await import("./studio/agent/agent-mcp.mjs");
				await serve(process.cwd(), cliVersion);
			} else {
				const { runAgent } = await import("./studio/agent/agent.mjs");
				console.log(JSON.stringify(await runAgent(process.cwd(), args), null, 2));
			}
			break;
		case "lab": {
			const { lab } = await import("./commands/lab.mjs");
			await lab(process.cwd(), args);
			break;
		}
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
				"usage: hula init [dir] [--module] [--local] | hula add <component...> [--overwrite] | hula update [--check] [--to vX.Y.Z] | hula dev | hula stop [--stale] | hula restart | hula status | hula doctor | hula reload [full|client|part <name>] | hula studio-plugin [--check|--update path] | hula agent setup [--print] | hula agent <command> | hula lab <command> | hula cursor <agent> <target|--clear> [state] | hula build | hula export | hula --version",
			);
	}
} catch (e) {
	console.error(`hula: ${e.message}`);
	shutdown(1);
}
