// The same commands serve local agents with shell access and the stdio MCP adapter.
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exchange } from "./agent-bridge.mjs";
import { encodeImage } from "./agent-image.mjs";
import { audit, compare, validateLayout } from "./agent-report.mjs";

export const agentKeys = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "Tab", "Return", "Escape", "Space", "Backspace", "Delete",
	"Left", "Right", "Up", "Down", "Home", "End", "PageUp", "PageDown"];
// Even if every byte needs JSON escaping, the ticketed command must fit in 256 bytes.
export const maxTextBytes = 80;

const errors = {
	ERR_CHANGED: "Preview changed or is still loading. Wait for the dock to settle and retry.",
	ERR_BOUNDS: "Keep both coordinates inside the dock. Scroll steps must be nonzero and between -10 and 10.",
	ERR_INPUT: "Studio could not send test input to the preview window.",
	ERR_FOCUS: "Focus an editable text box in the preview first.",
	ERR_CAPTURE_PERMISSION: "Allow screenshot capture in Studio, then retry.",
	ERR_CAPTURE_SIZE: "Shrink the dock below the viewport dimensions and two million pixels.",
	ERR_CAPTURE_GUARD: "Studio did not capture the full preview boundary. No screenshot was saved.",
	ERR_CAPTURE_UNAVAILABLE: "Studio viewport capture unavailable. Check Studio permissions or use agent inspect.",
	ERR_TOO_LARGE: "The preview exceeded the inspection budget. Preview a smaller component.",
};

export function parseAction(args) {
	const [action, value] = args;
	if (args.length === 1 && ["inspect", "snapshot", "audit", "compare", "screenshot"].includes(action)) return { action };
	if (args.length === 2 && action === "key" && agentKeys.includes(value)) return { action, key: value };
	if (args.length === 2 && action === "text" && validText(value)) return { action, text: value };
	const [, x, y, toX, toY] = args;
	const coordinate = (n) => typeof n === "string" && /^\d{1,5}$/.test(n) && Number(n) < 16384;
	if (coordinate(x) && coordinate(y)) {
		const point = { action, x: Number(x), y: Number(y) };
		if (args.length === 3 && ["hover", "click"].includes(action)) return point;
		if (args.length === 4 && action === "scroll") {
			const wheel = args[3];
			if (typeof wheel === "string" && /^-?([1-9]|10)$/.test(wheel)) return { ...point, wheel: Number(wheel) };
		}
		if (args.length === 5 && action === "drag" && coordinate(toX) && coordinate(toY)) {
			return { ...point, toX: Number(toX), toY: Number(toY) };
		}
	}
	throw new Error("Usage: hula agent setup [--print] | inspect | audit | snapshot | screenshot | compare | hover x y | click x y | scroll x y steps | drag x y toX toY | key KeyCodeName | text \"value\" | mcp");
}

export function validText(value) {
	return typeof value === "string" && value.length > 0 && value.length <= maxTextBytes &&
		Buffer.byteLength(value) <= maxTextBytes && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);
}

export async function runAgent(cwd, args, request = exchange, inline = false) {
	const cmd = parseAction(args);
	const dir = join(cwd, "node_modules", ".cache", "hula", "evidence");
	if (cmd.action === "compare") return compareSaved(dir);
	const operation = ["audit", "snapshot"].includes(cmd.action) ? { action: "inspect" } : cmd;
	const reply = await request(cwd, operation);
	if (reply?.error) throw new Error(Object.hasOwn(errors, reply.error) ? errors[reply.error] : "Studio rejected the request.");
	const layout = validateLayout(reply);
	const { width, height, truncated, nodes } = layout;
	const report = { source: "studio-dock", width, height, truncated, count: nodes.length, ...audit(layout) };
	if (cmd.action === "audit") return report;
	if (cmd.action === "snapshot" || cmd.action === "screenshot") {
		const image = cmd.action === "screenshot" ? encodeImage(width, height, reply.rgba) : undefined;
		return { ...report, ...save(dir, layout, image), ...(inline && image && { pngBase64: image.toString("base64") }) };
	}
	return { ...report, nodes };
}

function save(dir, layout, image) {
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const file = (name) => join(dir, name);
	const metadata = { at: new Date().toISOString(), image: !!image, layout };
	const next = file(randomUUID());
	try {
		writeFileSync(next, JSON.stringify(metadata), { flag: "wx", mode: 0o600 });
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

function compareSaved(dir) {
	function read(name) {
		const path = join(dir, name + ".json");
		const info = lstatSync(path, { throwIfNoEntry: false });
		if (!info?.isFile() || info.size > 4 * 1024 * 1024) throw new Error("Take two agent snapshots or screenshots first.");
		const saved = JSON.parse(readFileSync(path, "utf8"));
		if (typeof saved.at !== "string" || saved.at.length > 32) throw new Error("Invalid saved timestamp.");
		return { layout: validateLayout(saved.layout), at: saved.at, png: saved.image ? join(dir, name + ".png") : undefined };
	}
	const before = read("previous"), after = read("current");
	return { source: "saved-studio-layouts", before: before.at, after: after.at,
		images: [before.png, after.png], ...compare(before.layout, after.layout) };
}
