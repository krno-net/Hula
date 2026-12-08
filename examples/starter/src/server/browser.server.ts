// Live HTTP proxy for the Hula in-Roblox Browser (uses standard HttpService.RequestAsync — zero beta features).
// Fetches a target URL's HTML and up to 6 linked external CSS stylesheets concurrently on the server.
// Self-contained (zero client/React imports) so it runs cleanly in ServerScriptService.
import { HttpService, ReplicatedStorage } from "@rbxts/services";

const MAX_HTML_BYTES = 250_000;
const MAX_CSS_BYTES = 120_000;
const MAX_STYLESHEETS = 6;
// Local headless Chromium JS proxy for Studio (`pnpm browser:proxy`); swap to your hosted HTTPS URL when publishing.
const JS_PROXY_URL = "http://127.0.0.1:4175";

export interface BrowserFetchOptions {
	jsMode?: boolean;
	snapshot?: boolean;
	waitMs?: number;
}

function resolveUrl(baseUrl: string, href: string): string {
	const raw = href.gsub("^%s+", "")[0].gsub("%s+$", "")[0];
	if (raw === "" || raw.sub(1, 1) === "#") return baseUrl;
	const lower = raw.lower();
	if (lower.sub(1, 7) === "http://" || lower.sub(1, 8) === "https://") return raw;
	const [scheme, host] = baseUrl.match("^(https?://)([^/%?#]+)") as LuaTuple<[string?, string?]>;
	if (scheme === undefined || host === undefined) return raw;
	if (raw.sub(1, 2) === "//") return `${scheme.sub(1, -3)}${raw}`;
	if (raw.sub(1, 1) === "/") return `${scheme}${host}${raw}`;
	const noQuery = baseUrl.match("^([^%?#]+)")[0] as string;
	const lastSlash = noQuery.match("^(.*)/[^/]*$")[0] as string | undefined;
	const dir = lastSlash !== undefined && lastSlash.size() >= (scheme + host).size() ? lastSlash : `${scheme}${host}`;
	return `${dir}/${raw}`;
}

export interface BrowserFetchResult {
	ok: boolean;
	url: string;
	status: number;
	html: string;
	stylesheets: string[];
	elapsedMs: number;
	error?: string;
}

function normalizeUrl(raw: string): string | undefined {
	const trimmed = raw.gsub("^%s+", "")[0].gsub("%s+$", "")[0];
	if (trimmed === "") return undefined;
	const lower = trimmed.lower();
	if (lower.sub(1, 7) === "http://" || lower.sub(1, 8) === "https://") return trimmed;
	if (lower.find("://", 1, true)[0] !== undefined) return undefined; // reject non-http schemes
	return `https://${trimmed}`;
}

function extractStylesheetHrefs(html: string, baseUrl: string): string[] {
	const urls: string[] = [];
	const seen = new Set<string>();
	for (const [tagBody] of html.gmatch("<[lL][iI][nN][kK]%s+([^>]+)>")) {
		const body = tagBody as string;
		const lower = body.lower();
		if (lower.find("stylesheet", 1, true)[0] === undefined) continue;
		const [dq] = body.match('[hH][rR][eE][fF]%s*=%s*"([^"]+)"');
		const [sq] = body.match("[hH][rR][eE][fF]%s*=%s*'([^']+)'");
		const href = (dq ?? sq) as string | undefined;
		if (href !== undefined && href !== "") {
			const resolved = resolveUrl(baseUrl, href);
			if (!seen.has(resolved)) {
				seen.add(resolved);
				urls.push(resolved);
				if (urls.size() >= MAX_STYLESHEETS) break;
			}
		}
	}
	return urls;
}

const remote = new Instance("RemoteFunction");
remote.Name = "HulaBrowserFetch";
remote.Parent = ReplicatedStorage;

