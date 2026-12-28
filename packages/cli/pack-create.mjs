// Package only the initializer and its inputs, using the release-stamped CLI version.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { starterStyles } from "./scaffold/project.mjs";

const cliDir = dirname(fileURLToPath(import.meta.url));
const output = resolve(process.argv[2] ?? "dist");
const { version, license, repository } = JSON.parse(readFileSync(join(cliDir, "package.json"), "utf8"));
const manifest = {
	name: "create-hula",
	version,
	description: "Create a Hula TSX and CSS project for Roblox with Bun.",
	license,
	repository,
	type: "module",
	bin: { "create-hula": "./create-hula.mjs" },
};

const stage = mkdtempSync(join(tmpdir(), "create-hula-"));
try {
	writeFileSync(join(stage, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
	for (const file of ["LICENSE", "NOTICE"]) copyFileSync(join(cliDir, "../..", file), join(stage, file));
	copyFileSync(join(cliDir, "README.md"), join(stage, "README.md"));
	for (const file of ["create-hula.mjs", "scaffold/project.mjs", "distribution/updater.mjs", "scaffold/guide-app.md", "scaffold/guide-module.md"]) {
		mkdirSync(dirname(join(stage, file)), { recursive: true });
		copyFileSync(join(cliDir, file), join(stage, file));
	}
	for (const file of ["LICENSE-shadcn-html", "SOURCE", ...starterStyles]) {
		const dest = join(stage, "registry", file);
		mkdirSync(dirname(dest), { recursive: true });
		copyFileSync(join(cliDir, "registry", file), dest);
	}
	mkdirSync(output, { recursive: true });
	execFileSync("bun", ["pm", "pack", "--ignore-scripts", "--filename", join(output, "create-hula.tgz")], {
		cwd: stage,
		stdio: "inherit",
	});
} finally {
	rmSync(stage, { recursive: true, force: true });
}
