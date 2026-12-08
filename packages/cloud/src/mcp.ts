#!/usr/bin/env bun
// Hula Cloud MCP Server (stdio JSON-RPC 2.0).
// Connects any MCP-compatible client to your Hula Cloud Compile + CDN API.
// Env: HULA_CLOUD_URL (default http://127.0.0.1:4180), HULA_CLOUD_TOKEN (optional Bearer token).

import readline from "node:readline";

const BASE_URL = (process.env.HULA_CLOUD_URL ?? "http://127.0.0.1:4180").replace(/\/+$/, "");
const TOKEN = process.env.HULA_CLOUD_TOKEN;

const TOOLS = [
	{
		name: "create_project",
		description: "Create a new Hula project on Hula Cloud (module library by default for loadstring/hot-reload).",
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Project slug (a-z, 0-9, -, _). Auto-generated if omitted." },
				module: { type: "boolean", description: "Scaffold as a Rayfield-style module library (default true)." },
			},
		},
	},
	{
		name: "list_projects",
		description: "List all projects on Hula Cloud and their current build versions.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "list_files",
		description: "List all source files inside a Hula Cloud project.",
		inputSchema: {
			type: "object",
			properties: { projectId: { type: "string" } },
			required: ["projectId"],
		},
	},
	{
		name: "read_file",
		description: "Read a source file (e.g. src/shared/index.tsx) from a Hula Cloud project.",
		inputSchema: {
			type: "object",
			properties: {
				projectId: { type: "string" },
				path: { type: "string" },
			},
			required: ["projectId", "path"],
		},
	},
	{
		name: "write_file",
		description: "Create or update a file in a Hula Cloud project, optionally compiling & publishing to CDN immediately.",
		inputSchema: {
			type: "object",
			properties: {
				projectId: { type: "string" },
				path: { type: "string" },
				content: { type: "string" },
				compile: { type: "boolean", description: "Compile and publish to CDN immediately (default true)." },
			},
			required: ["projectId", "path", "content"],
		},
	},
	{
		name: "compile_project",
		description: "Compile a Hula Cloud project to a single-file Luau bundle and publish it to the hot-reload CDN.",
		inputSchema: {
			type: "object",
			properties: { projectId: { type: "string" } },
			required: ["projectId"],
		},
	},
	{
		name: "get_loader_script",
		description: "Return the one-line Roblox loadstring snippet that hot-reloads this project live.",
		inputSchema: {
			type: "object",
			properties: { projectId: { type: "string" } },
			required: ["projectId"],
		},
	},
	{
		name: "set_cursor",
		description: "Show or move an AI agent cursor & dashed component highlight inside the running Roblox app.",
		inputSchema: {
			type: "object",
			properties: {
				projectId: { type: "string" },
				agentId: { type: "string", description: "Stable agent id (e.g. gemini, lead, planner)." },
				name: { type: "string", description: "Display label on the pill and cursor." },
				color: { type: "string", description: "Optional hex color (e.g. #3b82f6)." },
				state: { type: "string", enum: ["looking", "editing", "loading", "done", "idle"] },
				status: { type: "string", description: "Short action text (e.g. Inspecting Card, Editing...)." },
				target: { type: "string", description: "Target element id / data-component / data-hula-id." },
				x: { type: "number", description: "Optional normalized viewport X (0..1)." },
				y: { type: "number", description: "Optional normalized viewport Y (0..1)." },
				cursor: { type: "boolean", description: "Show gliding cursor pointer (default true)." },
				ttlMs: { type: "number", description: "Auto-fade timeout in ms (default 20000)." },
			},
			required: ["projectId", "agentId", "name"],
		},
	},
	{
		name: "clear_cursor",
		description: "Clear an AI agent's cursor and highlight (or all agents if agentId is omitted).",
		inputSchema: {
			type: "object",
			properties: {
				projectId: { type: "string" },
				agentId: { type: "string" },
			},
			required: ["projectId"],
		},
	},
	{
		name: "screenshot_project",
		description: "Render a Hula project through the headless Roblox UI emulator + Chromium, returning a PNG screenshot and layout/overflow audit so you can visually inspect what you built.",
		inputSchema: {
			type: "object",
			properties: {
				projectId: { type: "string" },
				width: { type: "number", description: "Viewport width in px (default 1000)." },
				height: { type: "number", description: "Viewport height in px (default 640)." },
			},
			required: ["projectId"],
		},
	},
	{
		name: "inspect_live_ui",
		description: "Read the latest real Roblox runtime layout & TextFits telemetry snapshot reported by the running hot-reload client.",
		inputSchema: {
			type: "object",
			properties: { projectId: { type: "string" } },
			required: ["projectId"],
		},
	},
];

