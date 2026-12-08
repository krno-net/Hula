// Live Roblox Studio MCP test runner for Hula.
// Connects to ~/.local/bin/roblox-studio-mcp (stdio JSON-RPC 2.0), starts Play, inspects PlayerGui for
// runaway AutomaticSize blowups / runtime errors / FPS on Components & Stress Test pages, then stops Play.
// Run with: pnpm test:studio
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const MCP_BIN = process.env.ROBLOX_STUDIO_MCP ?? path.join(os.homedir(), ".local/bin/roblox-studio-mcp");

class McpClient {
	constructor(bin) {
		this.proc = spawn(bin, [], { stdio: ["pipe", "pipe", "pipe"] });
		this.nextId = 1;
		this.pending = new Map();
		this.rl = readline.createInterface({ input: this.proc.stdout });
		this.rl.on("line", (line) => {
			if (!line.trim()) return;
			try {
				const msg = JSON.parse(line);
				if (msg.id !== undefined && this.pending.has(msg.id)) {
					const { resolve, reject } = this.pending.get(msg.id);
					this.pending.delete(msg.id);
					if (msg.error) reject(new Error(JSON.stringify(msg.error)));
					else resolve(msg.result);
				}
			} catch {
				// Ignore non-JSON log lines
			}
		});
		this.proc.stderr.on("data", (d) => process.stderr.write(`[mcp] ${d}`));
	}

	request(method, params = {}, timeoutMs = 12000) {
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				if (this.pending.delete(id)) reject(new Error(`MCP timeout (${timeoutMs}ms) on ${method}`));
			}, timeoutMs);
			this.pending.set(id, {
				resolve: (v) => {
					clearTimeout(timer);
					resolve(v);
				},
				reject: (e) => {
					clearTimeout(timer);
					reject(e);
				},
			});
			this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
		});
	}

	notify(method, params = {}) {
		this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
	}

	async close() {
		this.rl.close();
		this.proc.kill();
	}
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const AUDIT_LUAU = `
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local HttpService = game:GetService("HttpService")
local pg = Players.LocalPlayer:WaitForChild("PlayerGui", 10)
task.wait(1.5)

local function audit(pageName)
	Players.LocalPlayer:SetAttribute("HulaPage", pageName)
	task.wait(1.0)
	local total, blowups, maxW, maxH = 0, {}, 0, 0
	for _, d in ipairs(pg:GetDescendants()) do
		if d:IsA("GuiObject") and d.Visible then
			total += 1
			local s = d.AbsoluteSize
			if s.X > maxW then maxW = s.X end
			if s.Y > maxH then maxH = s.Y end
			if s.X > 3500 then
				table.insert(blowups, d:GetFullName() .. " (" .. math.round(s.X) .. "x" .. math.round(s.Y) .. ")")
			end
		end
	end
	local frames, t0 = 0, os.clock()
	local conn = RunService.RenderStepped:Connect(function() frames += 1 end)
	task.wait(1.0)
	conn:Disconnect()
	local fps = math.round(frames / (os.clock() - t0))
	return { page = pageName, guiObjects = total, fps = fps, maxW = math.round(maxW), maxH = math.round(maxH), blowups = blowups }
end

return HttpService:JSONEncode({ audit("components"), audit("stress") })
`;

async function main() {
	console.log(`Connecting to Studio MCP: ${MCP_BIN}`);
	const client = new McpClient(MCP_BIN);
	try {
		await client.request("initialize", {
			protocolVersion: "2024-11-05",
			capabilities: {},
			clientInfo: { name: "hula-studio-test", version: "1.0.0" },
		});
		client.notify("notifications/initialized");
		// README: wait ~4s after handshake before first call so Studio finishes connecting.
		console.log("Waiting 4s for Studio handshake...");
		await wait(4000);

		const { tools } = await client.request("tools/list");
		const byName = new Map(tools.map((t) => [t.name, t]));
		const execTool = byName.get("execute_luau");
		if (!execTool) throw new Error(`execute_luau not found in MCP tools: ${tools.map((t) => t.name).join(", ")}`);

		const codeField = Object.keys(execTool.inputSchema?.properties ?? {}).find((k) =>
			["code", "script", "command", "source", "luau"].includes(k),
		) ?? "code";
		const dmProp = execTool.inputSchema?.properties?.datamodel_type;
		const dmValue = dmProp?.enum?.find((v) => String(v).toLowerCase().includes("client")) ?? "client";

		if (byName.has("start_stop_play")) {
			console.log("Starting Play via start_stop_play...");
			await client.request("tools/call", { name: "start_stop_play", arguments: { mode: "start_play" } });
			await wait(3000);
		}

		console.log(`Running live PlayerGui & FPS audit (execute_luau.${codeField}, datamodel_type=${dmValue})...`);
		const res = await client.request("tools/call", {
			name: "execute_luau",
			arguments: { [codeField]: AUDIT_LUAU, datamodel_type: dmValue },
		});
		console.log("Audit result:", JSON.stringify(res, null, 2));

		if (byName.has("get_console_output")) {
			const out = await client.request("tools/call", { name: "get_console_output", arguments: {} });
			console.log("Console output:", JSON.stringify(out, null, 2));
		}

		if (byName.has("start_stop_play")) {
			await client.request("tools/call", { name: "start_stop_play", arguments: { mode: "stop" } });
		}
	} finally {
		await client.close();
	}
}

main().catch((err) => {
	console.error("Studio MCP test failed:", err.message);
	process.exit(1);
});
