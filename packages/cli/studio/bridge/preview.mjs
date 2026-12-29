// Serve an isolated Rojo project. The shipping project file is never edited.
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { signalPath, signals } from "../../dev/session-files.mjs";
import { openPresence } from "./presence.mjs";
import { openAgent } from "./agent-bridge.mjs";
import { devices } from "../protocol.mjs";
import { linkedRules, liveRoots, liveTree } from "./live.mjs";
import { openReload } from "./reload.mjs";

export function previewOptions(config) {
	const value = config.studioPreview;
	if (value === undefined || value === false) return;
	if (config.mode === "module") throw new Error("studioPreview needs an app with a client component.");
	const options = value === true ? {} : value;
	if (!options || typeof options !== "object" || Array.isArray(options) ||
		Object.keys(options).some((k) => !["entry", "presence", "agent", "play", "enabled", "device", "preserveState", "inspector", "profile"].includes(k))) {
		throw new Error("studioPreview must be a boolean or a supported preview settings object.");
	}
	for (const flag of ["enabled", "inspector", "preserveState", "profile"]) {
		if (options[flag] !== undefined && typeof options[flag] !== "boolean") throw new Error(`studioPreview.${flag} must be a boolean.`);
	}
	if (options.device !== undefined && !devices.includes(options.device)) {
		throw new Error("studioPreview.device must be fit, mobile, tablet or desktop.");
	}
	if (options.enabled === false) return;
	const { entry = "App", presence = true, agent = false } = options;
	if (![undefined, true, false, "server"].includes(options.play)) throw new Error('studioPreview.play must be a boolean or "server".');
	if (typeof agent !== "boolean") throw new Error("studioPreview.agent must be a boolean.");
	const styles = config.styles ?? "shared/styles";
	const validPath = (path) => typeof path === "string" && path.length <= 160 && /^[\w-]+(?:\/[\w-]+)*$/.test(path);
	if (!validPath(entry) || !validPath(styles) || !styles.startsWith("shared/")) {
		throw new Error("Use a module path under src/client (e.g. App) and a styles path under shared/.");
	}
	if (typeof presence !== "boolean" && (typeof presence !== "string" || !/^[\w-]{1,64}$/.test(presence))) {
		throw new Error("studioPreview.presence must be a boolean or a local Hula Cloud project ID.");
	}
	return { ...options, entry, styles: styles.slice("shared/".length), presence, agent, play: options.play ?? false };
}

export function openPreview(cwd, options, diagnosticsEnabled = true) {
	const { entry, styles, presence } = options;
	if (![".luau", ".lua", "/init.luau", "/init.lua"].some((suffix) => existsSync(join(cwd, "out/client", entry + suffix)))) {
		throw new Error(`Missing preview module. Export function App() from src/client/${entry}.tsx and keep PlayerGui in main.client.tsx.`);
	}
	const projectPath = resolve(cwd, "default.project.json");
	const { tree, syncRules, globIgnorePaths, ...settings } = JSON.parse(readFileSync(projectPath, "utf8"));
	if (!tree?.StarterPlayer?.StarterPlayerScripts?.TS || !tree.ReplicatedStorage?.TS || !tree.ReplicatedStorage.rbxts_include) {
		throw new Error("Studio preview requires the Hula starter Rojo layout.");
	}
	// Keep Rojo's sync rules relative to the original project, including CSS text files.
	// Never add a second copy of a service already mapped by the game.
	if (tree.ServerStorage?.HulaPreview || tree.ServerScriptService?.HulaPreview) {
		throw new Error("HulaPreview is already in use in the Rojo project.");
	}
	const service = ["ServerStorage", "ServerScriptService"].find((name) => !tree[name]);
	if (!service) throw new Error("Studio preview needs either ServerStorage or ServerScriptService free in the Rojo project.");
	const temp = mkdtempSync(join(tmpdir(), "hula-preview-"));
	const link = join(temp, "project");
	let feed, agent, reload;
	const close = () => {
		let failure;
		for (const channel of [reload, agent, feed]) {
			try {
				channel?.stop();
			} catch (error) {
				failure ??= error;
			}
		}
		// Remove the link itself first, so clearing the folder can never reach the project.
		if (lstatSync(link, { throwIfNoEntry: false })) unlinkSync(link);
		rmSync(temp, { recursive: true, force: true });
		if (failure) throw failure;
	};
	try {
		const marker = {
			$className: "Folder",
			$properties: { Archivable: false },
			$attributes: { Entry: entry, Styles: styles },
		};
		if (presence !== false) {
			feed = openPresence(cwd, temp, presence);
			marker.Agents = { $path: feed.path };
		}
		if (options.agent) {
			agent = openAgent(cwd);
			marker.AgentRequest = { $path: agent.path };
		}
		const path = join(temp, "preview.project.json");
		const roots = options.play ? liveRoots(tree, temp, options.play === "server") : [];
		reload = openReload(cwd, temp, options, roots);
		const diagnostics = diagnosticsEnabled && signalPath(cwd, signals.diagnostics);
		if (diagnostics) marker.Diagnostics = { $path: diagnostics };
		marker.Sources = { $path: reload.sources };
		for (const [option, attribute] of Object.entries({ device: "Device", inspector: "Inspector", preserveState: "PreserveState", profile: "Profile" })) {
			if (options[option] !== undefined) marker.$attributes[attribute] = options[option];
		}
		marker.Live = reload.live;
		if (options.play) symlinkSync(cwd, link, "junction");
		const overlay = options.play
			? { ...liveTree(tree, cwd, link, roots, options.inspector === false ? undefined : reload.sources), [service]: { $className: service, HulaPreview: marker } }
			: { $path: projectPath, [service]: { HulaPreview: marker } };
		writeFileSync(path, JSON.stringify({ ...settings, ...(options.play && linkedRules({ syncRules, globIgnorePaths }, basename(link))), tree: overlay }));
		return { path, close };
	} catch (error) {
		close();
		throw error;
	}
}
