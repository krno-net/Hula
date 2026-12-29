// Serve fresh ModuleScripts through Rojo. Only the disposable dev tree gets a different TS bootstrap.
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, watch, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { liveFiles } from "./live.mjs";
import { sourceIndex } from "./source-index.mjs";
import { openSignal, signals, updateSignal } from "../../dev/session-files.mjs";

const runtime = 'local TS = require(game:GetService("ReplicatedStorage"):WaitForChild("rbxts_include"):WaitForChild("RuntimeLib"))';
export function requestReload(cwd, args) {
	const [scope = "full", part] = args;
	const named = scope === "part" && args.length === 2 && /^[\w-]{1,64}$/.test(part);
	if (!named && (args.length > 1 || !["full", "client"].includes(scope))) throw new Error("Usage: hula reload [full|client|part <name>]");
	updateSignal(cwd, signals.reload, () => (named ? "part:" + part : scope) + ":" + randomUUID());
}

// roblox-ts registers each module with the importing RuntimeLib before require.
// Match the generated header only. User code and references to game services stay intact.
export function isolatedModule(source) {
	const start = source.match(/^(?:--[^\n]*\n)*/)[0].length;
	if (!source.startsWith("local TS = require(", start)) return source;
	if (!source.startsWith(runtime, start)) throw new Error("Unsupported roblox-ts RuntimeLib path in preview.");
	return source.slice(0, start) + "local TS = _G[script]" + source.slice(start + runtime.length);
}

function scan(root, files, prefix = "", depth = 0) {
	if (depth > 48 || files.size > 20000) throw new Error("Preview output tree is too large.");
	for (const item of readdirSync(join(root, prefix), { withFileTypes: true })) {
		const name = join(prefix, item.name);
		if (item.isDirectory()) scan(root, files, name, depth + 1);
		else if (item.isFile()) {
			const stat = lstatSync(join(root, name));
			if (stat.size > 16 * 1024 * 1024 || files.size >= 20000) throw new Error("Preview output tree is too large.");
			files.set(name, stat.mtimeMs + ":" + stat.size + ":" + stat.ino);
		}
	}
}

function previewModule(name) {
	if (/\.luau?$/.test(name)) return !/\.(client|server)\.luau?$/.test(name);
	// Rojo maps ordinary JSON data to ModuleScripts. Keep project and instance metadata out.
	return name.endsWith(".json") && !/\.(meta|model|project)\.json$/.test(name);
}

// Keep a converted copy of a compiler output folder. Returns whether anything changed.
export function mirror(from, to, convert) {
	mkdirSync(to, { recursive: true });
	let previous = new Map();
	return () => {
		const files = new Map();
		if (existsSync(from)) scan(from, files);
		let changed = false;
		for (const name of previous.keys()) {
			if (files.has(name) || !convert.accepts(name)) continue;
			rmSync(join(to, name), { force: true });
			// An empty folder would stay beside a module that took its name.
			for (let dir = dirname(join(to, name)); dir !== to && !readdirSync(dir).length; dir = dirname(dir)) rmdirSync(dir);
			changed = true;
		}
		for (const [name, stamp] of files) {
			if (previous.get(name) === stamp || !convert.accepts(name)) continue;
			const dest = join(to, name);
			mkdirSync(dirname(dest), { recursive: true });
			writeFileSync(dest, convert.read(name, readFileSync(join(from, name))));
			changed = true;
		}
		previous = files;
		return changed;
	};
}

const isolated = {
	accepts: previewModule,
	read: (name, bytes) => name.endsWith(".json") ? bytes : isolatedModule(bytes.toString()),
};

export function openReload(cwd, temp, options, roots = []) {
	const sources = join(temp, "sources.txt");
	const updateSources = () => writeFileSync(sources, JSON.stringify(options.inspector === false ? {} : sourceIndex(cwd)));
	updateSources();
	const client = join(temp, "Client"), shared = join(temp, "Shared");
	const syncClient = mirror(join(cwd, "out/client"), client, isolated);
	const syncShared = mirror(join(cwd, "out/shared"), shared, isolated);
	const syncGame = roots.map((root) => mirror(join(cwd, root.out), root.dir, liveFiles));
	const request = openSignal(cwd, signals.reload, "full:" + randomUUID());
	let timer, watcher, pending, lastError, closed = false;
	function stop() {
		if (closed) return;
		closed = true;
		clearInterval(timer);
		clearTimeout(pending);
		watcher?.close();
		request.stop();
	}
	// A mirror can finish before the next one fails. Retain the strongest
	// pending request until the revision file is successfully published.
	let scope, first = true;
	const update = () => {
		for (const sync of syncGame) sync();
		if (syncShared()) scope = "full";
		if (syncClient() && !scope) scope = "client";
		if (!scope) return;
		if (!first) updateSources();
		first = false;
		requestReload(cwd, [scope]);
		scope = undefined;
	};
	try {
		update();
		const refresh = () => {
			if (closed) return;
			try {
				update();
				lastError = undefined;
			} catch (error) {
				if (lastError !== error.message) console.error("Hula reload:", error.message);
				lastError = error.message;
			}
		};
		// Collapse bursts from rbxtsc. Keep a slower scan for missed events and
		// platforms where recursive watching isn't available.
		const fallback = () => {
			if (closed) return;
			watcher?.close();
			clearInterval(timer);
			timer = setInterval(refresh, 800);
			timer.unref();
		};
		timer = setInterval(refresh, 5000);
		timer.unref();
		try {
			watcher = watch(join(cwd, "out"), { recursive: true, persistent: false }, () => {
				if (closed) return;
				clearTimeout(pending);
				pending = setTimeout(refresh, 180);
			});
			watcher.on("error", fallback);
		} catch {
			fallback();
		}
		return {
			stop, sources,
			live: {
				$className: "Folder",
				$attributes: { Entry: options.entry, Styles: options.styles, PreserveState: options.preserveState },
				Client: { $path: client }, Shared: { $path: shared }, Revision: { $path: request.path },
			},
		};
	} catch (error) {
		stop();
		throw error;
	}
}
