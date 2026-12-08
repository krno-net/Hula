// Authenticated project lifecycle, file CRUD, compile, screenshot, and snapshot routes (/api/projects/*).

import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import {
	CloudApiError,
	type CloudContext,
	listProjectFilesAsync,
	MAX_FILE_PUT_BYTES,
	MAX_JSON_BODY_BYTES,
	pathExists,
	readBoundedJson,
	safeProjectFileAsync,
	sanitizeProjectId,
} from "../context";

export class ProjectsRouter {
	constructor(private readonly ctx: CloudContext) {}

	async handle(req: Request, url: URL, corsHeaders: Record<string, string>): Promise<Response | undefined> {
		const pathname = url.pathname;

		// GET /api/projects
		if (pathname === "/api/projects" && req.method === "GET") {
			const dirEntries = await fsp.readdir(this.ctx.dataDir, { withFileTypes: true });
			const projects: Array<{ id: string; version: string }> = [];
			for (const entry of dirEntries) {
				if (!entry.isDirectory()) continue;
				if (await pathExists(path.join(this.ctx.dataDir, entry.name, "hula.json"))) {
					projects.push({ id: entry.name, version: await this.ctx.getVersion(entry.name) });
				}
			}
			return Response.json({ ok: true, projects }, { headers: corsHeaders });
		}

		// POST /api/projects { id?, module?: boolean }
		if (pathname === "/api/projects" && req.method === "POST") {
			const body = await readBoundedJson<{ id?: string; module?: boolean }>(req, MAX_JSON_BODY_BYTES);
			const id = sanitizeProjectId(body.id ?? `proj-${crypto.randomBytes(3).toString("hex")}`);
			const dir = await this.ctx.ensureProjectScaffold(id, body.module !== false);
			return Response.json(
				{
					ok: true,
					id,
					files: await listProjectFilesAsync(dir),
					loaderUrl: `${url.origin}/loader.luau?id=${id}`,
				},
				{ headers: corsHeaders },
			);
		}

		// GET /api/projects/:id/screenshot?w=1000&h=640&format=json|png
		const screenshotMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/screenshot$/);
		if (screenshotMatch && req.method === "GET") {
			const id = sanitizeProjectId(screenshotMatch[1]);
			const dir = this.ctx.projectPath(id);
			if (!(await pathExists(path.join(dir, "hula.json")))) {
				return Response.json(
					{ ok: false, code: "ERR_PROJECT_NOT_FOUND", error: "ERR_PROJECT_NOT_FOUND" },
					{ status: 404, headers: corsHeaders },
				);
			}
			const w = Math.max(320, Math.min(Number(url.searchParams.get("w") ?? "1000") || 1000, 2560));
			const h = Math.max(240, Math.min(Number(url.searchParams.get("h") ?? "640") || 640, 1440));
			const outPng = path.join(dir, "dist/screenshot.png");
			const result = await this.ctx.runSnapshot(dir, outPng, w, h);
			if (result.ok && url.searchParams.get("format") === "png" && (await pathExists(outPng))) {
				return new Response(Bun.file(outPng), {
					headers: { "Content-Type": "image/png", "Cache-Control": "no-store", ...corsHeaders },
				});
			}
			if (result.ok && (await pathExists(outPng)) && url.searchParams.get("inline") === "1") {
				result.pngBase64 = (await fsp.readFile(outPng)).toString("base64");
			}
			return Response.json(result, { status: result.ok ? 200 : 500, headers: corsHeaders });
		}

		// GET /api/projects/:id/snapshot (live Roblox client layout telemetry)
		const snapGetMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/snapshot$/);
		if (snapGetMatch && req.method === "GET") {
			const id = sanitizeProjectId(snapGetMatch[1]);
			const entry = this.ctx.getLiveSnapshot(id);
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
			const result = await this.ctx.compileProject(id);
			return Response.json(
				{
					...result,
					cdnUrl: `${url.origin}/p/${id}/latest.luau`,
					loaderUrl: `${url.origin}/loader.luau?id=${id}`,
				},
				{ status: result.ok ? 200 : 422, headers: corsHeaders },
			);
		}

		// GET /api/projects/:id/files
		const listFilesMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/files$/);
		if (listFilesMatch && req.method === "GET") {
			const id = sanitizeProjectId(listFilesMatch[1]);
			return Response.json(
				{ ok: true, files: await listProjectFilesAsync(this.ctx.projectPath(id)) },
				{ headers: corsHeaders },
			);
		}

		// GET/PUT/DELETE /api/projects/:id/files/*
		const fileMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/files\/(.+)$/);
		if (fileMatch) {
			const id = sanitizeProjectId(fileMatch[1]);
			let relPath: string;
			try {
				relPath = decodeURIComponent(fileMatch[2]);
			} catch {
				throw new CloudApiError(400, "ERR_INVALID_PATH");
			}
			const projDir = this.ctx.projectPath(id);
			const isMutating = req.method === "PUT" || req.method === "DELETE";
			const fullPath = await safeProjectFileAsync(projDir, relPath, { write: isMutating });

			if (req.method === "GET") {
				if (!(await pathExists(fullPath))) {
					return Response.json(
						{ ok: false, code: "ERR_FILE_NOT_FOUND", error: "ERR_FILE_NOT_FOUND" },
						{ status: 404, headers: corsHeaders },
					);
				}
				return Response.json(
					{ ok: true, path: relPath, content: await fsp.readFile(fullPath, "utf8") },
					{ headers: corsHeaders },
				);
			}

			if (req.method === "PUT") {
				const body = await readBoundedJson<{ content?: string; compile?: boolean }>(req, MAX_FILE_PUT_BYTES);
				if (typeof body.content !== "string") {
					return Response.json(
						{ ok: false, code: "ERR_INVALID_BODY", error: "ERR_INVALID_BODY" },
						{ status: 400, headers: corsHeaders },
					);
				}
				if (Buffer.byteLength(body.content, "utf8") > MAX_FILE_PUT_BYTES) {
					throw new CloudApiError(413, "ERR_PAYLOAD_TOO_LARGE");
				}
				await fsp.mkdir(path.dirname(fullPath), { recursive: true });
				// Re-verify parent realpath after mkdir before writing
				const verifiedPath = await safeProjectFileAsync(projDir, relPath, { write: true });
				await fsp.writeFile(verifiedPath, body.content, "utf8");
				const build = body.compile || url.searchParams.get("compile") === "1" ? await this.ctx.compileProject(id) : undefined;
				return Response.json({ ok: true, path: relPath, build }, { headers: corsHeaders });
			}

			if (req.method === "DELETE") {
				if (await pathExists(fullPath)) await fsp.unlink(fullPath);
				return Response.json({ ok: true, path: relPath }, { headers: corsHeaders });
			}
		}

		return undefined;
	}
}
