// Hula Cloud Compile + CDN API Server.
// Manages Hula projects, compiles TSX + CSS via rbxtsc + hula export into single-file Luau bundles,
// and serves /p/:id/version, /p/:id/latest.luau, and /loader.luau for live Roblox hot-reload.
// Run locally: HULA_CLOUD_TOKEN=<secret> pnpm cloud (or pass --insecure-local for unauthenticated loopback dev).

import fs from "node:fs";
import path from "node:path";
import {
	CloudApiError,
	CloudContext,
	type CloudAgentPresence,
	type CloudServerOptions,
	type CompileResult,
	REPO_ROOT,
	safeProjectFile,
	sanitizeProjectId,
} from "./context";
import { CdnRouter } from "./routes/cdn";
import { IconsRouter } from "./routes/icons";
import { PresenceRouter } from "./routes/presence";
import { ProjectsRouter } from "./routes/projects";

export { safeProjectFile, sanitizeProjectId, type CloudAgentPresence, type CloudServerOptions, type CompileResult };

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);
const MAX_TOKEN_FILE_BYTES = 4096;

function readAuthTokenFromFile(filePath: string): string {
	const trimmedPath = filePath.trim();
	if (!trimmedPath || trimmedPath.includes("\0")) {
		throw new CloudApiError(500, "ERR_AUTH_TOKEN_FILE_INVALID");
	}
	let fd: number;
	try {
		fd = fs.openSync(trimmedPath, "r");
	} catch {
		throw new CloudApiError(500, "ERR_AUTH_TOKEN_FILE_INVALID");
	}
	try {
		const stat = fs.fstatSync(fd);
		if (!stat.isFile() || stat.size > MAX_TOKEN_FILE_BYTES) {
			throw new CloudApiError(500, "ERR_AUTH_TOKEN_FILE_INVALID");
		}
		const buf = Buffer.alloc(stat.size);
		let offset = 0;
		while (offset < stat.size) {
			const read = fs.readSync(fd, buf, offset, stat.size - offset, offset);
			if (read <= 0) break;
			offset += read;
		}
		const raw = buf.subarray(0, offset).toString("utf8");
		if (raw.includes("\0")) {
			throw new CloudApiError(500, "ERR_AUTH_TOKEN_FILE_INVALID");
		}
		return raw.trim();
	} finally {
		fs.closeSync(fd);
	}
}

function resolveCloudAuthToken(opts: CloudServerOptions): string | undefined {
	if (opts.authToken !== undefined) {
		return opts.authToken.trim() || undefined;
	}
	const direct = process.env.HULA_CLOUD_TOKEN?.trim() ?? "";
	const tokenFile = process.env.HULA_CLOUD_TOKEN_FILE?.trim() ?? "";
	if (direct && tokenFile) {
		throw new CloudApiError(500, "ERR_AUTH_TOKEN_CONFLICT");
	}
	if (tokenFile) {
		return readAuthTokenFromFile(tokenFile) || undefined;
	}
	return direct || undefined;
}

function isLoopbackHost(hostname: string): boolean {
	const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
	return LOOPBACK_HOSTS.has(clean);
}

function parseAllowedOrigins(opts: CloudServerOptions): Set<string> {
	const allowed = new Set<string>();
	const envOrigins = process.env.HULA_CLOUD_ALLOWED_ORIGINS ?? "";
	for (const item of envOrigins.split(",")) {
		const trimmed = item.trim();
		if (trimmed) allowed.add(trimmed);
	}
	for (const item of opts.allowedOrigins ?? []) {
		const trimmed = item.trim();
		if (trimmed) allowed.add(trimmed);
	}
	return allowed;
}

