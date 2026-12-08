// Static shadow, inline SVG rasterization, and Iconify PNG proxy routes.

import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import {
	type CloudContext,
	ICONIFY_TIMEOUT_MS,
	MAX_CUSTOM_SVG_BYTES,
	pathExists,
	RASTER_TIMEOUT_MS,
	readBoundedJson,
	readBoundedText,
	RESVG_BIN,
	RSVG_BIN,
	runBoundedProcess,
} from "../context";

const UNSAFE_SVG_RE = /<\s*script\b|javascript:|<\s*!entity\b|<\s*foreignobject\b|\bon[a-z]+\s*=|xlink:href\s*=\s*["']\s*https?:/i;

function isSafeSvgMarkup(svg: string): boolean {
	return svg.includes("<svg") && Buffer.byteLength(svg, "utf8") <= MAX_CUSTOM_SVG_BYTES && !UNSAFE_SVG_RE.test(svg);
}

async function rasterizeSvgToPng(svgText: string, outPng: string, size: number): Promise<boolean> {
	await fsp.mkdir(path.dirname(outPng), { recursive: true });
	const nonce = `${process.pid}.${crypto.randomBytes(6).toString("hex")}`;
	const tmpSvg = `${outPng}.${nonce}.svg`;
	const tmpPng = `${outPng}.${nonce}.png`;
	try {
		await fsp.writeFile(tmpSvg, svgText, "utf8");
		const useResvg = await pathExists(RESVG_BIN);
		const bin = useResvg ? RESVG_BIN : RSVG_BIN;
		const args = useResvg
			? ["--width", String(size), "--height", String(size), tmpSvg, tmpPng]
			: ["-w", String(size), "-h", String(size), "-o", tmpPng, tmpSvg];
		const res = await runBoundedProcess(bin, args, { timeoutMs: RASTER_TIMEOUT_MS, maxOutputBytes: 4096 });
		if (res.code === 0 && !res.timedOut && (await pathExists(tmpPng))) {
			await fsp.rename(tmpPng, outPng);
			return true;
		}
		return false;
	} catch {
		return false;
	} finally {
		await fsp.unlink(tmpSvg).catch(() => {});
		await fsp.unlink(tmpPng).catch(() => {});
	}
}

export class IconsRouter {
	constructor(private readonly ctx: CloudContext) {}

	async handle(req: Request, url: URL, corsHeaders: Record<string, string>): Promise<Response | undefined> {
		const pathname = url.pathname;

		// Soft 9-slice Gaussian drop shadow PNG (128x128 white RGBA, SliceCenter 36..92, tinted via ImageColor3)
		if (pathname === "/assets/shadow-9slice.png" && req.method === "GET") {
			const shadowPng = path.join(this.ctx.iconsDir, "_shadow_9slice_128.png");
			if (!(await pathExists(shadowPng))) {
				const shadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <filter id="s" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="11"/>
    </filter>
  </defs>
  <rect x="24" y="24" width="80" height="80" rx="14" ry="14" fill="#ffffff" filter="url(#s)"/>
</svg>`;
				const ok = await rasterizeSvgToPng(shadowSvg, shadowPng, 128);
				if (!ok) return new Response("ERR_RASTERIZE_FAILED", { status: 500, headers: corsHeaders });
			}
			return new Response(Bun.file(shadowPng), {
				headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...corsHeaders },
			});
		}

		// Custom inline multi-color SVG rasterizer (POST /icons/svg -> PNG cached by content hash)
		if (pathname === "/icons/svg" && req.method === "POST") {
			const body = await readBoundedJson<{ svg?: string; size?: number }>(req, MAX_CUSTOM_SVG_BYTES + 1024);
			if (typeof body.svg !== "string" || !isSafeSvgMarkup(body.svg)) {
				return Response.json(
					{ ok: false, code: "ERR_INVALID_SVG", error: "ERR_INVALID_SVG" },
					{ status: 400, headers: corsHeaders },
				);
			}
			const size = Math.max(16, Math.min(Number(body.size ?? 128) || 128, 512));
			const hash = crypto.createHash("sha256").update(`${size}:${body.svg}`).digest("hex").slice(0, 16);
			const outPng = path.join(this.ctx.iconsDir, "custom", `${hash}@${size}.png`);
			if (!(await pathExists(outPng))) {
				const ok = await rasterizeSvgToPng(body.svg, outPng, size);
				if (!ok) {
					return Response.json(
						{ ok: false, code: "ERR_RASTERIZE_FAILED", error: "ERR_RASTERIZE_FAILED" },
						{ status: 500, headers: corsHeaders },
					);
				}
			}
			return Response.json(
				{ ok: true, hash, url: `${url.origin}/icons/custom/${hash}@${size}.png` },
				{ headers: corsHeaders },
			);
		}

		const customIconMatch = pathname.match(/^\/icons\/custom\/([a-f0-9]+@\d+)\.png$/);
		if (customIconMatch && req.method === "GET") {
			const outPng = path.join(this.ctx.iconsDir, "custom", `${customIconMatch[1]}.png`);
			if (!(await pathExists(outPng))) {
				return new Response("ERR_NOT_FOUND", { status: 404, headers: corsHeaders });
			}
			return new Response(Bun.file(outPng), {
				headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...corsHeaders },
			});
		}

		// Iconify SVG -> crisp white RGBA PNG proxy for Roblox getcustomasset() + ImageColor3 tinting
		const iconMatch = pathname.match(/^\/icons\/([a-z0-9-]+)\/([a-z0-9-]+)\.png$/);
		if (iconMatch && req.method === "GET") {
			const [, prefix, name] = iconMatch;
			const size = Math.max(16, Math.min(Number(url.searchParams.get("size") ?? "64") || 64, 256));
			const cachedPng = path.join(this.ctx.iconsDir, prefix, `${name}@${size}.png`);
			if (!(await pathExists(cachedPng))) {
				try {
					const upstream = await fetch(
						`https://api.iconify.design/${prefix}/${name}.svg?color=%23ffffff&width=${size}&height=${size}`,
						{ signal: AbortSignal.timeout(ICONIFY_TIMEOUT_MS) },
					);
					if (!upstream.ok) {
						await upstream.body?.cancel().catch(() => {});
						return new Response("ERR_ICON_NOT_FOUND", { status: 404, headers: corsHeaders });
					}
					const svg = await readBoundedText(upstream, MAX_CUSTOM_SVG_BYTES);
					if (!isSafeSvgMarkup(svg)) {
						return new Response("ERR_ICON_NOT_FOUND", { status: 404, headers: corsHeaders });
					}
					const ok = await rasterizeSvgToPng(svg, cachedPng, size);
					if (!ok) {
						return new Response("ERR_RASTERIZE_FAILED", { status: 500, headers: corsHeaders });
					}
				} catch {
					return new Response("ERR_UPSTREAM_FAILED", { status: 502, headers: corsHeaders });
				}
			}
			return new Response(Bun.file(cachedPng), {
				headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...corsHeaders },
			});
		}

		return undefined;
	}
}
