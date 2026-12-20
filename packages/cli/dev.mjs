// Rojo resolves its project paths immediately, before the watcher can emit a fresh build.
import { existsSync } from "node:fs";
import { join } from "node:path";

export async function startDev(run, cwd = process.cwd()) {
	await run("rojo", ["--version"]);
	const outputs = ["include", "out/shared", "out/client"];
	if (outputs.some((path) => !existsSync(join(cwd, path)))) {
		await run("rbxtsc", []);
	}
	await Promise.all([run("rbxtsc", ["-w"]), run("rojo", ["serve"])]);
}
