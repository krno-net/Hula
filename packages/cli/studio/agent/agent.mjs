// The same commands serve local agents with shell access and the stdio MCP adapter.
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exchange } from "../bridge/agent-bridge.mjs";
import { runFlow } from "./agent-flows.mjs";
import { encodeImage } from "./agent-image.mjs";
import { audit, compare, validateLayout } from "./agent-report.mjs";
import { actions, devices, fields, limits, recordModes, validArgument } from "../protocol.mjs";

export { agentKeys, maxTextBytes, validText } from "../protocol.mjs";

const errors = {
	ERR_DEVICE: "Preview device unavailable. Check the Studio plugin and active preset.",
	ERR_CHANGED: "Preview changed or is still loading. Wait for the dock to settle and retry.",
	ERR_BOUNDS: `Keep both coordinates inside the dock. Scroll steps must be nonzero and between -${limits.maxWheel} and ${limits.maxWheel}.`,
	ERR_INPUT: "Studio could not send test input to the preview window.",
	ERR_FOCUS: "Focus an editable text box in the preview first.",
	ERR_OVERLAY: "Close the inspector picker or dismiss the error overlay before sending input.",
	ERR_CAPTURE_PERMISSION: "Allow screenshot capture in Studio, then retry.",
	ERR_CAPTURE_SIZE: "Shrink the dock below the viewport dimensions and two million pixels.",
	ERR_CAPTURE_GUARD: "Studio did not capture the full preview boundary. No screenshot was saved.",
	ERR_CAPTURE_UNAVAILABLE: "Studio viewport capture unavailable. Check Studio permissions or use agent inspect.",
	ERR_TOO_LARGE: "The preview exceeded the inspection budget. Preview a smaller component.",
};

const usage = `Usage: hula agent setup [--print] | inspect | audit | snapshot | screenshot | compare | verify | record ${recordModes.join("|")} | replay | device ${devices.join("|")} | audit-devices | hover x y | click x y | scroll x y steps | drag x y toX toY | key KeyCodeName | text "value" | mcp`;

export function parseAction(args) {
	const [action] = args;
	if (typeof action !== "string" || !Object.hasOwn(actions, action)) throw new Error(usage);
	const required = actions[action];
	if (args.length !== required.length + 1) throw new Error(usage);
	const command = { action };
	for (const [index, field] of required.entries()) {
		const schema = fields[field];
		let value = args[index + 1];
		if (schema.type === "integer") {
			const format = field === "wheel" ? /^-?[1-9]\d?$/ : /^\d{1,5}$/;
			if (typeof value !== "string" || !format.test(value)) throw new Error(usage);
			value = Number(value);
		}
		if (!validArgument(schema, value)) throw new Error(usage);
		command[field] = value;
	}
	return command;
}

export async function runAgent(cwd, args, request = exchange, inline = false) {
	let dir = cwd;
	for (const part of ["node_modules", ".cache", "hula", "evidence"]) {
		dir = join(dir, part);
		const info = lstatSync(dir, { throwIfNoEntry: false });
		if (info && !info.isDirectory()) throw new Error("Expected a local agent cache directory.");
	}
	return runFlow(dir, args, parseAction, async (cmd) => {
		if (cmd.action === "compare") return compareSaved(dir);
		const before = cmd.action === "verify" ? readSaved(dir, "current") : undefined;
		const operation = ["audit", "snapshot", "verify"].includes(cmd.action) ? { action: "inspect" } : cmd;
		const reply = await request(cwd, operation);
		if (reply?.error) throw new Error(Object.hasOwn(errors, reply.error) ? errors[reply.error] : "Studio rejected the request.");
		if (cmd.action === "audit-devices") {
			if (!reply || Object.keys(reply).length !== devices.length || !devices.every((name) => Object.hasOwn(reply, name))) {
				throw new Error("Incomplete Studio device audit.");
			}
			return { devices: devices.map((name) => ({ name, ...summarize(validateLayout(reply[name])) })) };
		}
		const layout = validateLayout(reply);
		const report = summarize(layout);
		if (cmd.action === "audit") return report;
		if (before || cmd.action === "snapshot" || cmd.action === "screenshot") {
			const image = cmd.action === "screenshot" ? encodeImage(layout.width, layout.height, reply.rgba) : undefined;
			const saved = save(dir, layout, image);
			if (before) return { ...report, ...saved, comparison: { before: before.at, after: saved.at, ...compare(before.layout, layout) } };
			return { ...report, ...saved, ...(inline && image && { pngBase64: image.toString("base64") }) };
		}
		return { ...report, ...(cmd.action === "device" && { device: cmd.name }), nodes: layout.nodes };
	});
}

function summarize(layout) {
	const { width, height, truncated, nodes } = layout;
	return { source: "studio-dock", width, height, truncated, count: nodes.length, ...audit(layout) };
}

function save(dir, layout, image) {
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const file = (name) => join(dir, name);
	const metadata = { at: new Date().toISOString(), image: !!image, layout };
	const next = file(randomUUID());
	try {
		const data = JSON.stringify(metadata);
		if (Buffer.byteLength(data) > limits.maxResponseBytes) throw new Error(errors.ERR_TOO_LARGE);
		writeFileSync(next, data, { flag: "wx", mode: 0o600 });
		if (image) writeFileSync(next + ".png", image, { flag: "wx", mode: 0o600 });
		for (const ext of [".json", ".png"]) {
			const current = file("current" + ext);
			const previous = file("previous" + ext);
			if (existsSync(current)) renameSync(current, previous);
			else rmSync(previous, { force: true });
		}
		if (image) renameSync(next + ".png", file("current.png"));
		renameSync(next, file("current.json"));
	} finally {
		rmSync(next, { force: true });
		rmSync(next + ".png", { force: true });
	}
	return { at: metadata.at, snapshot: file("current.json"),
		...(image && { imageSource: "studio-viewport-mirror", png: file("current.png") }) };
}

function readSaved(dir, name) {
	const path = join(dir, name + ".json");
	const info = lstatSync(path, { throwIfNoEntry: false });
	if (!info?.isFile() || info.size > limits.maxResponseBytes) throw new Error(name === "previous"
		? "Take two agent snapshots or screenshots first." : "Take an agent snapshot or screenshot first.");
	const saved = JSON.parse(readFileSync(path, "utf8"));
	if (typeof saved.at !== "string" || saved.at.length > 32) throw new Error("Invalid saved timestamp.");
	return { layout: validateLayout(saved.layout), at: saved.at, png: saved.image ? join(dir, name + ".png") : undefined };
}

function compareSaved(dir) {
	const before = readSaved(dir, "previous"), after = readSaved(dir, "current");
	return { source: "saved-studio-layouts", before: before.at, after: after.at,
		images: [before.png, after.png], ...compare(before.layout, after.layout) };
}