export function startCloudServer(opts: CloudServerOptions = {}) {
	const publicOrigin = process.env.HULA_CLOUD_PUBLIC_URL?.trim() || undefined;
	const port = opts.port ?? Number(process.env.PORT ?? 4180);
	const hostname = opts.hostname ?? process.env.HOST ?? "127.0.0.1";
	const dataDir = path.resolve(opts.dataDir ?? process.env.HULA_CLOUD_DATA ?? path.join(REPO_ROOT, ".hula-cloud/projects"));
	const iconsDir = path.resolve(dataDir, "../icons");
	const authToken = resolveCloudAuthToken(opts);
	const insecureLocal =
		opts.insecureLocal === true ||
		process.env.HULA_CLOUD_INSECURE_LOCAL === "1" ||
		process.argv.includes("--insecure-local");

	if (!authToken && !insecureLocal) {
		throw new CloudApiError(500, "ERR_AUTH_TOKEN_REQUIRED");
	}
	if (insecureLocal && !isLoopbackHost(hostname)) {
		throw new CloudApiError(500, "ERR_INSECURE_NON_LOOPBACK");
	}
	if (publicOrigin) {
		const origin = URL.parse(publicOrigin);
		if (!origin || origin.origin !== publicOrigin || origin.protocol !== "https:" ||
			isLoopbackHost(origin.hostname) || !isLoopbackHost(hostname) || insecureLocal) {
			throw new CloudApiError(500, "ERR_INVALID_PUBLIC_ORIGIN");
		}
	}

	fs.mkdirSync(dataDir, { recursive: true });
	fs.mkdirSync(iconsDir, { recursive: true });

	const ctx = new CloudContext({
		dataDir,
		iconsDir,
		authToken,
		insecureLocal,
		allowedOrigins: parseAllowedOrigins(opts),
	});

	const cdnRouter = new CdnRouter(ctx);
	const iconsRouter = new IconsRouter(ctx);
	const presenceRouter = new PresenceRouter(ctx);
	const projectsRouter = new ProjectsRouter(ctx);

	const server = Bun.serve({
		port,
		hostname,
		async fetch(req) {
			const url = new URL(req.url);
			const pathname = url.pathname;
			const origin = req.headers.get("origin");
			if (publicOrigin) {
				const protocol = req.headers.get("x-forwarded-proto")?.split(",").at(-1)?.trim();
				if (protocol !== "https" || `https://${url.host}` !== publicOrigin ||
					(origin && !ctx.allowedOrigins.has(origin))) {
					return Response.json({ ok: false, code: "ERR_ORIGIN_DENIED" }, { status: 403 });
				}
				// Generate loader links for the configured HTTPS host even after TLS termination.
				url.protocol = "https:";
			}
			const corsHeaders = ctx.corsHeaders(req);

			if (req.method === "OPTIONS") {
				if (origin && !ctx.isOriginAllowed(origin)) {
					return Response.json(
						{ ok: false, code: "ERR_ORIGIN_DENIED", error: "ERR_ORIGIN_DENIED" },
						{ status: 403, headers: corsHeaders },
					);
				}
				return new Response(null, { status: 204, headers: corsHeaders });
			}

			if (pathname === "/health" && req.method === "GET") {
				return Response.json({ ok: true }, { headers: corsHeaders });
			}

			try {
				const cdnRes = await cdnRouter.handle(req, url, corsHeaders);
				if (cdnRes !== undefined) return cdnRes;

				const iconsRes = await iconsRouter.handle(req, url, corsHeaders);
				if (iconsRes !== undefined) return iconsRes;

				if (pathname.startsWith("/api/")) {
					if (origin && !ctx.isOriginAllowed(origin)) {
						return Response.json(
							{ ok: false, code: "ERR_ORIGIN_DENIED", error: "ERR_ORIGIN_DENIED" },
							{ status: 403, headers: corsHeaders },
						);
					}
					if (!ctx.checkAuth(req)) {
						return Response.json(
							{ ok: false, code: "ERR_UNAUTHORIZED", error: "ERR_UNAUTHORIZED" },
							{ status: 401, headers: corsHeaders },
						);
					}

					const presenceRes = await presenceRouter.handle(req, url, corsHeaders);
					if (presenceRes !== undefined) return presenceRes;

					const projectsRes = await projectsRouter.handle(req, url, corsHeaders);
					if (projectsRes !== undefined) return projectsRes;
				}
			} catch (err) {
				if (err instanceof CloudApiError) {
					return Response.json(
						{ ok: false, code: err.code, error: err.code },
						{ status: err.status, headers: corsHeaders },
					);
				}
				return Response.json(
					{ ok: false, code: "ERR_INTERNAL", error: "ERR_INTERNAL" },
					{ status: 500, headers: corsHeaders },
				);
			}

			return Response.json(
				{ ok: false, code: "ERR_NOT_FOUND", error: "ERR_NOT_FOUND" },
				{ status: 404, headers: corsHeaders },
			);
		},
	});

	return {
		server,
		url: publicOrigin ?? `http://${hostname}:${server.port}`,
		stop: () => server.stop(true),
	};
}

// Run standalone when executed directly (`bun src/server.ts`)
if (import.meta.main) {
	const started = startCloudServer();
	console.log(`Hula Cloud Compile + CDN API running at ${started.url}`);
	console.log(`Hot-reload loader: ${started.url}/loader.luau?id=<projectId>`);
}
