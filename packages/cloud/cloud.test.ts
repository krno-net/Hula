// End-to-end integration test for @hula/cloud:
// Boots the Compile + CDN API, connects the MCP server over stdio JSON-RPC 2.0,
// creates a project, edits a file + compiles, verifies /version changes, /latest.luau bundle, and /loader.luau.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { startCloudServer } from "./src/server";

const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "hula-cloud-test-"));
let cloud: ReturnType<typeof startCloudServer>;

class StdioMcp {
	proc: ReturnType<typeof spawn>;
	nextId = 1;
	pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

	constructor(cloudUrl: string) {
		this.proc = spawn("bun", [path.join(import.meta.dir, "src/mcp.ts")], {
			stdio: ["pipe", "pipe", "pipe"],
			env: { ...process.env, HULA_CLOUD_URL: cloudUrl },
		});
		const rl = readline.createInterface({ input: this.proc.stdout! });
		rl.on("line", (line) => {
			if (!line.trim()) return;
			const msg = JSON.parse(line) as { id?: number; result?: unknown; error?: { message?: string } };
			if (msg.id !== undefined && this.pending.has(msg.id)) {
				const { resolve, reject } = this.pending.get(msg.id)!;
				this.pending.delete(msg.id);
				if (msg.error) reject(new Error(msg.error.message ?? "MCP error"));
				else resolve(msg.result);
			}
		});
	}

	request(method: string, params: Record<string, unknown> = {}) {
		const id = this.nextId++;
		return new Promise<unknown>((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.proc.stdin!.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
		});
	}

	async callTool(name: string, args: Record<string, unknown> = {}) {
		const res = (await this.request("tools/call", { name, arguments: args })) as {
			content: Array<{ text: string }>;
		};
		return JSON.parse(res.content[0].text) as Record<string, unknown>;
	}

	close() {
		this.proc.kill();
	}
}

beforeAll(() => {
	cloud = startCloudServer({ port: 0, dataDir: tmpData });
});

afterAll(() => {
	cloud.stop();
	fs.rmSync(tmpData, { recursive: true, force: true });
});

describe("@hula/cloud end-to-end (API + CDN + Hot-Reload Loader + MCP)", () => {
	test("MCP creates project, edits & compiles to CDN, bumps /version, and serves hot-reload loader", async () => {
		const mcp = new StdioMcp(cloud.url);
		try {
			await mcp.request("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } });
			const listed = (await mcp.request("tools/list")) as { tools: Array<{ name: string }> };
			expect(listed.tools.map((t) => t.name)).toContain("write_file");
			expect(listed.tools.map((t) => t.name)).toContain("get_loader_script");

			// 1. Create module project via MCP
			const created = await mcp.callTool("create_project", { id: "demo-hub", module: true });
			expect(created.ok).toBe(true);
			expect(created.id).toBe("demo-hub");

			// 2. Initial compile
			const build1 = await mcp.callTool("compile_project", { projectId: "demo-hub" });
			if (!build1.ok) console.error("build1 diagnostics:", build1.diagnostics);
			expect(build1.ok).toBe(true);
			const ver1 = await (await fetch(`${cloud.url}/p/demo-hub/version`)).text();
			expect(ver1).toBe(String(build1.version));

			// 3. Read, edit, and auto-compile via MCP write_file
			const fileRes = await mcp.callTool("read_file", { projectId: "demo-hub", path: "src/shared/index.tsx" });
			expect(fileRes.ok).toBe(true);
			const updatedSource =
				String(fileRes.content) + '\nexport function GetBanner(): string { return "HULA_CLOUD_LIVE_V2"; }\n';
			const writeRes = await mcp.callTool("write_file", {
				projectId: "demo-hub",
				path: "src/shared/index.tsx",
				content: updatedSource,
				compile: true,
			});
			expect(writeRes.ok).toBe(true);
			const build2 = writeRes.build as Record<string, unknown>;
			expect(build2.ok).toBe(true);

			// 4. Verify /version bumped and /latest.luau contains our edited export
			const ver2 = await (await fetch(`${cloud.url}/p/demo-hub/version`)).text();
			expect(ver2).not.toBe(ver1);
			const bundle = await (await fetch(`${cloud.url}/p/demo-hub/latest.luau`)).text();
			expect(bundle).toContain("HULA_CLOUD_LIVE_V2");
			expect(bundle).toContain("return __require(__NODES[");

			// 5. Verify /loader.luau and MCP get_loader_script
			const loaderInfo = await mcp.callTool("get_loader_script", { projectId: "demo-hub" });
			expect(String(loaderInfo.snippet)).toContain("/loader.luau?id=demo-hub");
			const loaderSrc = await (await fetch(`${cloud.url}/loader.luau?id=demo-hub`)).text();
			expect(loaderSrc).toContain('PROJECT_ID = "demo-hub"');
			expect(loaderSrc).toContain("/p/\" .. PROJECT_ID .. \"/version");
			expect(loaderSrc).toContain("/p/\" .. PROJECT_ID .. \"/presence");

			// 6. Verify live AI cursor & highlight presence via MCP set_cursor / clear_cursor
			const setCur = await mcp.callTool("set_cursor", {
				projectId: "demo-hub",
				agentId: "gemini",
				name: "Gemini",
				state: "editing",
				status: "Editing Card",
				target: "sessions-card",
			});
			expect(setCur.ok).toBe(true);
			const pres1 = (await (await fetch(`${cloud.url}/p/demo-hub/presence`)).json()) as {
				rev: number;
				agents: Array<{ agentId: string; target?: string; state?: string }>;
			};
			expect(pres1.rev).toBeGreaterThan(0);
			expect(pres1.agents.length).toBe(1);
			expect(pres1.agents[0].agentId).toBe("gemini");
			expect(pres1.agents[0].target).toBe("sessions-card");
			expect(pres1.agents[0].state).toBe("editing");

			const clrCur = await mcp.callTool("clear_cursor", { projectId: "demo-hub", agentId: "gemini" });
			expect(clrCur.ok).toBe(true);
			const pres2 = (await (await fetch(`${cloud.url}/p/demo-hub/presence`)).json()) as {
				rev: number;
				agents: unknown[];
			};
			expect(pres2.agents.length).toBe(0);
		} finally {
			mcp.close();
		}
	});
});
