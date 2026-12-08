// Authenticated live agent presence routes (/api/projects/:id/presence[/:agentId]).

import {
	type CloudAgentPresence,
	type CloudContext,
	MAX_JSON_BODY_BYTES,
	readBoundedJson,
	sanitizeProjectId,
} from "../context";

export class PresenceRouter {
	constructor(private readonly ctx: CloudContext) {}

	async handle(req: Request, url: URL, corsHeaders: Record<string, string>): Promise<Response | undefined> {
		const presenceMatch = url.pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/presence(?:\/([^/]+))?$/);
		if (!presenceMatch) return undefined;

		const id = sanitizeProjectId(presenceMatch[1]);
		let rawAgentId: string | undefined;
		if (presenceMatch[2]) {
			try {
				rawAgentId = decodeURIComponent(presenceMatch[2]);
			} catch {
				return Response.json(
					{ ok: false, code: "ERR_INVALID_AGENT_ID", error: "ERR_INVALID_AGENT_ID" },
					{ status: 400, headers: corsHeaders },
				);
			}
		}

		if (req.method === "GET") {
			return Response.json({ ok: true, ...this.ctx.presence.pruneAndSnapshot(id) }, { headers: corsHeaders });
		}
		if (req.method === "POST") {
			const body = await readBoundedJson<
				| { agents: Array<CloudAgentPresence & { ttlMs?: number }> }
				| (CloudAgentPresence & { ttlMs?: number })
			>(req, MAX_JSON_BODY_BYTES);
			if ("agents" in body && Array.isArray(body.agents)) {
				this.ctx.presence.remove(id);
				let snap = this.ctx.presence.pruneAndSnapshot(id);
				for (const a of body.agents) {
					if (a && typeof a.agentId === "string" && a.agentId.length > 0) {
						snap = this.ctx.presence.upsert(id, a);
					}
				}
				return Response.json({ ok: true, ...snap }, { headers: corsHeaders });
			}
			const single = body as CloudAgentPresence & { ttlMs?: number };
			if (!single || typeof single.agentId !== "string" || single.agentId.length === 0) {
				return Response.json(
					{ ok: false, code: "ERR_MISSING_AGENT_ID", error: "ERR_MISSING_AGENT_ID" },
					{ status: 400, headers: corsHeaders },
				);
			}
			return Response.json({ ok: true, ...this.ctx.presence.upsert(id, single) }, { headers: corsHeaders });
		}
		if (req.method === "DELETE") {
			return Response.json({ ok: true, ...this.ctx.presence.remove(id, rawAgentId) }, { headers: corsHeaders });
		}
		return undefined;
	}
}
