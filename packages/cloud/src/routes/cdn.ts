// Public CDN & hot-reload routes for Roblox HttpGet clients (/loader.luau, /p/:id/*).

import path from "node:path";
import {
	CloudApiError,
	type CloudContext,
	MAX_SNAPSHOT_BODY_BYTES,
	pathExists,
	readBoundedJson,
	sanitizeProjectId,
} from "../context";
import { renderHotReloadLoader } from "../loader";

export class CdnRouter {
	constructor(private readonly ctx: CloudContext) {}

	async handle(req: Request, url: URL, corsHeaders: Record<string, string>): Promise<Response | undefined> {
		const pathname = url.pathname;

		if (pathname === "/loader.luau" && req.method === "GET") {
			const rawId = url.searchParams.get("id");
			if (!rawId) {
				return new Response("ERR_MISSING_PROJECT_ID", { status: 400, headers: corsHeaders });
			}
			const id = sanitizeProjectId(rawId);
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

		const liveSnapMatch = pathname.match(/^\/p\/([a-zA-Z0-9_-]+)\/snapshot$/);
		if (liveSnapMatch && req.method === "POST") {
			const id = sanitizeProjectId(liveSnapMatch[1]);
			let payload: unknown;
			try {
				payload = await readBoundedJson<unknown>(req, MAX_SNAPSHOT_BODY_BYTES);
			} catch (err) {
				if (err instanceof CloudApiError && err.status === 413) throw err;
				payload = undefined;
			}
			if (payload !== undefined) {
				this.ctx.setLiveSnapshot(id, payload);
			}
			return Response.json({ ok: true }, { headers: corsHeaders });
		}

		const cdnMatch = pathname.match(/^\/p\/([a-zA-Z0-9_-]+)\/(version|latest\.luau|presence)$/);
		if (cdnMatch && req.method === "GET") {
			const [, rawId, resource] = cdnMatch;
			const id = sanitizeProjectId(rawId);
			if (resource === "version") {
				return new Response(await this.ctx.getVersion(id), {
					headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders },
				});
			}
			if (resource === "presence") {
				return Response.json(this.ctx.presence.pruneAndSnapshot(id), {
					headers: { "Cache-Control": "no-store", ...corsHeaders },
				});
			}
			const bundlePath = path.join(this.ctx.projectPath(id), "dist/latest.luau");
			if (!(await pathExists(bundlePath))) {
				return new Response("ERR_BUNDLE_NOT_FOUND", { status: 404, headers: corsHeaders });
			}
			return new Response(Bun.file(bundlePath), {
				headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders },
			});
		}

		return undefined;
	}
}
