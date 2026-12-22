// Project-scoped MCP server over stdio. No paths, URLs or project IDs from the caller.
import { once } from "node:events";
import { devices, recordModes } from "./agent-flows.mjs";
import { agentKeys, maxTextBytes, runAgent, validText } from "./agent.mjs";

const descriptions = {
	inspect: "Read live Studio dock positions, dimensions, text, colors, fonts, clipping and targets in pixels.",
	audit: "Check Studio layout for clipped or overlapping content, small text and contrast risks.",
	snapshot: "Save a live Studio layout for comparison. No pixels.",
	screenshot: "Save layout and return a PNG of a temporary Studio viewport mirror of the preview.",
	compare: "Compare the last two saved layouts. Anonymous nodes use tree order.",
	verify: "Save a fresh Studio snapshot and compare it with the most recent saved layout.",
	record: "Start a new local recording (replaces the last one), stop, check status or clear. Records agent pointer and key commands only, up to 32 actions or 10 minutes. Never records text commands.",
	replay: "Repeat a stopped local recording in order. Can trigger app actions. Returns the last layout.",
	device: "Switch the Studio preview to a device preset and inspect the resulting layout.",
	audit_devices: "Audit fit, mobile, tablet and desktop layouts and restore the original preset.",
	hover: "Move test pointer to x,y inside the preview dock, then inspect.",
	click: "Send a left click to x,y inside the preview dock, then inspect. Can trigger app actions.",
	scroll: "Scroll at x,y inside the preview dock, then inspect. Negative wheel scrolls down.",
	drag: "Drag the left button from x,y to toX,toY inside the preview dock, then inspect.",
	key: "Press and release one listed KeyCode in the preview dock, then inspect.",
	text: `Type 1 to ${maxTextBytes} UTF-8 bytes of single-line test text into the focused editable preview box, then inspect.`,
};
const pixel = { type: "integer", minimum: 0, maximum: 16383 };
const tools = Object.entries(descriptions).map(([action, description]) => {
	const properties = ["click", "hover", "scroll", "drag"].includes(action) ? { x: pixel, y: pixel } : {};
	if (action === "scroll") properties.wheel = { type: "integer", minimum: -10, maximum: 10, not: { const: 0 } };
	if (action === "drag") Object.assign(properties, { toX: pixel, toY: pixel });
	if (action === "key") properties.key = { type: "string", enum: agentKeys };
	if (action === "device") properties.name = { type: "string", enum: devices };
	if (action === "record") properties.mode = { type: "string", enum: recordModes };
	if (action === "text") properties.text = { type: "string", minLength: 1, maxLength: maxTextBytes };
	return { name: "studio_" + action, description,
		inputSchema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false } };
});

export async function respond(req, cwd, version, run = runAgent) {
	const { id, method, params } = req;
	const base = { jsonrpc: "2.0", id };
	if (method === "initialize") return { ...base, result: {
		protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "hula-studio", version },
	} };
	if (method === "ping") return { ...base, result: {} };
	if (method === "tools/list") return { ...base, result: { tools } };
	if (method !== "tools/call") return { ...base, error: { code: -32601, message: "Unknown method" } };
	const tool = tools.find((t) => t.name === params?.name);
	const args = params?.arguments === undefined ? {} : params.arguments;
	if (!tool || !args || typeof args !== "object" || Array.isArray(args) ||
		Object.keys(args).length !== tool.inputSchema.required.length ||
		!tool.inputSchema.required.every((k) => Object.hasOwn(args, k) && validArgument(tool.inputSchema.properties[k], args[k]))) {
		return { ...base, error: { code: -32602, message: "Invalid tool or arguments" } };
	}
	try {
		const action = tool.name.slice("studio_".length).replaceAll("_", "-");
		const values = tool.inputSchema.required.map((key) => String(args[key]));
		const { pngBase64, ...report } = await run(cwd, [action, ...values], undefined, true);
		const content = [{ type: "text", text: JSON.stringify(report) }];
		if (pngBase64) content.push({ type: "image", data: pngBase64, mimeType: "image/png" });
		return { ...base, result: { content } };
	} catch (error) {
		return { ...base, result: { isError: true, content: [{ type: "text", text: error.message }] } };
	}
}

function validArgument(schema, value) {
	if (schema.enum) return schema.enum.includes(value);
	if (schema.type === "string") return validText(value);
	return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum && value !== schema.not?.const;
}

export async function serve(cwd, version) {
	let pending = "";
	for await (const chunk of process.stdin.setEncoding("utf8")) {
		pending += chunk;
		let end;
		while ((end = pending.indexOf("\n")) >= 0) {
			const line = pending.slice(0, end);
			pending = pending.slice(end + 1);
			if (line.length > 65536) throw new Error("Oversized MCP message");
			let req;
			try { req = JSON.parse(line); } catch { continue; }
			if (req?.id === undefined) continue;
			const response = await respond(req, cwd, version);
			if (!process.stdout.write(JSON.stringify(response) + "\n")) await once(process.stdout, "drain");
		}
		if (pending.length > 65536) throw new Error("Oversized MCP message");
	}
}
