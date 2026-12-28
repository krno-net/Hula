// Project-scoped MCP server over stdio. No paths, URLs or project IDs from the caller.
import { once } from "node:events";
import { runCommand } from "./agent.mjs";
import { actions, descriptions, fields, parseCommand } from "../protocol.mjs";

// Hints for clients that ask before a tool changes something. Input can run any app code.
const readOnly = { readOnlyHint: true, openWorldHint: false };
const resize = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const evidence = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };
const appInput = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };
const hints = {
	inspect: readOnly, audit: readOnly, compare: readOnly,
	device: resize, "audit-devices": resize,
	snapshot: evidence, screenshot: evidence, verify: evidence, record: evidence,
};
const toolActions = new Map();
const tools = Object.entries(actions).map(([action, required]) => {
	const name = "studio_" + action.replaceAll("-", "_");
	toolActions.set(name, action);
	const properties = Object.fromEntries(required.map((field) => [field, fields[field]]));
	return { name, description: descriptions[action], annotations: hints[action] ?? appInput,
		inputSchema: { type: "object", properties, required, additionalProperties: false } };
});

export async function respond(req, cwd, version, run = runCommand) {
	const { id, method, params } = req;
	const base = { jsonrpc: "2.0", id };
	if (method === "initialize") return { ...base, result: {
		protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "hula-studio", version },
	} };
	if (method === "ping") return { ...base, result: {} };
	if (method === "tools/list") return { ...base, result: { tools } };
	if (method !== "tools/call") return { ...base, error: { code: -32601, message: "Unknown method" } };
	const action = toolActions.get(params?.name);
	const command = parseCommand(action, params?.arguments === undefined ? {} : params.arguments);
	if (!command) return { ...base, error: { code: -32602, message: "Invalid tool or arguments" } };
	try {
		const { pngBase64, ...report } = await run(cwd, command, undefined, true);
		const content = [{ type: "text", text: JSON.stringify(report) }];
		if (pngBase64) content.push({ type: "image", data: pngBase64, mimeType: "image/png" });
		return { ...base, result: { content } };
	} catch (error) {
		return { ...base, result: { isError: true, content: [{ type: "text", text: error.message }] } };
	}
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