async function api(method: string, route: string, body?: unknown) {
	const headers: Record<string, string> = {};
	if (body !== undefined) headers["Content-Type"] = "application/json";
	if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
	const res = await fetch(`${BASE_URL}${route}`, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined,
	});
	return res.json();
}

async function callTool(name: string, args: Record<string, unknown>) {
	switch (name) {
		case "create_project":
			return api("POST", "/api/projects", { id: args.id, module: args.module ?? true });
		case "list_projects":
			return api("GET", "/api/projects");
		case "list_files":
			return api("GET", `/api/projects/${encodeURIComponent(String(args.projectId))}/files`);
		case "read_file":
			return api(
				"GET",
				`/api/projects/${encodeURIComponent(String(args.projectId))}/files/${String(args.path)}`,
			);
		case "write_file":
			return api(
				"PUT",
				`/api/projects/${encodeURIComponent(String(args.projectId))}/files/${String(args.path)}`,
				{ content: String(args.content ?? ""), compile: args.compile !== false },
			);
		case "compile_project":
			return api("POST", `/api/projects/${encodeURIComponent(String(args.projectId))}/compile`);
		case "get_loader_script": {
			const id = encodeURIComponent(String(args.projectId));
			return {
				ok: true,
				loaderUrl: `${BASE_URL}/loader.luau?id=${id}`,
				snippet: `loadstring(game:HttpGet("${BASE_URL}/loader.luau?id=${id}"))()`,
			};
		}
		case "set_cursor":
			return api("POST", `/api/projects/${encodeURIComponent(String(args.projectId))}/presence`, {
				agentId: String(args.agentId),
				name: String(args.name),
				color: args.color !== undefined ? String(args.color) : undefined,
				state: args.state !== undefined ? String(args.state) : undefined,
				status: args.status !== undefined ? String(args.status) : undefined,
				target: args.target !== undefined ? String(args.target) : undefined,
				x: typeof args.x === "number" ? args.x : undefined,
				y: typeof args.y === "number" ? args.y : undefined,
				cursor: typeof args.cursor === "boolean" ? args.cursor : undefined,
				ttlMs: typeof args.ttlMs === "number" ? args.ttlMs : undefined,
			});
		case "clear_cursor": {
			const pid = encodeURIComponent(String(args.projectId));
			const route = args.agentId
				? `/api/projects/${pid}/presence/${encodeURIComponent(String(args.agentId))}`
				: `/api/projects/${pid}/presence`;
			return api("DELETE", route);
		}
		case "screenshot_project": {
			const pid = encodeURIComponent(String(args.projectId));
			const w = typeof args.width === "number" ? args.width : 1000;
			const h = typeof args.height === "number" ? args.height : 640;
			return api("GET", `/api/projects/${pid}/screenshot?w=${w}&h=${h}&inline=1`);
		}
		case "inspect_live_ui": {
			const pid = encodeURIComponent(String(args.projectId));
			return api("GET", `/api/projects/${pid}/snapshot`);
		}
		default:
			throw new Error(`Unknown tool: ${name}`);
	}
}

function send(msg: Record<string, unknown>) {
	process.stdout.write(JSON.stringify(msg) + "\n");
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", async (line) => {
	if (!line.trim()) return;
	let req: { id?: unknown; method?: string; params?: Record<string, unknown> };
	try {
		req = JSON.parse(line);
	} catch {
		return;
	}
	if (req.id === undefined) return; // notification (e.g. notifications/initialized)

	try {
		if (req.method === "initialize") {
			send({
				jsonrpc: "2.0",
				id: req.id,
				result: {
					protocolVersion: "2024-11-05",
					capabilities: { tools: {} },
					serverInfo: { name: "hula-cloud-mcp", version: "0.1.0" },
				},
			});
			return;
		}
		if (req.method === "tools/list") {
			send({ jsonrpc: "2.0", id: req.id, result: { tools: TOOLS } });
			return;
		}
		if (req.method === "tools/call") {
			const name = String(req.params?.name ?? "");
			const toolArgs = (req.params?.arguments ?? {}) as Record<string, unknown>;
			const data = (await callTool(name, toolArgs)) as Record<string, unknown>;
			if (name === "screenshot_project" && typeof data?.pngBase64 === "string") {
				const { pngBase64, ...meta } = data;
				send({
					jsonrpc: "2.0",
					id: req.id,
					result: {
						content: [
							{ type: "text", text: JSON.stringify(meta, null, 2) },
							{ type: "image", data: pngBase64, mimeType: "image/png" },
						],
					},
				});
				return;
			}
			send({
				jsonrpc: "2.0",
				id: req.id,
				result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] },
			});
			return;
		}
		send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `Method not found: ${req.method}` } });
	} catch (err) {
		send({
			jsonrpc: "2.0",
			id: req.id,
			error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
		});
	}
});
