// Hula Cloud Compile + CDN API Server.
// Manages Hula projects, compiles TSX + CSS via rbxtsc + hula export into single-file Luau bundles,
// and serves /p/:id/version, /p/:id/latest.luau, and /loader.luau for live Roblox hot-reload.
// Run locally: pnpm cloud (listens on http://127.0.0.1:4180).

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportBundle } from "../../cli/bundle.mjs";
import { createProject } from "../../cli/scaffold.mjs";
import { renderHotReloadLoader } from "./loader";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dir, "../../..");
const REGISTRY_DIR = path.join(REPO_ROOT, "packages/cli/registry");
const TEMPLATE_NODE_MODULES = path.join(REPO_ROOT, "examples/starter/node_modules");
const TEMPLATE_INCLUDE = path.join(REPO_ROOT, "examples/starter/include");
const RBXTSC_BIN = path.join(TEMPLATE_NODE_MODULES, ".bin/rbxtsc");
const SNAPSHOT_RUNNER = path.join(__dir, "snapshot-runner.ts");
const RESVG_BIN = process.env.RESVG_BIN ?? "/usr/bin/resvg";
const RSVG_BIN = process.env.RSVG_BIN ?? "/usr/bin/rsvg-convert";

export interface CloudServerOptions {
	port?: number;
	hostname?: string;
	dataDir?: string;
	authToken?: string;
}

export interface CompileResult {
	ok: boolean;
	version?: string;
	bytes?: number;
	moduleCount?: number;
	cssCount?: number;
	elapsedMs: number;
	diagnostics?: string;
}

export interface CloudAgentPresence {
	agentId: string;
	name: string;
	color?: string;
	state?: "looking" | "editing" | "loading" | "done" | "idle";
	status?: string;
	target?: string;
	x?: number;
	y?: number;
	cursor?: boolean;
}

interface StoredPresence extends CloudAgentPresence {
	expiresAt: number;
}

function sanitizeProjectId(raw: string): string {
	const cleaned = raw.toLowerCase().replace(/[^a-z0-9-_]/g, "");
	if (!cleaned || cleaned.length > 64) throw new Error("Invalid project id (use a-z, 0-9, -, _)");
	return cleaned;
}

function safeProjectFile(projectDir: string, relPath: string): string {
	const normalized = relPath.replace(/^\/+/, "");
	if (!normalized || normalized.includes("..")) throw new Error("Invalid file path");
	const full = path.resolve(projectDir, normalized);
	if (!full.startsWith(path.resolve(projectDir) + path.sep)) throw new Error("Path escapes project root");
	return full;
}

function listProjectFiles(projectDir: string): string[] {
	const srcDir = path.join(projectDir, "src");
	if (!fs.existsSync(srcDir)) return [];
	const out: string[] = [];
	const walk = (dir: string, prefix: string) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
			if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
			else out.push(`src/${rel}`);
		}
	};
	walk(srcDir, "");
	return out;
}

function runRbxtsc(cwd: string): Promise<{ code: number; output: string }> {
	return new Promise((resolve) => {
		const proc = spawn(RBXTSC_BIN, [], { cwd, stdio: ["ignore", "pipe", "pipe"] });
		let buf = "";
		proc.stdout.on("data", (d) => (buf += String(d)));
		proc.stderr.on("data", (d) => (buf += String(d)));
		proc.on("error", (err) => resolve({ code: 1, output: err.message }));
		proc.on("exit", (code) => resolve({ code: code ?? 1, output: buf.trim() }));
	});
}

function runSnapshotRunner(projectDir: string, outPng: string, width: number, height: number): Promise<Record<string, unknown>> {
	return new Promise((resolve) => {
		const proc = spawn("bun", [SNAPSHOT_RUNNER, projectDir, outPng, String(width), String(height)], {
			stdio: ["ignore", "pipe", "pipe"],
		});
		let stdout = "";
		let stderr = "";
		proc.stdout.on("data", (d) => (stdout += String(d)));
		proc.stderr.on("data", (d) => (stderr += String(d)));
		proc.on("error", (err) => resolve({ ok: false, error: err.message }));
		proc.on("exit", () => {
			const lines = stdout.trim().split("\n");
			const last = lines[lines.length - 1] ?? "";
			try {
				resolve(JSON.parse(last) as Record<string, unknown>);
			} catch {
				resolve({ ok: false, error: (stderr || stdout || "Snapshot runner failed").trim().slice(0, 400) });
			}
		});
	});
}

