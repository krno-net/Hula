// End-to-end integration test for @hula/cloud:
// Boots the Compile + CDN API, connects the MCP server over stdio JSON-RPC 2.0,
// creates a project, edits a file + compiles, verifies /version changes, /latest.luau bundle, and /loader.luau.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { readBoundedText } from "./src/context";
import { startCloudServer } from "./src/server";

const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "hula-cloud-test-"));
const TEST_TOKEN = "hula-test-token-7a9c3e2b1d";
let cloud: ReturnType<typeof startCloudServer>;

class StdioMcp {
	proc: ReturnType<typeof spawn>;
	nextId = 1;
	pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

	constructor(cloudUrl: string, token: string) {
		this.proc = spawn("bun", [path.join(import.meta.dir, "src/mcp.ts")], {
			stdio: ["pipe", "pipe", "pipe"],
			env: { ...process.env, HULA_CLOUD_URL: cloudUrl, HULA_CLOUD_TOKEN: token },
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
	cloud = startCloudServer({ port: 0, dataDir: tmpData, authToken: TEST_TOKEN });
});

afterAll(() => {
	cloud.stop();
	fs.rmSync(tmpData, { recursive: true, force: true });
});

describe("@hula/cloud end-to-end (API + CDN + Hot-Reload Loader + MCP)", () => {
	test("a public HTTPS proxy requires auth and provides the only origin for loader links", async () => {
		const previousOrigin = process.env.HULA_CLOUD_PUBLIC_URL;
		const opts = { port: 0, dataDir: tmpData, authToken: TEST_TOKEN };
		try {
			process.env.HULA_CLOUD_PUBLIC_URL = "http://localhost";
			expect(() => startCloudServer(opts)).toThrow("ERR_INVALID_PUBLIC_ORIGIN");
			const origin = "https://cloud.example.com";
			process.env.HULA_CLOUD_PUBLIC_URL = origin;
			expect(() => startCloudServer({ ...opts, insecureLocal: true })).toThrow("ERR_INVALID_PUBLIC_ORIGIN");
			const proxy = startCloudServer(opts);
			try {
				const upstream = `http://127.0.0.1:${proxy.server.port}`;
				const headers = { host: "cloud.example.com", "x-forwarded-proto": "https" };
				const get = (route: string, values: Record<string, string> = headers) =>
					fetch(upstream + route, { headers: values, signal: AbortSignal.timeout(2000) });
				expect(proxy.url).toBe(origin);
				expect((await get("/health", {})).status).toBe(403);
				expect((await get("/health", { ...headers, origin: "http://localhost:3000" })).status).toBe(403);
				expect((await get("/api/projects")).status).toBe(401);
				const loader = await (await get("/loader.luau?id=sample")).text();
				expect(loader).toContain(`local BASE_URL = "${origin}"`);
				expect(loader).not.toContain("127.0.0.1");
			} finally {
				proxy.stop();
			}
		} finally {
			if (previousOrigin === undefined) delete process.env.HULA_CLOUD_PUBLIC_URL;
			else process.env.HULA_CLOUD_PUBLIC_URL = previousOrigin;
		}
	});

	test("fails closed on startup without authToken or explicit insecureLocal", () => {
		const prevToken = process.env.HULA_CLOUD_TOKEN;
		const prevInsecure = process.env.HULA_CLOUD_INSECURE_LOCAL;
		delete process.env.HULA_CLOUD_TOKEN;
		delete process.env.HULA_CLOUD_INSECURE_LOCAL;
		try {
			expect(() => startCloudServer({ port: 0, dataDir: tmpData })).toThrow("ERR_AUTH_TOKEN_REQUIRED");
		} finally {
			if (prevToken !== undefined) process.env.HULA_CLOUD_TOKEN = prevToken;
			if (prevInsecure !== undefined) process.env.HULA_CLOUD_INSECURE_LOCAL = prevInsecure;
		}
	});

	test("fails closed when insecureLocal is enabled on a non-loopback hostname", () => {
		for (const badHost of ["0.0.0.0", "::", "192.168.1.10", "example.com"]) {
			expect(() =>
				startCloudServer({ port: 0, hostname: badHost, dataDir: tmpData, insecureLocal: true }),
			).toThrow("ERR_INSECURE_NON_LOOPBACK");
		}
		const localOnly = startCloudServer({ port: 0, hostname: "127.0.0.1", dataDir: tmpData, insecureLocal: true });
		try {
			expect(localOnly.url).toContain("http://127.0.0.1:");
		} finally {
			localOnly.stop();
		}
	});

	test("aborts oversized streaming PUT and Response bodies via getReader() without full buffering", async () => {
		const authHeaders = { Authorization: `Bearer ${TEST_TOKEN}`, "Content-Type": "application/json" };
		await fetch(`${cloud.url}/api/projects`, {
			method: "POST",
			headers: authHeaders,
			body: JSON.stringify({ id: "stream-test", module: true }),
		});

		const chunkBytes = new Uint8Array(64 * 1024).fill(97); // 64 KB of "a"
		let emitted = 0;
		const oversizedStream = new ReadableStream<Uint8Array>({
			pull(controller) {
				if (emitted === 0) {
					controller.enqueue(new TextEncoder().encode('{"content":"'));
					emitted++;
					return;
				}
				if (emitted <= 32) {
					controller.enqueue(chunkBytes);
					emitted++;
					return;
				}
				controller.enqueue(new TextEncoder().encode('"}'));
				controller.close();
			},
		});
		const streamRes = await fetch(`${cloud.url}/api/projects/stream-test/files/src/shared/stream-big.ts`, {
			method: "PUT",
			headers: authHeaders,
			body: oversizedStream,
		});
		expect(streamRes.status).toBe(413);
		expect(((await streamRes.json()) as { code: string }).code).toBe("ERR_PAYLOAD_TOO_LARGE");

		// Direct streaming Response cap check (same helper used by Iconify fetch)
		let pulled = 0;
		let cancelled = false;
		const respStream = new ReadableStream<Uint8Array>({
			pull(controller) {
				pulled++;
				controller.enqueue(new Uint8Array(4096).fill(65));
			},
			cancel() {
				cancelled = true;
			},
		});
		await expect(readBoundedText(new Response(respStream), 10 * 1024)).rejects.toThrow("ERR_PAYLOAD_TOO_LARGE");
		expect(cancelled).toBe(true);
		expect(pulled).toBeLessThanOrEqual(4);
	});

	test("rejects unauthenticated requests, wrong tokens, and untrusted CORS origins with opaque error codes", async () => {
		const unauthRes = await fetch(`${cloud.url}/api/projects`);
		expect(unauthRes.status).toBe(401);
		expect(unauthRes.headers.get("access-control-allow-origin")).toBeNull();
		const unauthJson = (await unauthRes.json()) as { ok: boolean; code: string; error: string };
		expect(unauthJson).toEqual({ ok: false, code: "ERR_UNAUTHORIZED", error: "ERR_UNAUTHORIZED" });

		const wrongRes = await fetch(`${cloud.url}/api/projects`, {
			headers: { Authorization: "Bearer wrong-token" },
		});
		expect(wrongRes.status).toBe(401);

		const badOriginRes = await fetch(`${cloud.url}/api/projects`, {
			headers: { Authorization: `Bearer ${TEST_TOKEN}`, Origin: "https://evil.example" },
		});
		expect(badOriginRes.status).toBe(403);
		expect(badOriginRes.headers.get("access-control-allow-origin")).toBeNull();
		const badOriginJson = (await badOriginRes.json()) as { ok: boolean; code: string };
		expect(badOriginJson.code).toBe("ERR_ORIGIN_DENIED");

		const loopbackRes = await fetch(`${cloud.url}/api/projects`, {
			headers: { Authorization: `Bearer ${TEST_TOKEN}`, Origin: "http://127.0.0.1:5173" },
		});
		expect(loopbackRes.status).toBe(200);
		expect(loopbackRes.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
	});

	test("rejects symlink escapes, node_modules/include writes, non-src writes, and oversized PUT bodies", async () => {
		const authHeaders = { Authorization: `Bearer ${TEST_TOKEN}`, "Content-Type": "application/json" };
		const createRes = await fetch(`${cloud.url}/api/projects`, {
			method: "POST",
			headers: authHeaders,
			body: JSON.stringify({ id: "sec-test", module: true }),
		});
		expect(createRes.status).toBe(200);

		const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "hula-cloud-outside-"));
		const projDir = path.join(tmpData, "sec-test");
		const escapeLink = path.join(projDir, "src", "escape-dir");
		const fileLink = path.join(projDir, "src", "escape-file.ts");
		fs.symlinkSync(outsideDir, escapeLink, "dir");
		fs.symlinkSync(path.join(outsideDir, "clobbered.txt"), fileLink, "file");

		try {
			const dirEscape = await fetch(`${cloud.url}/api/projects/sec-test/files/src/escape-dir/pwn.ts`, {
				method: "PUT",
				headers: authHeaders,
				body: JSON.stringify({ content: "evil" }),
			});
			expect(dirEscape.status).toBe(400);
			expect(((await dirEscape.json()) as { code: string }).code).toBe("ERR_INVALID_PATH");
			expect(fs.existsSync(path.join(outsideDir, "pwn.ts"))).toBe(false);

			const fileEscape = await fetch(`${cloud.url}/api/projects/sec-test/files/src/escape-file.ts`, {
				method: "PUT",
				headers: authHeaders,
				body: JSON.stringify({ content: "evil" }),
			});
			expect(fileEscape.status).toBe(400);
			expect(fs.existsSync(path.join(outsideDir, "clobbered.txt"))).toBe(false);

			for (const blockedPath of ["node_modules/evil.js", "include/evil.luau", "package.json", "hula.json", "src/../hula.json"]) {
				const res = await fetch(`${cloud.url}/api/projects/sec-test/files/${blockedPath}`, {
					method: "PUT",
					headers: authHeaders,
					body: JSON.stringify({ content: "blocked" }),
				});
				expect(res.status).toBe(400);
				expect(((await res.json()) as { code: string }).code).toBe("ERR_INVALID_PATH");
			}

			const oversized = await fetch(`${cloud.url}/api/projects/sec-test/files/src/shared/big.ts`, {
				method: "PUT",
				headers: authHeaders,
				body: JSON.stringify({ content: "a".repeat(600 * 1024) }),
			});
			expect(oversized.status).toBe(413);
			expect(((await oversized.json()) as { code: string }).code).toBe("ERR_PAYLOAD_TOO_LARGE");
		} finally {
			fs.rmSync(outsideDir, { recursive: true, force: true });
		}
	});

	test("MCP creates project, edits & compiles to CDN, bumps /version, and serves hot-reload loader", async () => {
		const mcp = new StdioMcp(cloud.url, TEST_TOKEN);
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

			// 7. Verify MCP tool errors return opaque ERR_MCP_TOOL_FAILED instead of raw error messages
			await expect(mcp.request("tools/call", { name: "nonexistent_tool", arguments: {} })).rejects.toThrow(
				"ERR_MCP_TOOL_FAILED",
			);
		} finally {
			mcp.close();
		}
	});

	test("supports HULA_CLOUD_TOKEN_FILE and fails closed on dual-set or invalid files", async () => {
		const prevToken = process.env.HULA_CLOUD_TOKEN;
		const prevFile = process.env.HULA_CLOUD_TOKEN_FILE;
		const tokenDir = fs.mkdtempSync(path.join(os.tmpdir(), "hula-token-file-"));
		const tokenPath = path.join(tokenDir, "token");
		fs.writeFileSync(tokenPath, "file-secret-token-12345\n", { mode: 0o600 });
		try {
			delete process.env.HULA_CLOUD_TOKEN;
			process.env.HULA_CLOUD_TOKEN_FILE = tokenPath;
			const srv = startCloudServer({ port: 0, dataDir: tmpData });
			try {
				const denied = await fetch(`${srv.url}/api/projects`);
				expect(denied.status).toBe(401);
				const ok = await fetch(`${srv.url}/api/projects`, {
					headers: { Authorization: "Bearer file-secret-token-12345" },
				});
				expect(ok.status).toBe(200);
			} finally {
				srv.stop();
			}

			process.env.HULA_CLOUD_TOKEN = "conflict-token";
			expect(() => startCloudServer({ port: 0, dataDir: tmpData })).toThrow("ERR_AUTH_TOKEN_CONFLICT");

			delete process.env.HULA_CLOUD_TOKEN;
			process.env.HULA_CLOUD_TOKEN_FILE = path.join(tokenDir, "missing");
			expect(() => startCloudServer({ port: 0, dataDir: tmpData })).toThrow("ERR_AUTH_TOKEN_FILE_INVALID");
		} finally {
			if (prevToken === undefined) delete process.env.HULA_CLOUD_TOKEN;
			else process.env.HULA_CLOUD_TOKEN = prevToken;
			if (prevFile === undefined) delete process.env.HULA_CLOUD_TOKEN_FILE;
			else process.env.HULA_CLOUD_TOKEN_FILE = prevFile;
			fs.rmSync(tokenDir, { recursive: true, force: true });
		}
	});
});
