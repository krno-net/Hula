// Compare an explicitly selected local plugin with the installed CLI's own Rojo build.
import { execFile } from "node:child_process";
import { constants, copyFileSync, lstatSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const build = promisify(execFile);
const project = fileURLToPath(new URL("../plugin.project.json", import.meta.url));

export async function checkPlugin(file, update = false, run = build) {
	if (!file || basename(file) !== "HulaPreview.rbxm") throw new Error("Specify the installed HulaPreview.rbxm file.");
	const initial = pluginBytes(file);
	const dir = mkdtempSync(join(tmpdir(), "hula-plugin-"));
	try {
		const output = join(dir, "HulaPreview.rbxm");
		await run("rojo", ["build", project, "-o", output], { timeout: 10000, maxBuffer: 65536 });
		if (initial.equals(pluginBytes(output))) return "HulaPreview.rbxm matches this CLI build.";
		if (!update) throw new Error("HulaPreview.rbxm differs from this CLI build. Close Studio and run hula studio-plugin --update with the same path.");
		const backup = file + ".bak";
		const staged = file + ".next";
		copyFileSync(output, staged, constants.COPYFILE_EXCL);
		try {
			if (!initial.equals(pluginBytes(file))) throw new Error("Plugin changed during update. Retry.");
			copyFileSync(file, backup, constants.COPYFILE_EXCL);
			renameSync(staged, file);
		} finally {
			rmSync(staged, { force: true });
		}
		return "Updated HulaPreview.rbxm. Restart Studio. The previous copy is HulaPreview.rbxm.bak.";
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function pluginBytes(file) {
	const info = lstatSync(file, { throwIfNoEntry: false });
	if (!info?.isFile() || info.size < 16 || info.size > 8 * 1024 * 1024) throw new Error("Expected a local Roblox plugin file.");
	const data = readFileSync(file);
	if (!data.subarray(0, 8).equals(Buffer.from("<roblox!"))) throw new Error("Expected a binary Roblox plugin.");
	return data;
}