remote.OnServerInvoke = (_player, rawUrl: unknown, rawOpts?: unknown): BrowserFetchResult => {
	const t0 = os.clock();
	const opts = typeIs(rawOpts, "table") ? (rawOpts as BrowserFetchOptions) : undefined;

	// Live DOM snapshot poll from the active headless Chromium tab (for live JS pages like fast.com)
	if (opts?.snapshot === true) {
		const [sOk, sRes] = pcall(() =>
			HttpService.RequestAsync({
				Url: `${JS_PROXY_URL}/snapshot`,
				Method: "GET",
			}),
		);
		if (sOk && sRes.Success) {
			const [dOk, decoded] = pcall(() => HttpService.JSONDecode(sRes.Body) as BrowserFetchResult);
			if (dOk && decoded !== undefined) return decoded;
		}
		return {
			ok: false,
			url: typeIs(rawUrl, "string") ? rawUrl : "",
			status: 0,
			html: "",
			stylesheets: [],
			elapsedMs: math.round((os.clock() - t0) * 1000),
			error: "JS proxy unreachable at http://127.0.0.1:4175 (run `pnpm browser:proxy`).",
		};
	}

	if (!typeIs(rawUrl, "string")) {
		return { ok: false, url: "", status: 0, html: "", stylesheets: [], elapsedMs: 0, error: "Invalid URL" };
	}
	const url = normalizeUrl(rawUrl);
	if (url === undefined) {
		return {
			ok: false,
			url: rawUrl,
			status: 0,
			html: "",
			stylesheets: [],
			elapsedMs: 0,
			error: "Only http:// and https:// URLs are supported.",
		};
	}

	// JS Mode: render via local headless Chromium proxy (executes JavaScript & returns hydrated HTML + CSS)
	if (opts?.jsMode === true) {
		const [pOk, pRes] = pcall(() =>
			HttpService.RequestAsync({
				Url: `${JS_PROXY_URL}/render`,
				Method: "POST",
				Headers: { ["Content-Type"]: "application/json" },
				Body: HttpService.JSONEncode({ url, waitMs: opts.waitMs ?? 1200 }),
			}),
		);
		if (pOk && pRes.Success) {
			const [dOk, decoded] = pcall(() => HttpService.JSONDecode(pRes.Body) as BrowserFetchResult);
			if (dOk && decoded !== undefined) return decoded;
		}
		// If local JS proxy isn't running, fall through to direct HttpService HTML+CSS fetch cleanly
	}

	const [ok, res] = pcall(() =>
		HttpService.RequestAsync({
			Url: url,
			Method: "GET",
			Headers: {
				Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
			},
		}),
	);

	if (!ok) {
		const msg = tostring(res);
		const hint =
			msg.lower().find("http requests are not enabled", 1, true)[0] !== undefined
				? "Enable Game Settings → Security → Allow HTTP Requests in Roblox Studio."
				: msg;
		return {
			ok: false,
			url,
			status: 0,
			html: "",
			stylesheets: [],
			elapsedMs: math.round((os.clock() - t0) * 1000),
			error: hint,
		};
	}

	const html = res.Body.size() > MAX_HTML_BYTES ? res.Body.sub(1, MAX_HTML_BYTES) : res.Body;
	const cssUrls = extractStylesheetHrefs(html, url);
	const stylesheets = new Array<string>(cssUrls.size(), "");

	if (cssUrls.size() > 0) {
		let remaining = cssUrls.size();
		const mainThread = coroutine.running();
		cssUrls.forEach((cssUrl, idx) => {
			task.spawn(() => {
				const [cOk, cRes] = pcall(() =>
					HttpService.RequestAsync({
						Url: cssUrl,
						Method: "GET",
						Headers: { Accept: "text/css,*/*;q=0.5" },
					}),
				);
				if (cOk && cRes.Success) {
					stylesheets[idx] = cRes.Body.size() > MAX_CSS_BYTES ? cRes.Body.sub(1, MAX_CSS_BYTES) : cRes.Body;
				}
				remaining--;
				if (remaining === 0) task.spawn(mainThread);
			});
		});
		if (remaining > 0) coroutine.yield();
	}

	const nonEmptyCss = stylesheets.filter((s) => s !== "");
	return {
		ok: res.Success,
		url,
		status: res.StatusCode,
		html,
		stylesheets: nonEmptyCss,
		elapsedMs: math.round((os.clock() - t0) * 1000),
		error: res.Success ? undefined : `HTTP ${res.StatusCode} ${res.StatusMessage}`,
	};
};
