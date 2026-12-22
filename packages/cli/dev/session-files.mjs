// Project-local preview signals. Only these files and their writer locks are disposable.
import { randomUUID } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const cacheParts = ["node_modules", ".cache", "hula"];
export const signals = {
	presence: { name: "agents.txt", label: "Local cursors", setting: "studioPreview.presence set to true", busy: "Cursor update busy." },
	agent: { name: "agent-request.txt", label: "Agent preview", setting: "studioPreview.agent set to true", busy: "Another agent is using this preview." },
	reload: { name: "reload.txt", label: "Preview", setting: "studioPreview enabled", busy: "Reload busy." },
	diagnostics: { name: "diagnostics.txt", label: "Compiler diagnostics", setting: "studioPreview enabled", busy: "Diagnostics busy." },
};
export const stat = path => lstatSync(path, { throwIfNoEntry: false });

// Read-only evidence lookups also need a path when nothing has been recorded yet.
export function projectCachePath(cwd) {
	return projectCache(cwd) ?? join(cwd, ...cacheParts);
}

export function projectCache(cwd, create = false) {
	let cache = cwd;
	for (const name of cacheParts) {
		cache = join(cache, name);
		let info = stat(cache);
		if (!info) {
			if (!create) return;
			try {
				mkdirSync(cache, { mode: 0o700 });
			} catch (error) {
				if (error.code !== "EEXIST") throw error;
			}
			info = stat(cache);
		}
		if (!info?.isDirectory()) throw new Error("Expected a local directory for the Hula cache.");
	}
	return cache;
}

export function createFile(path, text) {
	const fd = openSync(path, "wx", 0o600);
	try {
		try {
			writeFileSync(fd, text);
		} finally {
			closeSync(fd);
		}
	} catch (error) {
		unlinkSync(path);
		throw error;
	}
}

export function createLock(lock, marker) {
	mkdirSync(lock, { mode: 0o700 });
	try {
		createFile(marker, "");
	} catch (error) {
		rmdirSync(lock);
		throw error;
	}
}

// The callback is synchronous. Agent exchanges hold the same lock across their HTTP round trip.
export function withFileLock(path, busy, change) {
	const writer = lockWriter(inspectWriter(path, busy));
	try {
		return change(writer.publish);
	} finally {
		writer.release();
	}
}

export function previewConflict(label) {
	return new Error(`${label} already active. Close older dev and agent commands before running "bun run hula stop --stale".`);
}

export function signalPath(cwd, signal) {
	const path = join(projectCachePath(cwd), signal.name);
	if (regularFile(path)) return path;
}

export function openSignal(cwd, signal, initial) {
	const cache = projectCache(cwd, true);
	const path = join(cache, signal.name);
	try {
		withFileLock(path, signal.busy, () => createFile(path, initial));
	} catch (error) {
		if (error.code === "EEXIST") throw previewConflict(signal.label);
		throw error;
	}
	let closed = false;
	return { path, stop() {
		if (closed) return;
		closed = true;
		if (signalPath(cwd, signal)) unlinkSync(path);
	} };
}

export function updateSignal(cwd, signal, change) {
	const writer = signalWriter(cwd, signal);
	try {
		writer.publish(change(writer.path));
	} finally {
		writer.release();
	}
}

export function signalWriter(cwd, signal) {
	const path = signalPath(cwd, signal);
	if (!path) throw new Error(`Start hula dev with ${signal.setting} first.`);
	const writer = lockWriter(inspectWriter(path, signal.busy));
	return { path, release: writer.release, publish(text) {
		if (!signalPath(cwd, signal)) throw new Error("Preview closed.");
		writer.publish(text);
	} };
}

export function hasPreviewFiles(cache) {
	return Object.values(signals).some(({ name }) => stat(join(cache, name)) || stat(join(cache, name + ".lock")));
}

export function cleanPreview({ cache, recovered }, stale = false) {
	if (!hasPreviewFiles(cache)) return false;
	if (!stale && !recovered) throw new Error("Found preview files without an owner. Stop older dev and agent commands first, then run bun run hula stop --stale.");
	// Check every destination before touching a dead writer's partial update.
	const plans = Object.values(signals).map(signal => {
		const path = join(cache, signal.name);
		const file = regularFile(path);
		return { path, file, owner: inspectWriter(path, signal.busy, stale) };
	});
	const writers = [];
	try {
		for (const { owner } of plans) writers.push(lockWriter(owner));
		for (const { path, file } of plans) {
			if (regularFile(path)?.ino !== file?.ino) throw new Error("Preview changed during cleanup.");
		}
		for (const { path, file } of plans) if (file) unlinkSync(path);
		return true;
	} finally {
		for (const writer of writers) writer.release();
	}
}

export function alive(pid) {
	if (pid < 1 || pid > 2147483647) throw new Error("Invalid Hula owner.");
	try {
		process.kill(pid, 0); // Existence probe only. Never signal a PID read from disk.
		return true;
	} catch (error) {
		if (error.code === "ESRCH") return false;
		throw error;
	}
}

function regularFile(path) {
	const info = stat(path);
	if (info && (!info.isFile() || info.nlink !== 1)) throw new Error("Unexpected file in the Hula cache.");
	return info;
}

function inspectWriter(path, message, stale = false) {
	const lock = path + ".lock";
	const info = stat(lock);
	if (!info) return { path };
	const busy = new Error(message);
	if (!info.isDirectory()) throw busy;
	const entries = readdirSync(lock);
	if (!entries.length && stale) return { path, legacy: true };
	if (entries.length > 2) throw busy;
	const [name, partial] = entries.sort();
	const match = /^([1-9]\d{0,9})\.[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.exec(name);
	if (!match || (partial && partial !== "next") || alive(Number(match[1]))) throw busy;
	const marker = join(lock, name);
	if (regularFile(marker)?.size !== 0 || (partial && !regularFile(join(lock, partial)))) throw busy;
	return { path, marker, partial };
}

function lockWriter({ path, marker: previous, partial, legacy }) {
	const lock = path + ".lock";
	const marker = join(lock, process.pid + "." + randomUUID());
	const next = join(lock, "next");
	if (previous) {
		// Claim only this dead owner. A concurrent successor has a different marker.
		renameSync(previous, marker);
		try {
			if (partial) unlinkSync(next);
		} catch (error) {
			renameSync(marker, previous);
			throw error;
		}
	} else {
		if (legacy) rmdirSync(lock);
		createLock(lock, marker);
		// Explicit legacy cleanup can replace an empty lock between mkdir and marker creation.
		if (readdirSync(lock).length !== 1) {
			unlinkSync(marker);
			throw new Error("Preview writer changed.");
		}
	}
	function check() {
		if (!stat(lock)?.isDirectory() || regularFile(marker)?.size !== 0) throw new Error("Preview writer changed.");
	}
	function publish(text) {
		check();
		const destination = regularFile(path);
		createFile(next, text);
		try {
			if (regularFile(path)?.ino !== destination?.ino) throw new Error("Destination changed during update.");
			renameSync(next, path);
		} catch (error) {
			unlinkSync(next);
			throw error;
		}
	}
	return { publish, release() {
		check();
		unlinkSync(marker);
		rmdirSync(lock);
	} };
}