function rasterizeSvgToPng(svgText: string, outPng: string, size: number): Promise<boolean> {
	return new Promise((resolve) => {
		fs.mkdirSync(path.dirname(outPng), { recursive: true });
		const tmpSvg = `${outPng}.${process.pid}.svg`;
		const tmpPng = `${outPng}.${process.pid}.png`;
		fs.writeFileSync(tmpSvg, svgText, "utf8");
		const useResvg = fs.existsSync(RESVG_BIN);
		const bin = useResvg ? RESVG_BIN : RSVG_BIN;
		const args = useResvg
			? ["--width", String(size), "--height", String(size), tmpSvg, tmpPng]
			: ["-w", String(size), "-h", String(size), "-o", tmpPng, tmpSvg];
		const proc = spawn(bin, args, { stdio: "ignore" });
		proc.on("error", () => {
			try { fs.unlinkSync(tmpSvg); } catch {}
			resolve(false);
		});
		proc.on("exit", (code) => {
			try { fs.unlinkSync(tmpSvg); } catch {}
			if (code === 0 && fs.existsSync(tmpPng)) {
				fs.renameSync(tmpPng, outPng);
				resolve(true);
			} else {
				try { fs.unlinkSync(tmpPng); } catch {}
				resolve(false);
			}
		});
	});
}

