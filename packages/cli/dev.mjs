// Rojo resolves its project paths immediately, before the watcher can emit a fresh build.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { openPreview, previewOptions } from "./studio/preview.mjs";

export async function startDev(run, cwd = process.cwd(), config = {}) {
	const options = previewOptions(config);
	await run("rojo", ["--version"]);
	const outputs = ["include", "out/shared", "out/client"];
	if (options || outputs.some((path) => !existsSync(join(cwd, path)))) {
		await run("rbxtsc", []);
	}
	const preview = options && openPreview(cwd, options);
	if (preview) {
		process.once("exit", preview.close);
		console.log("Studio preview enabled. Connect Rojo, then click Plugins > Hula > Preview in a trusted place.");
	}
	try {
		await Promise.all([run("rbxtsc", ["-w"]), run("rojo", preview ? ["serve", preview.path] : ["serve"])]);
	} finally {
		if (preview) {
			process.off("exit", preview.close);
			preview.close();
		}
	}
}
