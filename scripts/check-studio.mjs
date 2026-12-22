// Compile even modules the headless Luau harness never requires, then build the actual plugin.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const studio = "packages/cli/studio";
const project = join(studio, "plugin.project.json");
const { tree } = JSON.parse(readFileSync(project, "utf8"));
const paths = new Set([tree.$path, ...Object.values(tree).map(child => child.$path)]);
if (tree.Protocol?.$path !== "protocol.json") throw new Error("Missing shared Studio protocol");

const sources = readdirSync(join(studio, "plugin"), { recursive: true })
	.filter(name => /\.luau?$/.test(name)).sort();
if (!sources.length) throw new Error("No Studio sources found");
for (const name of sources) {
	const relative = "plugin/" + name.replaceAll("\\", "/");
	if (relative !== "plugin/Play.luau" && !paths.has(relative)) throw new Error("Unmapped Studio source: " + name);
}
const run = (tool, args) => execFileSync(tool, args, { stdio: "inherit", timeout: 60000 });
run("luau-compile", ["--null", ...sources.map(name => join(studio, "plugin", name))]);
run("luau", ["packages/cli/studio.test.luau"]);
mkdirSync("dist", { recursive: true });
run("rojo", ["build", project, "-o", "dist/HulaPreview.checked.rbxm"]);
console.log(`Checked ${sources.length} Studio sources and built dist/HulaPreview.checked.rbxm`);
