#!/usr/bin/env bun
// Entry point for bun create hula. Share the templates and release pins with hula init.
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createProject } from "./scaffold/project.mjs";

const cliDir = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(cliDir, "package.json"), "utf8"));
const checkout = manifest.name === "hula";
const usage = `Usage: ${checkout ? "bun run create-hula" : "bun create hula@latest"} <directory> [--module]`;

try {
	main(process.argv.slice(2));
} catch (error) {
	console.error(`create-hula: ${error.message}`);
	process.exitCode = 1;
}

function main(args) {
	if (args.includes("--help") || args.includes("-h")) return console.log(usage);
	if (args.includes("--version")) return console.log(manifest.version);
	const local = checkout && args.includes("--local");
	const targets = args.filter((arg) => arg !== "--module" && !(local && arg === "--local"));
	const [target] = targets;
	if (targets.length !== 1 || !target?.trim() || target.startsWith("-") || /[\x00-\x1f]/.test(target)) {
		throw new Error(usage);
	}
	if (existsSync(target) && (!lstatSync(target).isDirectory() || readdirSync(target).length > 0)) {
		throw new Error("Choose a new or empty project directory. Existing files were left untouched.");
	}
	if (local && !existsSync(join(cliDir, "../core/out/init.luau"))) {
		throw new Error("Build the local core first with pnpm --dir packages/core build.");
	}
	const project = createProject(target, {
		cliDir,
		registryDir: join(cliDir, "registry"),
		hulaVersion: manifest.version,
		isModule: args.includes("--module"),
		local,
	});
	console.log(`Created Hula ${project.isModule ? "module" : "app"} in ${project.dir}`);
	console.log(project.guideMessage);
	if (target !== ".") console.log(`cd '${target.replaceAll("'", "'\\''")}'`);
	console.log("bun install");
	console.log(project.isModule ? "bun run export" : "bun dev");
}
