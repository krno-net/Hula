// The lab as MCP tools. Studio tools show the real engine, these need nothing but the project.
import { Lab, guide, topics } from "./lab.mjs";
import { devices, grammar } from "./steps.mjs";

const text = (description) => ({ type: "string", minLength: 1, maxLength: 400, description });
const flag = (description) => ({ type: "boolean", description });
const steps = (description) => ({ type: "array", items: { type: "string", minLength: 1, maxLength: 400 }, maxItems: 40, description });
const target = "An element as #id, .class, tag.class, \"#list .row\" or its visible text. Add [2] for the second match.";
const zoom = (description) => ({ type: "number", minimum: 1, maximum: 8, description });
const size = `One of ${Object.entries(devices).map(([name, [w, h]]) => `${name} ${w}x${h}`).join(", ")}, or WIDTHxHEIGHT.`;
const place = "Runs the project's TSX and CSS in Hula's own Roblox emulator. Studio is not needed or touched.";
// Input runs the project's own code, but only inside the emulator.
const local = { readOnlyHint: true, openWorldHint: false };
const state = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export const instructions = [
	"Hula turns HTML-like TSX and CSS into native Roblox GUI. Two groups of tools show what you build.",
	"lab_* tools run the project in an emulator. They are fast, need no Studio and cannot break a place, so use them after every edit.",
	"studio_* tools read the real Roblox Studio preview. Use them for the last check, when a person has Studio open.",
	"Work in a loop: call lab_guide for design, pixels and motion before the first screen. Edit the code. Call lab_open once, then lab_look or lab_act to see the result.",
	"Use lab_film for everything that moves, and look at the frames as well as the numbers. Finish with lab_check at phone and desktop sizes.",
	"Edits are picked up on the next call. CSS keeps the current state, code starts the preview again.",
	"A clean report is the floor, not the goal. Compare the picture with what the user asked for before you call it done.",
].join("\n");

