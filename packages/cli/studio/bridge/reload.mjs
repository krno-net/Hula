// Serve fresh ModuleScripts through Rojo. Only the disposable dev tree gets a different TS bootstrap.
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, watch, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sourceIndex } from "./source-index.mjs";
import { previewConflict } from "../../dev/session.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "../plugin");
const runtime = 'local TS = require(game:GetService("ReplicatedStorage"):WaitForChild("rbxts_include"):WaitForChild("RuntimeLib"))';
const signal = (cwd) => join(cwd, "node_modules/.cache/hula/reload.txt");
const playMain = `if game:GetService("RunService"):IsStudio() then
	local live = game:GetService("ReplicatedStorage"):WaitForChild("HulaLive", 15)
	assert(live, "Connect the Hula dev project before starting Play")
	require(assert(live:WaitForChild("Play", 10))).start(script, live)
	return
end
`;

export function requestReload(cwd, args) {
	const [scope = "full", part] = args;
	const named = scope === "part" && args.length === 2 && /^[\w-]{1,64}$/.test(part);
	if (!named && (args.length > 1 || !["full", "client"].includes(scope))) throw new Error("Usage: hula reload [full|client|part <name>]");
	const file = signal(cwd);
	if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error("Start hula dev with studioPreview enabled first.");
	const id = randomUUID();
	const staging = file + "." + id;
	writeFileSync(staging, (named ? "part:" + part : scope) + ":" + id, { flag: "wx" });
	try {
		renameSync(staging, file);
	} finally {
		rmSync(staging, { force: true });
	}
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

function mirror(from, to, game) {
	mkdirSync(to, { recursive: true });
	if (game) mkdirSync(game);
	let previous = new Map();
	return () => {
		const files = new Map();
		if (existsSync(from)) scan(from, files);
		let changed = false;
		for (const name of previous.keys()) {
			if (files.has(name)) continue;
			rmSync(join(to, name), { force: true });
			if (game) rmSync(join(game, name), { force: true });
			if (previewModule(name)) changed = true;
		}
		for (const [name, stamp] of files) {
			if (previous.get(name) === stamp) continue;
			const source = join(from, name);
			if (game) {
				const dest = join(game, name);
				mkdirSync(dirname(dest), { recursive: true });
				const bytes = readFileSync(source);
				writeFileSync(dest, /^main\.client\.luau?$/.test(name) ? playMain + bytes.toString() : bytes);
			}
			if (!previewModule(name)) continue;
			const dest = join(to, name);
			mkdirSync(dirname(dest), { recursive: true });
			const content = readFileSync(source, "utf8");
			writeFileSync(dest, name.endsWith(".json") ? content : isolatedModule(content));
			changed = true;
		}
		previous = files;
		return changed;
	};
}

export function openReload(cwd, temp, options) {
	const sources = join(temp, "sources.txt");
	const updateSources = () => writeFileSync(sources, JSON.stringify(options.inspector === false ? {} : sourceIndex(cwd)));
	updateSources();
	const client = join(temp, "Client"), shared = join(temp, "Shared");
	const game = options.play ? join(temp, "game") : undefined;
	const syncClient = mirror(join(cwd, "out/client"), client, game);
	const syncShared = mirror(join(cwd, "out/shared"), shared);
	const request = signal(cwd);
	mkdirSync(dirname(request), { recursive: true });
	try {
		writeFileSync(request, "full:" + randomUUID(), { flag: "wx" });
	} catch (error) {
		if (error.code === "EEXIST") throw previewConflict("Preview");
		throw error;
	}
	let timer, watcher, pending, lastError, closed = false;
	function stop() {
		if (closed) return;
		closed = true;
		clearInterval(timer);
		clearTimeout(pending);
		watcher?.close();
		rmSync(request, { force: true });
	}
	// A mirror can finish before the next one fails. Retain the strongest
	// pending request until the revision file is successfully published.
	let scope, first = true;
	const update = () => {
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
			stop, game, sources,
			live: {
				$className: "Folder",
				$attributes: { Entry: options.entry, Styles: options.styles, PreserveState: options.preserveState },
				Client: { $path: client }, Shared: { $path: shared }, Revision: { $path: request },
			},
		};
	} catch (error) {
		stop();
		throw error;
	}
}

// A Play client cannot access ServerStorage. Keep agent and cursor channels server-only.
export function playTree(tree, cwd, reload) {
	const client = tree.StarterPlayer.StarterPlayerScripts.TS;
	if (tree.ReplicatedStorage.HulaLive || Object.keys(client).length !== 1 || client.$path !== "out/client" ||
		!["main.client.luau", "main.client.lua"].some((name) => existsSync(join(reload.game, name)))) {
		throw new Error("Play reload requires the starter out/client mapping, main.client.tsx and a free ReplicatedStorage.HulaLive.");
	}
	function paths(node) {
		if (!node || typeof node !== "object") return;
		if (typeof node.$path === "string") node.$path = resolve(cwd, node.$path);
		for (const [name, child] of Object.entries(node)) if (!name.startsWith("$")) paths(child);
	}
	paths(tree);
	client.$path = reload.game;
	tree.ReplicatedStorage.HulaLive = {
		...reload.live, Play: { $path: join(plugin, "Play.luau") }, Reload: { $path: join(plugin, "Reload.luau") },
	};
	return tree;
}
