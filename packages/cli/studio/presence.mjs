// The only thing Rojo receives is a bounded JSON StringValue. No credentials or scripts.
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const states = ["looking", "editing", "loading", "done", "idle"];
const maxBytes = 32768;
const maxAgents = 16;

export function openPresence(cwd, temp, source) {
	if (source === true) {
		const path = localPath(cwd);
		mkdirSync(join(cwd, "node_modules", ".cache", "hula"), { recursive: true });
		try {
			writeFileSync(path, "[]", { flag: "wx" });
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			throw new Error("Local cursors already active. Stop the other hula dev or, after a crash, remove node_modules/.cache/hula/agents.txt.");
		}
		let closed = false;
		return { path, stop() {
			if (!closed) rmSync(path, { force: true });
			closed = true;
		} };
	}
	const path = join(temp, "agents.txt");
	writeFileSync(path, "[]");
	const controller = new AbortController();
	let timer;
	let previous = "[]";
	let refresh = 0;
	let offline = false;
	async function poll() {
		let agents = [];
		try {
			agents = await cloudSnapshot(source, controller.signal);
			offline = false;
		} catch {
			if (!controller.signal.aborted && !offline) console.warn("hula: local cloud presence unavailable, clearing cursors.");
			offline = true;
		}
		if (controller.signal.aborted) return;
		const now = Date.now();
		const data = JSON.stringify(agents);
		if (data !== previous || (agents.length && now >= refresh)) {
			const snapshot = agents.map((agent) => ({ ...agent, expiresAt: now + 5000 }));
			try {
				writeFileSync(path, JSON.stringify(snapshot));
				previous = data;
				refresh = now + 2500;
			} catch {
				console.warn("hula: cannot write preview presence, stopping relay.");
				return;
			}
		}
		timer = setTimeout(poll, offline ? 2000 : 300);
	}
	void poll();
	return { path, stop() { clearTimeout(timer); controller.abort(); } };
}

export function updateCursor(cwd, args, now = Date.now()) {
	const [agentId, target, state = "looking"] = args;
	if (!/^[a-zA-Z0-9_-]{1,48}$/.test(agentId ?? "") || !target || target.length > 128 ||
		/[\x00-\x1f]/.test(target) || !states.includes(state) || args.length > 3) {
		throw new Error("Usage: hula cursor <agent> <element-id|--clear> [looking|editing|loading|done|idle]");
	}
	const path = localPath(cwd);
	const info = lstatSync(path, { throwIfNoEntry: false });
	if (!info?.isFile() || info.size > maxBytes) throw new Error("Start hula dev with studioPreview.presence set to true first.");
	const lock = path + ".lock";
	try {
		mkdirSync(lock);
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		throw new Error("Cursor update busy. Retry, or after a crash remove the empty node_modules/.cache/hula/agents.txt.lock folder.");
	}
	const staging = path + "." + randomUUID();
	try {
		const list = JSON.parse(readFileSync(path, "utf8"));
		const agents = list.filter((a) => a.agentId !== agentId && a.expiresAt > now);
		if (target !== "--clear") {
			if (agents.length >= maxAgents) throw new Error("Too many active preview cursors.");
			agents.push({ agentId, name: agentId, target, state, expiresAt: now + 20000 });
		}
		writeFileSync(staging, JSON.stringify(agents), { flag: "wx" });
		renameSync(staging, path);
	} finally {
		rmSync(staging, { force: true });
		rmdirSync(lock);
	}
}

function localPath(cwd) {
	return join(cwd, "node_modules", ".cache", "hula", "agents.txt");
}

async function cloudSnapshot(id, signal) {
	const response = await fetch(`http://127.0.0.1:4180/p/${id}/presence`, {
		signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]),
		redirect: "error",
	});
	if (!response.ok || !response.body) {
		await response.body?.cancel();
		throw new Error("Presence unavailable");
	}
	const chunks = [];
	let size = 0;
	for await (const chunk of response.body) {
		size += chunk.length;
		if (size > maxBytes) throw new Error("Oversized presence snapshot");
		chunks.push(chunk);
	}
	const { agents } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
	if (!Array.isArray(agents)) throw new Error("Invalid presence");
	return agents.slice(0, maxAgents)
		.filter((agent) => typeof agent?.agentId === "string")
		.map(({ agentId, name, color, state, status, target, x, y, cursor }) =>
			({ agentId, name, color, state, status, target, x, y, cursor }));
}
