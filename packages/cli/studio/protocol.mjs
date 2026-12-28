// Read the same bundled protocol that Rojo embeds in the plugin.
import { readFileSync } from "node:fs";

const protocol = JSON.parse(readFileSync(new URL("./protocol.json", import.meta.url), "utf8"));
export const { actions: studioActions, localActions, devices, keys: agentKeys, limits, recordable, recordModes } = protocol;
export const { maxTextBytes } = limits;
const pixel = { type: "integer", minimum: 0, maximum: limits.maxDimension - 1 };
const sizes = Object.entries(protocol.presets).map(([name, [width, height]]) => `${name} ${width} x ${height}`).join(", ");
export const fields = {
	x: { ...pixel, description: "Pixels from the preview's left edge, on the same scale as x in studio_inspect. Must be less than the reported width. A drag starts here." },
	y: { ...pixel, description: "Pixels from the preview's top edge, on the same scale as y in studio_inspect. Must be less than the reported height. A drag starts here." },
	toX: { ...pixel, description: "Where the drag ends, in pixels from the preview's left edge." },
	toY: { ...pixel, description: "Where the drag ends, in pixels from the preview's top edge." },
	wheel: { type: "integer", minimum: -limits.maxWheel, maximum: limits.maxWheel, not: { const: 0 },
		description: "Wheel steps. Negative scrolls down, positive scrolls up. Zero is not allowed." },
	key: { type: "string", enum: agentKeys, description: "Roblox KeyCode name of the single key to press, such as Return or Tab." },
	name: { type: "string", enum: devices, description: `Preview size in pixels: ${sizes}. Use fit to follow the dock's own size.` },
	mode: { type: "string", enum: recordModes,
		description: "start begins a new recording, stop ends it, status reports on it and clear deletes it." },
	text: { type: "string", minLength: 1, maxLength: maxTextBytes,
		description: `One line of test text, at most ${maxTextBytes} UTF-8 bytes. Never send secrets.` },
};

validateProtocol();
export const actions = { ...studioActions, ...localActions };
const live = "Needs the Hula preview open in Studio with Agent turned on.";
const input = "Returns the resulting layout in the same form as studio_inspect.";
const kept = "Only the two newest captures are kept.";
export const descriptions = {
	inspect: "Read the current layout of the Hula preview open in Roblox Studio. Returns its size and each visible element's position, " +
		`dimensions, text, font, colors, text fit and target name, plus audit issues. Stops at ${limits.maxNodes} elements and then sets truncated. ` +
		`Text box contents are left out. Sends no input and saves nothing. Use it first to find coordinates for studio_click and other input tools. Use studio_screenshot to see the UI. ${live}`,
	audit: "Check the current preview size for text that does not fit, clipping, overlap, text under 12 pixels and low contrast. " +
		`Returns the issue count and up to 100 issues, without the full element list. Issues are hints, so confirm them in studio_screenshot. Saves nothing. Use studio_audit_devices to check every size. ${live}`,
	snapshot: "Save the current layout as a baseline before an edit, then call studio_verify after it. Returns the saved file path, time and audit issues. " +
		`${kept} Takes no picture. Use studio_screenshot when you need one. ${live}`,
	screenshot: "Take a PNG picture of the preview and save it with its layout. Returns the image, file paths and audit issues. " +
		"The picture is a brief copy drawn in Studio's viewport, so animation, input and fonts can differ from the dock, and text boxes appear empty. " +
		`${kept} Use studio_inspect for exact positions. Fails without Studio's screenshot permission or if the dock is larger than the viewport. ${live}`,
	compare: "Compare the two newest saved captures without contacting Studio. Returns added, removed and changed elements with the names of the changed fields, " +
		"both preview sizes, issue counts and image paths. Elements without a target name are matched by order, so moved ones can show as changed. " +
		"Fails with fewer than two captures. Use studio_verify to compare against the live preview.",
	verify: "Check what an edit changed. Saves the live layout as a new capture and compares it with the last one, returning the same comparison as studio_compare plus audit issues. " +
		`Call it after the preview has reloaded. Needs an earlier studio_snapshot or studio_screenshot. ${kept} Takes no picture. ${live}`,
	record: "Record the hover, click, scroll, drag and key actions you send, so studio_replay can repeat them. start replaces the last recording and fails if one is already running. " +
		`Returns whether it is active, the action count, the limit and the expiry time. Stops at ${limits.maxSteps} actions or ${limits.recordingMs / 60000} minutes. Never records studio_text or a person's own input.`,
	replay: "Repeat the last stopped studio_record sequence in order. Sends real input, so it can trigger app actions. Set the same screen and device size as when you recorded. " +
		`Returns the final layout and the number of actions replayed. Stops at the first failed action. Fails if nothing is recorded or a recording is still running. ${live}`,
	device: "Resize the preview to a device size and keep it there. Returns the new layout once it settles, in the same form as studio_inspect. " +
		`Sends no input to the app. Use fit to go back to the dock's size. Use studio_audit_devices to check every size in one call. ${live}`,
	"audit-devices": `Check the preview for layout issues at every size (${devices.join(", ")}), then restore the original size. Returns the size and issues for each device, without element lists. ` +
		`The preview visibly resizes for a few seconds. Saves nothing. Use studio_audit for the current size only, or studio_device to stay at one size. ${live}`,
	hover: "Move the test pointer to a point in the preview without pressing, to reveal hover styles, tooltips or menus. Runs the app's own hover code and does not move the pointer back. " +
		`${input} Use studio_click to press. ${live}`,
	click: "Press and release the left mouse button at a point in the preview. Runs the app's real click code, so use test data. " +
		`${input} Check it to confirm the effect, and call studio_inspect again if the UI is still animating. Use studio_hover to point without pressing. ${live}`,
	scroll: "Turn the mouse wheel over a point in the preview, to reach content further down or up a scrolling list. Point at the list itself. " +
		`${input} Compare scrollY to confirm it moved. Use studio_drag for sliders. ${live}`,
	drag: "Hold the left mouse button at x,y, move to toX,toY and release, for sliders and other draggable parts. Both points must be visible in the dock. Runs the app's real drag code. " +
		`${input} Use studio_scroll to move a list. ${live}`,
	key: "Press and release one key in the preview, for shortcuts, focus movement or confirming a focused control. Modifier combinations are not supported. Runs the app's real key code. " +
		`${input} Use studio_text to type words. ${live}`,
	text: "Type a line of test text into the text box that has focus in the preview. Call studio_click on the box first, or this fails. " +
		`${input} Text box contents are never returned, so check the effect elsewhere in the UI. Use studio_key for single keys such as Return. ${live}`,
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
