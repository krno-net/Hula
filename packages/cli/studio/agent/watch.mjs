// Take one layout baseline, then coalesce local Rojo revisions and CSS saves into serial checks.
import { lstatSync, watch } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { projectCache } from "../../dev/session-files.mjs";
import { runAgent } from "./agent.mjs";

export async function watchLayouts(cwd, run = runAgent, emit = console.log, signal) {
	const cache = projectCache(cwd);
	const info = name => lstatSync(join(cache, name), { throwIfNoEntry: false });
	const session = cache && info("dev.lock");
	if (!session?.isDirectory() || !info("agent-request.txt")?.isFile() || !info("reload.txt")?.isFile()) {
		throw new Error("Start hula dev with agent enabled and connect the Studio preview first.");
	}
	const deadline = Date.now() + 600000;
	let due, failure;
	const changed = () => { due = Date.now() + 1000; };
	const watchers = [];
	try {
		watchers.push(watch(cache, (_, file) => {
			if (file === "reload.txt" || file === "diagnostics.txt") changed();
		}));
		watchers.push(watch(join(cwd, "src"), { recursive: true }, (_, file) => {
			if (file?.endsWith(".css")) changed();
		}));
		for (const watcher of watchers) watcher.on("error", error => { failure = error; });
		emit(JSON.stringify(await run(cwd, ["snapshot"])));
		while (!signal?.aborted && Date.now() < deadline) {
			await delay(200);
			if (failure) throw failure;
			const active = info("dev.lock");
			if (!active || active.ino !== session.ino || active.birthtimeMs !== session.birthtimeMs || !info("agent-request.txt")) break;
			if (!due || Date.now() < due || info("diagnostics.txt")?.size) continue;
			due = undefined;
			emit(JSON.stringify(await run(cwd, ["verify"])));
		}
	} finally {
		for (const watcher of watchers) watcher.close();
	}
}
