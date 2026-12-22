// One dev owner per project. A stop request renames its marker. Only the owner stops its children.
import { randomUUID } from "node:crypto";
import { constants, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const signals = ["agents.txt", "agent-request.txt", "reload.txt", "diagnostics.txt"];
const writers = ["agents.txt.lock", "agent-request.txt.lock"];
const stat = (path) => lstatSync(path, { throwIfNoEntry: false });

export function previewConflict(label) {
	return new Error(`${label} already active. Close older dev and agent commands before running "bun run hula stop --stale".`);
}

export function devStatus(cwd) {
	const cache = devCache(cwd, false);
	if (!cache) return { state: "stopped" };
	const lock = join(cache, "dev.lock");
	if (!stat(lock)) {
		const leftover = [...signals, ...writers].some(name => stat(join(cache, name)));
		return { state: leftover ? "unowned preview files" : "stopped" };
	}
	const owner = readOwner(lock);
	if (!owner.active) return { state: "stale", pid: owner.pid };
	const state = owner.file.endsWith(".stop") ? "stopping" : "running";
	const [id, value] = readFileSync(owner.file, "utf8").split(" ");
	const port = id === owner.id && /^[1-9]\d{0,4}$/.test(value) && Number(value) <= 65535 ? Number(value) : undefined;
	const diagnostics = stat(join(cache, "diagnostics.txt"));
	const compiler = diagnostics?.isFile() ? diagnostics.size ? "errors" : "no reported errors" : undefined;
	return { state, pid: owner.pid, port, compiler, preview: !!stat(join(cache, "reload.txt")) };
}

export function ownDev(cwd, onStop, recover = true) {
	const session = claim(cwd, recover);
	if (session.active) throw new Error('Hula dev already active in this project. Use "bun run stop" or "bun run hula stop" first.');
	if (session.recovered) {
		try {
			cleanPreview(session);
		} catch (error) {
			session.release();
			throw error;
		}
	}
	const timer = setInterval(() => {
		if (stat(session.marker + ".stop")) {
			clearInterval(timer);
			onStop();
		}
	}, 150);
	timer.unref();
	const release = () => {
		clearInterval(timer);
		session.release();
	};
	release.setPort = port => {
		// Never recreate a marker renamed by stop. A recovered marker may still contain the old owner's port.
		try {
			writeFileSync(session.marker, session.id + " " + port, {
				flag: constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_TRUNC,
			});
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
		}
	};
	return release;
}

export async function stopDev(cwd, stale) {
	if (!stat(join(cwd, "node_modules/.cache/hula"))) return "Hula dev is already stopped.";
	const session = claim(cwd);
	if (!session.active) {
		try {
			if (cleanPreview(session, stale) || session.recovered) return "Cleared stale Hula preview files.";
			return "Hula dev is already stopped.";
		} finally {
			session.release();
		}
	}
	if (stale) throw new Error("Hula dev is active. Run bun run hula stop without --stale.");
	const { marker } = session;
	const request = marker + ".stop";
	try {
		renameSync(marker, request);
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
	}
	for (let attempt = 0; attempt < 100; attempt++) {
		if (!stat(request) && !stat(marker)) return "Stopped Hula dev.";
		await delay(50);
	}
	throw new Error("Hula dev did not confirm shutdown. Check the original terminal before retrying.");
}

function devCache(cwd, create) {
	let cache = cwd;
	for (const name of ["node_modules", ".cache", "hula"]) {
		cache = join(cache, name);
		if (!stat(cache)) {
			if (!create) return;
			mkdirSync(cache, { recursive: true });
		}
		if (!stat(cache)?.isDirectory()) throw new Error("Expected a local directory for the Hula cache.");
	}
	return cache;
}

function readOwner(lock) {
	if (!stat(lock)?.isDirectory()) throw new Error("Invalid Hula dev lock.");
	const entries = readdirSync(lock);
	const match = /^(\d{1,10})\.([a-f0-9-]{36})(?:\.stop)?$/.exec(entries[0]);
	const file = match && join(lock, entries[0]);
	const info = file && stat(file);
	if (entries.length !== 1 || !info?.isFile() || info.nlink !== 1 || info.size > 42) {
		throw new Error("Hula dev lock is changing or invalid. Retry in a moment.");
	}
	const pid = Number(match[1]);
	return { active: alive(pid), pid, id: match[2], file, marker: join(lock, match[1] + "." + match[2]) };
}

function claim(cwd, recover = true) {
	const cache = devCache(cwd, true);
	const lock = join(cache, "dev.lock");
	const id = randomUUID();
	const marker = join(lock, process.pid + "." + id);
	let recovered = false;
	try {
		mkdirSync(lock);
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		const owner = readOwner(lock);
		if (owner.active) return owner;
		// Claim this exact dead session before cleaning. Concurrent recovery cannot take a newer one.
		if (!recover) throw new Error("Stale dev session. Run hula stop before starting again.");
		renameSync(owner.file, marker);
		recovered = true;
	}
	const release = () => {
		for (const file of [marker, marker + ".stop"]) {
			try {
				unlinkSync(file);
				break;
			} catch (error) {
				if (error.code !== "ENOENT") throw error;
			}
		}
		rmdirSync(lock);
	};
	try {
		if (!recovered) writeFileSync(marker, "", { flag: "wx" });
		return { cache, id, marker, recovered, release };
	} catch (error) {
		release();
		throw error;
	}
}

function alive(pid) {
	if (pid < 1 || pid > 2147483647) throw new Error("Invalid Hula dev owner.");
	try {
		process.kill(pid, 0); // Existence probe only. Never signal a PID read from disk.
		return true;
	} catch (error) {
		if (error.code === "ESRCH") return false;
		throw error;
	}
}

function cleanPreview({ cache, recovered }, stale = false) {
	const files = signals.map(name => join(cache, name)).filter(stat);
	const locks = writers.map(name => join(cache, name)).filter(stat);
	if (!files.length && !locks.length) return false;
	if (!stale && !recovered) throw new Error("Found preview files without an owner. Stop older dev and agent commands first, then run bun run hula stop --stale.");
	if (locks.length && !stale) throw new Error("A preview writer may still be active. Stop agent and cursor commands before using bun run hula stop --stale.");
	if (files.some(file => !stat(file)?.isFile()) || locks.some(lock => !stat(lock)?.isDirectory() || readdirSync(lock).length)) {
		throw new Error("Unexpected preview file or busy writer. Check node_modules/.cache/hula before retrying.");
	}
	for (const lock of locks) rmdirSync(lock);
	for (const file of files) unlinkSync(file);
	return true;
}
