// hula lab: one preview per command, for agents and scripts that work in a shell.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Lab, guide, topics } from "../lab/lab.mjs";
import { grammar } from "../lab/steps.mjs";

const commands = ["open", "look", "act", "film", "inspect", "check"];
export const usage = `usage: hula lab <${commands.join("|")}> [options] | hula lab guide <${topics.join("|")}>
  --entry <file>      component file under src/client, or app for the real client (default: hula.json)
  --preview <name>    a named component from the file's Previews
  --size <size>       mobile, tablet, desktop, wide or WIDTHxHEIGHT
  --theme <class>     dark (default), light or another root class
  --scale <n|auto>    UI scale, 1 by default
  --reduced-motion    turn on Reduce Motion
  --do <steps>        steps separated by semicolons
  --before <steps>    film: steps that are not filmed
  --ms <n>            film: length, 50 to 5000 (default 600)
  --frames <n>        film: frames to show, 2 to 24 (default 8)
  --target <element>  look, act, film, inspect: #id, .class, "#list .row [2]" or visible text
  --zoom <1-8>        look, act, film: magnification. A film without a target then shows the whole screen
  --marks             look: number the elements with findings
  --sizes <a,b>       check: sizes to compare
  --all               inspect: include Hula's own frames
  --out <file.png>    where to save the picture
Steps: ${grammar}
The interface settles after each step, except in the filmed part of a film. A wait is exact, so "click #buy; wait 100; click #tires" interrupts the first click.`;

const notSaved = "No new picture was saved.";

export async function lab(cwd, args) {
	const [command, topic] = args;
	if (args.includes("--help") || args.includes("-h")) return console.log(usage);
	if (command === "guide") return console.log(guide(topic).text);
	if (!commands.includes(command)) throw new Error(usage);
	const text = { type: "string" }, flag = { type: "boolean" };
	const { values, positionals } = parseArgs({
		args: args.slice(1), allowPositionals: true,
		options: {
			entry: text, preview: text, size: text, theme: text, scale: text, "reduced-motion": flag, do: text, before: text, target: text,
			zoom: text, marks: flag, ms: text, frames: text, sizes: text, all: flag, out: text,
		},
	});
	if (positionals.length) throw new Error(`Unexpected "${positionals[0]}". Put steps in quotes after --do.`);
	const number = (value) => (value === undefined ? undefined : Number(value));
	const zoom = number(values.zoom);
	const { do: steps, before, target, marks, all } = values;
	const closeUp = Boolean(target || zoom || marks);
	const runner = new Lab(cwd);
	try {
		const opened = await runner.open({
			entry: values.entry, preview: values.preview, size: values.size, theme: values.theme, reducedMotion: values["reduced-motion"],
			scale: values.scale === undefined || values.scale === "auto" ? values.scale : number(values.scale), picture: command === "open" && !steps && !closeUp,
		});
		// Commands that only read still accept steps, to reach the state worth reading.
		if (steps && ["look", "inspect"].includes(command)) {
			const { problem } = await runner.act({ steps, picture: false });
			if (problem) console.log(problem);
		}
		const result = await {
			open: () => (steps ? runner.act({ steps, target, zoom }) : closeUp ? runner.look({ target, zoom, marks }).then(({ image }) => ({ ...opened, image })) : opened),
			look: () => runner.look({ target, zoom, marks }),
			act: () => runner.act({ steps, target, zoom }),
			film: () => runner.film({ steps, before, target, zoom, ms: number(values.ms), frames: number(values.frames) }),
			inspect: () => runner.inspect({ target, all }),
			check: () => runner.check({ sizes: values.sizes?.split(","), steps }),
		}[command]();
		console.log(result.text);
		if (!result.image) return command === "inspect" ? undefined : console.log(notSaved);
		const file = resolve(cwd, values.out ?? join("node_modules/.cache/hula/lab", command + ".png"));
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, result.image);
		console.log(`Picture: ${relative(cwd, file)}`);
	} catch (error) {
		// An older picture can still be there. It does not show this command.
		if (command !== "inspect") error.message += `\n${notSaved}`;
		throw error;
	} finally {
		await runner.close();
	}
}
