// Compile even modules the headless Luau harness never requires, then build the actual plugin.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkStudioProject } from "./studio-project.mjs";

const studio = "packages/cli/studio";
const project = join(studio, "plugin.project.json");
const sources = readdirSync(join(studio, "plugin"), { recursive: true })
	.filter(name => /\.luau?$/.test(name)).sort();
if (!sources.length) throw new Error("No Studio sources found");
const map = execFileSync("rojo", ["sourcemap", project], { encoding: "utf8", timeout: 60000 });
checkStudioProject(JSON.parse(map), new Map(sources.map(name => [
	"plugin/" + name.replaceAll("\\", "/"), readFileSync(join(studio, "plugin", name), "utf8"),
])));
const run = (tool, args) => execFileSync(tool, args, { stdio: "inherit", timeout: 60000 });
const live = readdirSync(join(studio, "live")).filter(name => name.endsWith(".luau"));
run("luau-compile", ["--null", ...sources.map(name => join(studio, "plugin", name)), ...live.map(name => join(studio, "live", name))]);
run("luau", ["packages/cli/studio.test.luau"]);
mkdirSync("dist", { recursive: true });
const liveSource = readFileSync(join(studio, "plugin/Live.luau"), "utf8").replace(/\nreturn Live\s*$/, "\n");
writeFileSync("dist/studio-live.test.luau", readFileSync("packages/cli/studio-live.test.luau", "utf8").replace("--LIVE--", () => liveSource));
run("luau", ["dist/studio-live.test.luau"]);
run("rojo", ["build", project, "-o", "dist/HulaPreview.checked.rbxm"]);
console.log(`Checked ${sources.length + live.length} Studio sources and built dist/HulaPreview.checked.rbxm`);
