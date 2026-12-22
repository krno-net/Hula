// Rojo resolves its project paths immediately, before the watcher can emit a fresh build.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer, isIP } from "node:net";
import { join } from "node:path";
import { promisify } from "node:util";
import { checkPlugin } from "../studio/bridge/plugin-file.mjs";
import { openDiagnostics } from "./diagnostics.mjs";
import { devStatus } from "./session.mjs";
import { openPreview, previewOptions } from "../studio/bridge/preview.mjs";

const runVersion = promisify(execFile);
const portAttempts = 20;

export async function startDev(run, cwd = process.cwd(), config = {}, setPort) {
	const { options, address, preferred, autoPort } = devOptions(cwd, config);
	await run("rojo", ["--version"]);
	if (options && process.env.HULA_STUDIO_PLUGIN) {
		try {
			console.log(await checkPlugin(process.env.HULA_STUDIO_PLUGIN));
		} catch (error) {
			console.warn("hula: " + error.message);
		}
	}
	const outputs = ["include", "out/shared", "out/client"];
	if (options || outputs.some((path) => !existsSync(join(cwd, path)))) {
		await run("rbxtsc", []);
	}
	const port = autoPort ? await availablePort(address, preferred, true) : preferred;
	const diagnostics = options && config.dev?.errorOverlay !== false ? openDiagnostics(cwd) : undefined;
	let preview;
	const close = () => {
		try {
			preview?.close();
		} finally {
			diagnostics?.close();
		}
	};
	try {
		if (options) {
			preview = openPreview(cwd, options, !!diagnostics);
			process.prependOnceListener("exit", close);
			console.log("Studio preview enabled. Connect Rojo, then click Plugins > Hula > Preview in a trusted place.");
			console.log("Run hula reload client to remount the UI or hula reload full to refresh shared modules and packages.");
			if (options.play) console.log("Studio Play reload uses App instead of main.client startup. Use a disposable test place.");
		}
		const args = preview ? ["serve", preview.path] : ["serve"];
		if (autoPort) args.push("--port", String(port));
		setPort?.(port);
		console.log(`Rojo port: ${port}${port !== preferred ? ` (${preferred} is busy)` : ""}`);
		await Promise.all([
			run("rbxtsc", ["-w"], cwd, { diagnostics, watch: true }),
			run("rojo", args, cwd, { watch: true }),
		]);
	} finally {
		process.off("exit", close);
		close();
	}
}

export function printStatus(cwd) {
	const status = devStatus(cwd);
	console.log(`Hula dev: ${status.state}${status.pid ? ` (PID ${status.pid})` : ""}`);
	if (status.port) console.log(`Rojo port: ${status.port}`);
	if (status.compiler) console.log(`Compiler: ${status.compiler}`);
	if (status.preview !== undefined) console.log(`Studio preview: ${status.preview ? "on" : "off"}`);
	if (status.state === "stale") console.log("Run hula stop to clear the stale session.");
	if (status.state === "unowned preview files") console.log("Stop older dev and agent commands before using hula stop --stale.");
	return status;
}

export async function doctor(cwd, config) {
	const status = printStatus(cwd);
	const issues = [];
	if (["stale", "unowned preview files", "stopping"].includes(status.state)) issues.push("Resolve the dev session first.");
	for (const file of ["package.json", "tsconfig.json", "default.project.json"]) {
		if (!existsSync(join(cwd, file))) issues.push(`Missing ${file}.`);
	}
	const { options, address, preferred, autoPort } = devOptions(cwd, config);
	console.log(`Studio preview configured: ${options ? "on" : "off"}. Auto port: ${autoPort ? "on" : "off"}.`);
	if (status.state === "stopped") {
		try {
			const port = await availablePort(address, preferred, autoPort);
			console.log(`Available Rojo port: ${port}`);
		} catch (error) {
			issues.push(error.message);
		}
	}
	console.log(`Node ${process.version}`);
	if (Number(process.versions.node.split(".")[0]) < 20) issues.push("Use Node.js 20 or newer.");
	for (const tool of ["bun", "rojo", "rbxtsc"]) {
		try {
			const { stdout } = await runVersion(tool, ["--version"], { cwd, timeout: 3000, maxBuffer: 4096, killSignal: "SIGKILL" });
			console.log(`${tool}: ${stdout.trim().split("\n")[0]}`);
		} catch {
			issues.push(`Cannot run ${tool} --version. Check installation and PATH.`);
		}
	}
	if (process.env.HULA_STUDIO_PLUGIN) {
		try {
			console.log(await checkPlugin(process.env.HULA_STUDIO_PLUGIN));
		} catch (error) {
			issues.push(error.message);
		}
	}
	if (issues.length) throw new Error(issues.join("\n"));
	console.log("Hula doctor passed.");
}

function devOptions(cwd, config) {
	if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Expected an object in hula.json.");
	const { dev = {} } = config;
	if (!dev || typeof dev !== "object" || Array.isArray(dev) || Object.keys(dev).some(key => !["autoPort", "errorOverlay", "recoverStaleSessions"].includes(key)) ||
		Object.values(dev).some(value => typeof value !== "boolean")) {
		throw new Error("Use only booleans for dev.autoPort, dev.errorOverlay and dev.recoverStaleSessions in hula.json.");
	}
	const project = join(cwd, "default.project.json");
	const settings = existsSync(project) ? JSON.parse(readFileSync(project, "utf8")) : {};
	if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Expected an object in default.project.json.");
	const { serveAddress: address = "127.0.0.1", servePort: preferred = 34872 } = settings;
	if (!isIP(address) || !Number.isInteger(preferred) || preferred < 1 || preferred > 65535) {
		throw new Error("Check serveAddress and servePort in default.project.json.");
	}
	return { options: previewOptions(config), address, preferred, autoPort: dev.autoPort ?? false };
}

async function availablePort(address, preferred, autoPort) {
	const last = Math.min(65535, preferred + (autoPort ? portAttempts - 1 : 0));
	for (let port = preferred; port <= last; port++) {
		const free = await new Promise((resolve, reject) => {
			const probe = createServer(socket => socket.destroy());
			probe.once("error", error => error.code === "EADDRINUSE" ? resolve(false) : reject(error));
			probe.listen(port, address, () => probe.close(() => resolve(true)));
		});
		if (free) return port;
	}
	throw new Error(autoPort ? `No free Rojo port from ${preferred} to ${last}.` :
		`Rojo port ${preferred} is busy. Free it or set dev.autoPort to true in hula.json.`);
}