export function startCloudServer(opts: CloudServerOptions = {}) {
	const port = opts.port ?? Number(process.env.PORT ?? 4180);
	const hostname = opts.hostname ?? process.env.HOST ?? "127.0.0.1";
	const dataDir = path.resolve(opts.dataDir ?? process.env.HULA_CLOUD_DATA ?? path.join(REPO_ROOT, ".hula-cloud/projects"));
	const iconsDir = path.resolve(dataDir, "../icons");
	const authToken = opts.authToken ?? process.env.HULA_CLOUD_TOKEN;
	fs.mkdirSync(dataDir, { recursive: true });
	fs.mkdirSync(iconsDir, { recursive: true });

	const versions = new Map<string, string>();
	const liveSnapshots = new Map<string, { receivedAt: number; payload: unknown }>();
	const presenceByProject = new Map<string, { rev: number; agents: Map<string, StoredPresence> }>();

	function getPresenceBucket(id: string) {
		let bucket = presenceByProject.get(id);
		if (!bucket) {
			bucket = { rev: 0, agents: new Map() };
			presenceByProject.set(id, bucket);
		}
		return bucket;
	}

	function pruneAndSnapshotPresence(id: string): { rev: number; agents: CloudAgentPresence[] } {
		const bucket = getPresenceBucket(id);
		const now = Date.now();
		let removed = false;
		for (const [aid, entry] of bucket.agents) {
			if (entry.expiresAt <= now) {
				bucket.agents.delete(aid);
				removed = true;
			}
		}
		if (removed) bucket.rev++;
		const agents: CloudAgentPresence[] = [];
		for (const entry of bucket.agents.values()) {
			const { expiresAt: _exp, ...pub } = entry;
			agents.push(pub);
		}
		return { rev: bucket.rev, agents };
	}

	function upsertPresence(id: string, input: CloudAgentPresence & { ttlMs?: number }) {
		const bucket = getPresenceBucket(id);
		const ttl = Math.max(1000, Math.min(input.ttlMs ?? 20_000, 120_000));
		bucket.agents.set(input.agentId, {
			agentId: input.agentId,
			name: input.name || input.agentId,
			color: input.color,
			state: input.state ?? "looking",
			status: input.status,
			target: input.target,
			x: input.x,
			y: input.y,
			cursor: input.cursor,
			expiresAt: Date.now() + ttl,
		});
		bucket.rev++;
		return pruneAndSnapshotPresence(id);
	}

	function removePresence(id: string, agentId?: string) {
		const bucket = getPresenceBucket(id);
		if (agentId) bucket.agents.delete(agentId);
		else bucket.agents.clear();
		bucket.rev++;
		return pruneAndSnapshotPresence(id);
	}

	function projectPath(id: string): string {
		return path.join(dataDir, sanitizeProjectId(id));
	}

	function ensureLinkedDeps(dir: string) {
		const nm = path.join(dir, "node_modules");
		const inc = path.join(dir, "include");
		if (!fs.existsSync(nm) && fs.existsSync(TEMPLATE_NODE_MODULES)) {
			fs.symlinkSync(TEMPLATE_NODE_MODULES, nm, "dir");
		}
		if (!fs.existsSync(inc) && fs.existsSync(TEMPLATE_INCLUDE)) {
			fs.symlinkSync(TEMPLATE_INCLUDE, inc, "dir");
		}
	}

	function getVersion(id: string): string {
		const verFile = path.join(projectPath(id), "dist/version.txt");
		if (fs.existsSync(verFile)) {
			const v = fs.readFileSync(verFile, "utf8").trim();
			if (v) {
				versions.set(id, v);
				return v;
			}
		}
		return versions.get(id) ?? "none";
	}

	async function compileProject(id: string): Promise<CompileResult> {
		const t0 = performance.now();
		const dir = projectPath(id);
		if (!fs.existsSync(path.join(dir, "hula.json"))) {
			return { ok: false, elapsedMs: 0, diagnostics: `Project "${id}" does not exist` };
		}
		ensureLinkedDeps(dir);

		const tsc = await runRbxtsc(dir);
		if (tsc.code !== 0) {
			return {
				ok: false,
				elapsedMs: Math.round(performance.now() - t0),
				diagnostics: tsc.output || `rbxtsc exited with code ${tsc.code}`,
			};
		}

		const prevCwd = process.cwd();
		try {
			process.chdir(dir);
			const hulaConfig = JSON.parse(fs.readFileSync("hula.json", "utf8")) as Record<string, unknown>;
			const outFile = path.join(dir, "dist/latest.luau");
			const bundled = exportBundle({
				projectJson: path.join(dir, "default.project.json"),
				hulaConfig,
				out: outFile,
			});
			const bundleText = fs.readFileSync(outFile, "utf8");
			const hash = crypto.createHash("sha256").update(bundleText).digest("hex").slice(0, 10);
			const version = `${hash}-${Date.now().toString(36)}`;
			fs.writeFileSync(path.join(dir, "dist/version.txt"), version, "utf8");
			versions.set(id, version);
			return {
				ok: true,
				version,
				bytes: bundled.bytes,
				moduleCount: bundled.moduleCount,
				cssCount: bundled.cssCount,
				elapsedMs: Math.round(performance.now() - t0),
			};
		} catch (err) {
			return {
				ok: false,
				elapsedMs: Math.round(performance.now() - t0),
				diagnostics: err instanceof Error ? err.message : String(err),
			};
		} finally {
			process.chdir(prevCwd);
		}
	}

	function checkAuth(req: Request): boolean {
		if (!authToken) return true;
		return req.headers.get("authorization") === `Bearer ${authToken}`;
	}

	const server = Bun.serve({
		port,
		hostname,
		async fetch(req) {
			const url = new URL(req.url);
			const pathname = url.pathname;

			// CORS for browser builder UIs
			const corsHeaders = {
				"Access-Control-Allow-Origin": "*",
				"Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
				"Access-Control-Allow-Headers": "Content-Type, Authorization",
			};
			if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

			if (pathname === "/health") {
				return Response.json({ ok: true }, { headers: corsHeaders });
			}

			// ---- Public CDN & Hot-Reload Endpoints (no auth required so Roblox HttpGet works directly) ----

			if (pathname === "/loader.luau" && req.method === "GET") {
				const id = url.searchParams.get("id");
				if (!id) return new Response("Missing ?id=<projectId>", { status: 400 });
				const interval = Number(url.searchParams.get("interval") ?? "1.5");
				const presenceInterval = Number(url.searchParams.get("presenceInterval") ?? "0.25");
				const script = renderHotReloadLoader(
					url.origin,
					id,
					Number.isFinite(interval) ? interval : 1.5,
					Number.isFinite(presenceInterval) ? presenceInterval : 0.25,
				);
				return new Response(script, {
					headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders },
				});
			}

			// Soft 9-slice Gaussian drop shadow PNG (128x128 white RGBA, SliceCenter 36..92, tinted via ImageColor3)
			if (pathname === "/assets/shadow-9slice.png" && req.method === "GET") {
				const shadowPng = path.join(iconsDir, "_shadow_9slice_128.png");
				if (!fs.existsSync(shadowPng)) {
					const shadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <filter id="s" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="11"/>
    </filter>
  </defs>
  <rect x="24" y="24" width="80" height="80" rx="14" ry="14" fill="#ffffff" filter="url(#s)"/>
</svg>`;
					const ok = await rasterizeSvgToPng(shadowSvg, shadowPng, 128);
					if (!ok) return new Response("Failed to rasterize 9-slice shadow", { status: 500, headers: corsHeaders });
				}
				return new Response(Bun.file(shadowPng), {
					headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...corsHeaders },
				});
			}

			// Custom inline multi-color SVG rasterizer (POST /icons/svg -> PNG cached by content hash)
			if (pathname === "/icons/svg" && req.method === "POST") {
				const body = (await req.json().catch(() => ({}))) as { svg?: string; size?: number };
				if (typeof body.svg !== "string" || !body.svg.includes("<svg")) {
					return Response.json({ ok: false, error: "Invalid SVG markup" }, { status: 400, headers: corsHeaders });
				}
				const size = Math.max(16, Math.min(Number(body.size ?? 128) || 128, 512));
				const hash = crypto.createHash("sha256").update(`${size}:${body.svg}`).digest("hex").slice(0, 16);
				const outPng = path.join(iconsDir, "custom", `${hash}@${size}.png`);
				if (!fs.existsSync(outPng)) {
					const ok = await rasterizeSvgToPng(body.svg, outPng, size);
					if (!ok) return Response.json({ ok: false, error: "Rasterization failed" }, { status: 500, headers: corsHeaders });
				}
				return Response.json(
					{ ok: true, hash, url: `${url.origin}/icons/custom/${hash}@${size}.png` },
					{ headers: corsHeaders },
				);
			}

			const customIconMatch = pathname.match(/^\/icons\/custom\/([a-f0-9]+@\d+)\.png$/);
			if (customIconMatch && req.method === "GET") {
				const outPng = path.join(iconsDir, "custom", `${customIconMatch[1]}.png`);
				if (!fs.existsSync(outPng)) return new Response("Not found", { status: 404, headers: corsHeaders });
				return new Response(Bun.file(outPng), {
					headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...corsHeaders },
				});
			}

			// Iconify SVG -> crisp white RGBA PNG proxy for Roblox getcustomasset() + ImageColor3 tinting
			const iconMatch = pathname.match(/^\/icons\/([a-z0-9-]+)\/([a-z0-9-]+)\.png$/);
			if (iconMatch && req.method === "GET") {
				const [, prefix, name] = iconMatch;
				const size = Math.max(16, Math.min(Number(url.searchParams.get("size") ?? "64") || 64, 256));
				const cachedPng = path.join(iconsDir, prefix, `${name}@${size}.png`);
				if (!fs.existsSync(cachedPng)) {
					try {
						const upstream = await fetch(
							`https://api.iconify.design/${prefix}/${name}.svg?color=%23ffffff&width=${size}&height=${size}`,
						);
						if (!upstream.ok) {
							return new Response(`Icon "${prefix}:${name}" not found on Iconify (${upstream.status})`, {
								status: 404,
								headers: corsHeaders,
							});
						}
						const svg = await upstream.text();
						if (!svg.includes("<svg")) {
							return new Response(`Invalid SVG returned for "${prefix}:${name}"`, { status: 404, headers: corsHeaders });
						}
						const ok = await rasterizeSvgToPng(svg, cachedPng, size);
						if (!ok) {
							return new Response("Failed to rasterize SVG to PNG", { status: 500, headers: corsHeaders });
						}
					} catch (err) {
						return new Response(`Iconify fetch failed: ${err instanceof Error ? err.message : String(err)}`, {
							status: 502,
							headers: corsHeaders,
						});
					}
				}
				return new Response(Bun.file(cachedPng), {
					headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...corsHeaders },
				});
			}

			const liveSnapMatch = pathname.match(/^\/p\/([a-zA-Z0-9_-]+)\/snapshot$/);
			if (liveSnapMatch && req.method === "POST") {
				const id = sanitizeProjectId(liveSnapMatch[1]);
				const payload = await req.json().catch(() => undefined);
				if (payload !== undefined) {
					liveSnapshots.set(id, { receivedAt: Date.now(), payload });
				}
				return Response.json({ ok: true }, { headers: corsHeaders });
			}

			const cdnMatch = pathname.match(/^\/p\/([a-zA-Z0-9_-]+)\/(version|latest\.luau|presence)$/);
			if (cdnMatch && req.method === "GET") {
				const [, rawId, resource] = cdnMatch;
				const id = sanitizeProjectId(rawId);
				if (resource === "version") {
					return new Response(getVersion(id), {
						headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders },
					});
				}
				if (resource === "presence") {
					return Response.json(pruneAndSnapshotPresence(id), {
						headers: { "Cache-Control": "no-store", ...corsHeaders },
					});
				}
				const bundlePath = path.join(projectPath(id), "dist/latest.luau");
				if (!fs.existsSync(bundlePath)) {
					return new Response(`Project "${id}" has not been compiled yet.`, { status: 404, headers: corsHeaders });
				}
				return new Response(Bun.file(bundlePath), {
					headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders },
				});
			}

			// ---- Authenticated Builder & MCP API ----
			if (pathname.startsWith("/api/")) {
				if (!checkAuth(req)) {
					return Response.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: corsHeaders });
				}

				try {
					// GET /api/projects
					if (pathname === "/api/projects" && req.method === "GET") {
						const entries = fs
							.readdirSync(dataDir, { withFileTypes: true })
							.filter((e) => e.isDirectory() && fs.existsSync(path.join(dataDir, e.name, "hula.json")))
							.map((e) => ({ id: e.name, version: getVersion(e.name) }));
						return Response.json({ ok: true, projects: entries }, { headers: corsHeaders });
					}

					// POST /api/projects { id?, module?: boolean }
					if (pathname === "/api/projects" && req.method === "POST") {
						const body = (await req.json().catch(() => ({}))) as { id?: string; module?: boolean };
						const id = sanitizeProjectId(body.id ?? `proj-${crypto.randomBytes(3).toString("hex")}`);
						const dir = projectPath(id);
						if (!fs.existsSync(path.join(dir, "hula.json"))) {
							createProject(dir, { isModule: body.module !== false, registryDir: REGISTRY_DIR });
						}
						ensureLinkedDeps(dir);
						return Response.json(
							{
								ok: true,
								id,
								files: listProjectFiles(dir),
								loaderUrl: `${url.origin}/loader.luau?id=${id}`,
							},
							{ headers: corsHeaders },
						);
					}

					// GET /api/projects/:id/screenshot?w=1000&h=640&format=json|png
					const screenshotMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/screenshot$/);
					if (screenshotMatch && req.method === "GET") {
						const id = sanitizeProjectId(screenshotMatch[1]);
						const dir = projectPath(id);
						if (!fs.existsSync(path.join(dir, "hula.json"))) {
							return Response.json({ ok: false, error: `Project "${id}" does not exist` }, { status: 404, headers: corsHeaders });
						}
						const w = Math.max(320, Math.min(Number(url.searchParams.get("w") ?? "1000") || 1000, 2560));
						const h = Math.max(240, Math.min(Number(url.searchParams.get("h") ?? "640") || 640, 1440));
						const outPng = path.join(dir, "dist/screenshot.png");
						const result = await runSnapshotRunner(dir, outPng, w, h);
						if (result.ok && url.searchParams.get("format") === "png" && fs.existsSync(outPng)) {
							return new Response(Bun.file(outPng), {
								headers: { "Content-Type": "image/png", "Cache-Control": "no-store", ...corsHeaders },
							});
						}
						if (result.ok && fs.existsSync(outPng) && url.searchParams.get("inline") === "1") {
							result.pngBase64 = fs.readFileSync(outPng).toString("base64");
						}
						return Response.json(result, { status: result.ok ? 200 : 500, headers: corsHeaders });
					}

					// GET /api/projects/:id/snapshot (live Roblox client layout telemetry)
					const snapGetMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/snapshot$/);
					if (snapGetMatch && req.method === "GET") {
						const id = sanitizeProjectId(snapGetMatch[1]);
						const entry = liveSnapshots.get(id);
						if (!entry) {
							return Response.json({ ok: true, connected: false, snapshot: null }, { headers: corsHeaders });
						}
						return Response.json(
							{ ok: true, connected: true, ageMs: Date.now() - entry.receivedAt, snapshot: entry.payload },
							{ headers: corsHeaders },
						);
					}

					// POST /api/projects/:id/compile
					const compileMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/compile$/);
					if (compileMatch && req.method === "POST") {
						const id = sanitizeProjectId(compileMatch[1]);
						const result = await compileProject(id);
						return Response.json(
							{
								...result,
								cdnUrl: `${url.origin}/p/${id}/latest.luau`,
								loaderUrl: `${url.origin}/loader.luau?id=${id}`,
							},
							{ status: result.ok ? 200 : 422, headers: corsHeaders },
						);
					}

					// GET/POST/DELETE /api/projects/:id/presence[/:agentId]
					const presenceMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/presence(?:\/([^/]+))?$/);
					if (presenceMatch) {
						const id = sanitizeProjectId(presenceMatch[1]);
						const rawAgentId = presenceMatch[2] ? decodeURIComponent(presenceMatch[2]) : undefined;
						if (req.method === "GET") {
							return Response.json({ ok: true, ...pruneAndSnapshotPresence(id) }, { headers: corsHeaders });
						}
						if (req.method === "POST") {
							const body = (await req.json()) as
								| { agents: Array<CloudAgentPresence & { ttlMs?: number }> }
								| (CloudAgentPresence & { ttlMs?: number });
							if ("agents" in body && Array.isArray(body.agents)) {
								removePresence(id);
								let snap = pruneAndSnapshotPresence(id);
								for (const a of body.agents) {
									if (a.agentId) snap = upsertPresence(id, a);
								}
								return Response.json({ ok: true, ...snap }, { headers: corsHeaders });
							}
							const single = body as CloudAgentPresence & { ttlMs?: number };
							if (!single.agentId) {
								return Response.json({ ok: false, error: "Missing `agentId`" }, { status: 400, headers: corsHeaders });
							}
							return Response.json({ ok: true, ...upsertPresence(id, single) }, { headers: corsHeaders });
						}
						if (req.method === "DELETE") {
							return Response.json({ ok: true, ...removePresence(id, rawAgentId) }, { headers: corsHeaders });
						}
					}

					// GET /api/projects/:id/files
					const listFilesMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/files$/);
					if (listFilesMatch && req.method === "GET") {
						const id = sanitizeProjectId(listFilesMatch[1]);
						return Response.json({ ok: true, files: listProjectFiles(projectPath(id)) }, { headers: corsHeaders });
					}

					// GET/PUT/DELETE /api/projects/:id/files/*
					const fileMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/files\/(.+)$/);
					if (fileMatch) {
						const id = sanitizeProjectId(fileMatch[1]);
						const relPath = decodeURIComponent(fileMatch[2]);
						const fullPath = safeProjectFile(projectPath(id), relPath);

						if (req.method === "GET") {
							if (!fs.existsSync(fullPath)) {
								return Response.json({ ok: false, error: "File not found" }, { status: 404, headers: corsHeaders });
							}
							return Response.json(
								{ ok: true, path: relPath, content: fs.readFileSync(fullPath, "utf8") },
								{ headers: corsHeaders },
							);
						}

						if (req.method === "PUT") {
							const body = (await req.json()) as { content?: string; compile?: boolean };
							if (typeof body.content !== "string") {
								return Response.json({ ok: false, error: "Missing string `content`" }, { status: 400, headers: corsHeaders });
							}
							fs.mkdirSync(path.dirname(fullPath), { recursive: true });
							fs.writeFileSync(fullPath, body.content, "utf8");
							const build = body.compile || url.searchParams.get("compile") === "1" ? await compileProject(id) : undefined;
							return Response.json({ ok: true, path: relPath, build }, { headers: corsHeaders });
						}

						if (req.method === "DELETE") {
							if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
							return Response.json({ ok: true, path: relPath }, { headers: corsHeaders });
						}
					}
				} catch (err) {
					return Response.json(
						{ ok: false, error: err instanceof Error ? err.message : String(err) },
						{ status: 400, headers: corsHeaders },
					);
				}
			}

			return new Response("Not found", { status: 404, headers: corsHeaders });
		},
	});

	return {
		server,
		url: `http://${hostname}:${server.port}`,
		stop: () => server.stop(true),
	};
}

// Run standalone when executed directly (`bun src/server.ts`)
if (import.meta.main) {
	const started = startCloudServer();
	console.log(`Hula Cloud Compile + CDN API running at ${started.url}`);
	console.log(`Hot-reload loader: ${started.url}/loader.luau?id=<projectId>`);
}