const definitions = {
	open: [state, `Start a preview and get a picture of it with findings. ${place} Without entry it opens the component from hula.json, usually src/client/App.tsx. Returns a PNG, the screen size, printed output and measurable defects. Call it again to change size, theme or entry. Use lab_act to interact and lab_check to compare sizes.`, {
		entry: text("TSX file under src/client that exports App, such as App or ui/Shop. Use app to run main.client.tsx itself."),
		preview: text("Name of a component in the file's Previews export, or another exported component."),
		size: text(size),
		theme: text("Class on the root element. dark is the default, light uses none."),
		scale: { anyOf: [{ type: "number", minimum: 0.5, maximum: 3 }, { const: "auto" }], description: "UI scale. 1 by default, which matches a 1080p screen. auto scales with the screen height like a published app." },
		reducedMotion: flag("Turn on Roblox's Reduce Motion setting."),
	}],
	look: [local, "Take a picture of the current preview, whole or zoomed in on one element. Zoom shows real drawn pixels, so use 4 or more to check borders, icon centring and corner curves. Changes nothing. Use lab_act to send input first.", {
		target: text(target),
		zoom: zoom("Magnification. 1 by default."),
		marks: flag("Outline and number the elements that have findings."),
	}],
	act: [state, "Send real pointer and keyboard steps, let the interface settle and get a picture. Returns what appeared, went away or changed its text, plus findings. State carries over to the next call. Use lab_film to see the motion between the states.", {
		steps: steps(`One step per item. ${grammar}. Targets are #id, .class, \"#list .row [2]\", visible text or x,y. The interface settles after each step and before the picture, except around wait, which is exact: click #buy, wait 100, click #tires interrupts the first click, and a last wait 100 pictures that moment.`),
		target: text(`Show only this element in the picture. ${target}`),
		zoom: zoom("Magnification of the picture. 1 by default."),
	}, ["steps"]],
	film: [state, "Record an animation frame by frame. Returns one picture with labelled frames and measured curves, and a report of every element that moved: from, to, start, duration, easing and overshoot. It names faults such as slow starts, stepping, jittering text, jumps and motion that never ends. Record hover, press, open, close and entry, each in its own film.", {
		steps: steps("Steps to film, such as click Open. Use remount to film the entry animation. Leave empty to film a loop."),
		before: steps("Steps that set the scene without being filmed. The interface settles before the film, unless the last one is wait."),
		ms: { type: "integer", minimum: 50, maximum: 5000, description: "Length in ms. 600 by default. Allow for the delay plus the full duration." },
		frames: { type: "integer", minimum: 2, maximum: 24, description: "Frames to show. 8 by default. Every frame is measured either way." },
		target: text(`Follow and show one element and what is inside it. It may be gone by the end. ${target}`),
		zoom: zoom("Exact magnification of each frame. Without it the frames are sized to fit. With a target it enlarges that. Without one, 1 shows the whole screen instead of the part that moves."),
	}],
	inspect: [local, "Read the exact layout as an indented tree: position and size with fractions, fill, border, radius, text size and weight, colour, opacity and scroll position. Use it to find ids and to check spacing by number. Use lab_look to see it.", {
		target: text(`Read only this element and its contents. ${target}`),
		all: flag("Include Hula's internal wrapper frames."),
	}],
	check: [state, "Review the preview at several sizes from a fresh start. Finds cut or tiny text, low contrast, small touch targets, uneven gaps, near-miss alignment, off-centre icons, mismatched corners, overlap and parts drawn a pixel apart. Returns one picture with every size and lists the type sizes, radii and colours in use. Run it before you call a screen done. It restarts the preview.", {
		sizes: { type: "array", items: { type: "string", maxLength: 12 }, minItems: 1, maxItems: 6, description: `Sizes to test. mobile, tablet and desktop by default. ${size}` },
		steps: steps("Steps to reach the state you want to check, such as click Open."),
	}],
	guide: [local, "Read a short, verified guide before you design. design covers layout, type, colour and states. pixels covers sharp edges, centring and how Roblox rounds. motion covers what to animate, timing and easing. css covers what Hula supports and what to use instead.", {
		topic: { type: "string", enum: topics, description: "The guide to read." },
	}, ["topic"]],
};

export const labTools = Object.entries(definitions).map(([name, [annotations, description, properties, required = []]]) => ({
	name: "lab_" + name, description, annotations, inputSchema: { type: "object", properties, required, additionalProperties: false },
}));

function matches(schema, value) {
	if (schema.anyOf) return schema.anyOf.some((option) => matches(option, value));
	if (schema.const !== undefined) return value === schema.const;
	if (schema.enum) return schema.enum.includes(value);
	if (schema.type === "array") return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= schema.maxItems && value.every((item) => matches(schema.items, item));
	if (schema.type === "string") return typeof value === "string" && value.length >= (schema.minLength ?? 0) && value.length <= schema.maxLength;
	if (schema.type === "boolean") return typeof value === "boolean";
	return (schema.type === "integer" ? Number.isInteger(value) : Number.isFinite(value)) && value >= schema.minimum && value <= schema.maximum;
}

/** The first problem with the arguments, in words. */
export function argumentProblem({ inputSchema: { properties, required } }, input) {
	if (!input || typeof input !== "object" || Array.isArray(input)) return "Arguments must be an object.";
	const missing = required.find((name) => !Object.hasOwn(input, name));
	if (missing) return `Missing ${missing}. ${properties[missing].description}`;
	for (const [name, value] of Object.entries(input)) {
		if (!Object.hasOwn(properties, name)) return `Unknown argument ${name}. Use ${Object.keys(properties).join(", ")}.`;
		if (!matches(properties[name], value)) return `Invalid ${name}. ${properties[name].description}`;
	}
}

/** One lab per server, so state carries over between calls. */
export function openTools(cwd) {
	let lab;
	return {
		async call(name, input) {
			const method = name.slice("lab_".length);
			if (method === "guide") return guide(input.topic);
			lab ??= new Lab(cwd);
			return lab[method](input);
		},
		close: async () => lab?.close(),
	};
}
