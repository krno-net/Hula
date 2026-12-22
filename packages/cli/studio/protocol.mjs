// Read the same bundled protocol that Rojo embeds in the plugin.
import { readFileSync } from "node:fs";

const protocol = JSON.parse(readFileSync(new URL("./protocol.json", import.meta.url), "utf8"));
export const { actions: studioActions, localActions, devices, keys: agentKeys, limits, recordable, recordModes } = protocol;
export const { maxTextBytes } = limits;
const pixel = { type: "integer", minimum: 0, maximum: limits.maxDimension - 1 };
export const fields = {
	x: pixel, y: pixel, toX: pixel, toY: pixel,
	wheel: { type: "integer", minimum: -limits.maxWheel, maximum: limits.maxWheel, not: { const: 0 } },
	key: { type: "string", enum: agentKeys },
	name: { type: "string", enum: devices },
	mode: { type: "string", enum: recordModes },
	text: { type: "string", minLength: 1, maxLength: maxTextBytes },
};

validateProtocol();
export const actions = { ...studioActions, ...localActions };
export const descriptions = {
	inspect: "Read live Studio dock positions, dimensions, text, colors, fonts, clipping and targets in pixels.",
	audit: "Check Studio layout for clipped or overlapping content, small text and contrast risks.",
	snapshot: "Save a live Studio layout for comparison. No pixels.",
	screenshot: "Save layout and return a PNG of a temporary Studio viewport mirror of the preview.",
	compare: "Compare the last two saved layouts. Anonymous nodes use tree order.",
	verify: "Save a fresh Studio snapshot and compare it with the most recent saved layout.",
	record: `Start a new local recording (replaces the last one), stop, check status or clear. Records agent pointer and key commands only, up to ${limits.maxSteps} actions or ${limits.recordingMs / 60000} minutes. Never records text commands.`,
	replay: "Repeat a stopped local recording in order. Can trigger app actions. Returns the last layout.",
	device: "Switch the Studio preview to a device preset and inspect the resulting layout.",
	"audit-devices": `Audit layouts for ${devices.join(", ")} and restore the original preset.`,
	hover: "Move test pointer to x,y inside the preview dock, then inspect.",
	click: "Send a left click to x,y inside the preview dock, then inspect. Can trigger app actions.",
	scroll: "Scroll at x,y inside the preview dock, then inspect. Negative wheel scrolls down.",
	drag: "Drag the left button from x,y to toX,toY inside the preview dock, then inspect.",
	key: "Press and release one listed KeyCode in the preview dock, then inspect.",
	text: `Type 1 to ${maxTextBytes} UTF-8 bytes of single-line test text into the focused editable preview box, then inspect.`,
};

checkCoverage(actions, descriptions, "tool descriptions");
if (Object.values(descriptions).some(text => typeof text !== "string" || !text.trim())) {
	throw new Error("Invalid Studio tool description.");
}
const usage = "Usage: hula agent setup [--print] | " + Object.entries(actions).map(([action, required]) =>
	[action, ...required.map(field => fields[field].enum?.join("|") ?? field)].join(" ")
).join(" | ") + " | mcp";

export function checkCoverage(declared, implemented, kind) {
	if (Object.keys(declared).length !== Object.keys(implemented).length ||
		Object.keys(declared).some(name => !Object.hasOwn(implemented, name))) {
		throw new Error(`Studio actions and ${kind} disagree.`);
	}
}

export function parseAction(args) {
	const [action, ...values] = args;
	const command = readCommand(action, values, true);
	if (!command) throw new Error(usage);
	return command;
}

export function parseCommand(action, input) {
	if (!input || typeof input !== "object" || Array.isArray(input)) return;
	return readCommand(action, input, false);
}

export function validText(value) {
	return typeof value === "string" && value.length > 0 && value.length <= maxTextBytes &&
		Buffer.byteLength(value) <= maxTextBytes && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);
}

export function validArgument(schema, value) {
	if (schema.enum) return schema.enum.includes(value);
	if (schema.type === "string") return validText(value);
	return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum && value !== schema.not?.const;
}

function readCommand(action, input, positional) {
	if (typeof action !== "string" || !Object.hasOwn(actions, action)) return;
	const required = actions[action];
	if ((positional ? input.length : Object.keys(input).length) !== required.length) return;
	const command = { action };
	for (const [index, field] of required.entries()) {
		const key = positional ? index : field;
		if (!Object.hasOwn(input, key)) return;
		const schema = fields[field];
		let value = input[key];
		if (positional && schema.type === "integer") {
			if (typeof value !== "string") return;
			const digits = value.startsWith("-") ? value.length - 1 : value.length;
			const format = schema.minimum < 0 ? /^-?[1-9]\d*$/ : /^\d+$/;
			if (digits > String(schema.maximum).length || !format.test(value)) return;
			value = Number(value);
		}
		if (!validArgument(schema, value)) return;
		command[field] = value;
	}
	return command;
}

function validateProtocol() {
	for (const name of ["maxDimension", "maxWheel", "maxTextBytes", "maxCommandBytes", "maxNodes", "maxSourceBytes",
		"maxCssBytes", "maxCapturePixels", "maxResponseBytes", "maxSteps", "recordingMs"]) {
		if (!Number.isSafeInteger(limits[name]) || limits[name] < 1) throw new Error("Invalid Studio limit: " + name);
	}
	const envelope = JSON.stringify({ action: "text", text: "", ticket: "0".repeat(36) });
	if (2 * maxTextBytes + envelope.length > limits.maxCommandBytes) throw new Error("Studio text exceeds the command budget.");
	for (const list of [agentKeys, devices, recordModes, recordable]) {
		if (!Array.isArray(list) || !list.length || new Set(list).size !== list.length ||
			list.some(value => typeof value !== "string" || !value)) throw new Error("Invalid Studio agent list.");
	}
	for (const group of [studioActions, localActions]) {
		if (!group || typeof group !== "object" || Array.isArray(group)) throw new Error("Invalid Studio actions.");
		for (const [name, required] of Object.entries(group)) {
			if (!/^[a-z]+(?:-[a-z]+)*$/.test(name) || (Object.hasOwn(studioActions, name) && Object.hasOwn(localActions, name)) ||
				!Array.isArray(required) || new Set(required).size !== required.length ||
				required.some(field => typeof field !== "string" || !Object.hasOwn(fields, field))) {
				throw new Error("Invalid Studio action: " + name);
			}
		}
	}
	for (const name of recordable) {
		const required = studioActions[name];
		if (!Object.hasOwn(studioActions, name) || name === "text" || !required.length ||
			required.some(field => fields[field].type !== "integer" && field !== "key")) {
			throw new Error("Invalid recordable action: " + name);
		}
	}
	const modes = ["start", "stop", "status", "clear"];
	if (recordModes.length !== modes.length || !modes.every(mode => recordModes.includes(mode))) {
		throw new Error("Invalid recording modes.");
	}
	for (const [name, required] of Object.entries(localActions)) {
		if (name === "record" ? required.length !== 1 || required[0] !== "mode" : required.length !== 0) {
			throw new Error("Invalid local action arguments: " + name);
		}
	}
}
