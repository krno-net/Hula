// Headless Chromium JS-Rendering Proxy API for Hula's In-Roblox Browser.
// Runs a persistent headless Chromium instance over Chrome DevTools Protocol (CDP),
// executes real JavaScript, and returns hydrated HTML + extracted CSS stylesheets to Roblox's HttpService.
// Run locally: pnpm browser:proxy (listens on http://127.0.0.1:4175; host anywhere over HTTPS for published games).

import { spawn } from "node:child_process";

const PORT = Number(process.env.PORT ?? 4175);
const CDP_PORT = Number(process.env.CDP_PORT ?? 9223);
const CHROMIUM_BIN = process.env.CHROMIUM_BIN ?? "/usr/bin/chromium";
const MAX_HTML_BYTES = 250_000;
const MAX_CSS_BYTES = 120_000;
const MAX_SHEETS = 6;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

class CdpSession {
	private ws: WebSocket | undefined;
	private nextId = 1;
	private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
	private loadWaiters: Array<() => void> = [];
	private proc: ReturnType<typeof spawn> | undefined;

	async start() {
		this.proc = spawn(
			CHROMIUM_BIN,
			[
				"--headless=new",
				"--no-sandbox",
				"--disable-gpu",
				"--disable-dev-shm-usage",
				"--disable-crash-reporter",
				"--user-data-dir=/tmp/hula-browser-proxy-chrome",
				"--window-size=1280,800",
				`--remote-debugging-port=${CDP_PORT}`,
				"about:blank",
			],
			{
				stdio: "ignore",
				env: {
					...process.env,
					XDG_CONFIG_HOME: "/tmp/hula-proxy-cfg",
					XDG_CACHE_HOME: "/tmp/hula-proxy-cache",
				},
			},
		);

		// Wait for CDP endpoint
		let wsUrl: string | undefined;
		for (let i = 0; i < 40; i++) {
			try {
				const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
				const targets = (await res.json()) as Array<{ type: string; webSocketDebuggerUrl?: string }>;
				const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
				if (page?.webSocketDebuggerUrl) {
					wsUrl = page.webSocketDebuggerUrl;
					break;
				}
			} catch {
				// Chromium still starting
			}
			await wait(150);
		}
		if (!wsUrl) throw new Error(`Failed to connect to headless Chromium CDP on port ${CDP_PORT}`);

		await new Promise<void>((resolve, reject) => {
			const ws = new WebSocket(wsUrl!);
			this.ws = ws;
			ws.onopen = () => resolve();
			ws.onerror = () => reject(new Error("CDP WebSocket connection failed"));
			ws.onmessage = (ev) => {
				const msg = JSON.parse(String(ev.data)) as {
					id?: number;
					method?: string;
					result?: unknown;
					error?: { message?: string };
				};
				if (msg.method === "Page.loadEventFired") {
					const list = this.loadWaiters.splice(0);
					for (const fn of list) fn();
				}
				if (msg.id !== undefined && this.pending.has(msg.id)) {
					const { resolve: resFn, reject: rejFn } = this.pending.get(msg.id)!;
					this.pending.delete(msg.id);
					if (msg.error) rejFn(new Error(msg.error.message ?? "CDP error"));
					else resFn(msg.result);
				}
			};
		});

		await this.send("Page.enable");
		await this.send("Runtime.enable");
	}

	send(method: string, params: Record<string, unknown> = {}, timeoutMs = 10000): Promise<unknown> {
		if (!this.ws) return Promise.reject(new Error("CDP not connected"));
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				if (this.pending.delete(id)) reject(new Error(`CDP timeout on ${method}`));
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
			this.ws!.send(JSON.stringify({ id, method, params }));
		});
	}

	waitForLoad(maxMs = 6000): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(resolve, maxMs);
			this.loadWaiters.push(() => {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	async extractPage(): Promise<{ url: string; title: string; html: string; stylesheets: string[] }> {
		const expr = `(() => {
			const sheets = [];
			for (const sheet of Array.from(document.styleSheets)) {
				try {
					const rules = Array.from(sheet.cssRules || []).map(r => r.cssText).join("\\n");
					if (rules.length > 0) sheets.push(rules.slice(0, ${MAX_CSS_BYTES}));
					if (sheets.length >= ${MAX_SHEETS}) break;
				} catch {}
			}
			const clone = document.documentElement.cloneNode(true);
			clone.querySelectorAll("script, noscript, iframe").forEach(el => el.remove());
			return JSON.stringify({
				url: location.href,
				title: document.title || "",
				html: clone.outerHTML.slice(0, ${MAX_HTML_BYTES}),
				stylesheets: sheets
			});
		})()`;
		const evalRes = (await this.send("Runtime.evaluate", {
			expression: expr,
			returnByValue: true,
		})) as { result?: { value?: string } };
		const raw = evalRes?.result?.value;
		if (!raw) throw new Error("Empty DOM evaluation");
		return JSON.parse(raw) as { url: string; title: string; html: string; stylesheets: string[] };
	}

	close() {
		try {
			this.ws?.close();
			this.proc?.kill();
		} catch {
			// ignore
		}
	}
}

const cdp = new CdpSession();
await cdp.start();

// Serialize navigation/extraction so concurrent Roblox requests never race on the single Chromium tab
let queue: Promise<unknown> = Promise.resolve();
function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
	const nextTask = queue.then(fn, fn);
	queue = nextTask.catch(() => {});
	return nextTask;
}

process.on("SIGINT", () => {
	cdp.close();
	process.exit(0);
});
process.on("SIGTERM", () => {
	cdp.close();
	process.exit(0);
});

Bun.serve({
	port: PORT,
	hostname: "127.0.0.1",
	async fetch(req) {
		const url = new URL(req.url);

		if (url.pathname === "/health") {
			return Response.json({ ok: true, cdp: true });
		}

		if (url.pathname === "/snapshot" && req.method === "GET") {
			const t0 = performance.now();
			try {
				const page = await runExclusive(() => cdp.extractPage());
				return Response.json({
					ok: true,
					status: 200,
					...page,
					elapsedMs: Math.round(performance.now() - t0),
				});
			} catch (err) {
				return Response.json(
					{ ok: false, status: 500, url: "", html: "", stylesheets: [], elapsedMs: 0, error: String(err) },
					{ status: 500 },
				);
			}
		}

		if (url.pathname === "/render" && req.method === "POST") {
			const t0 = performance.now();
			try {
				const body = (await req.json()) as { url?: string; waitMs?: number };
				const target = (body.url ?? "").trim();
				if (!/^https?:\/\//i.test(target)) {
					return Response.json(
						{ ok: false, status: 400, url: target, html: "", stylesheets: [], elapsedMs: 0, error: "Only http(s) URLs allowed" },
						{ status: 400 },
					);
				}
				// FrogFind blocks modern HTTPS/Chromium browsers; fetch over plain HTTP with a vintage UA just for frogfind.com.
				if (/^https?:\/\/(www\.)?frogfind\.com(\/|$|\?)/i.test(target)) {
					const httpTarget = target.replace(/^https:\/\//i, "http://");
					const res = await fetch(httpTarget, {
						headers: {
							"User-Agent": "Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1)",
							Accept: "text/html,*/*",
						},
					});
					const html = (await res.text()).slice(0, MAX_HTML_BYTES);
					const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
					return Response.json({
						ok: res.ok,
						status: res.status,
						url: httpTarget,
						title: titleMatch ? titleMatch[1].trim() : "FrogFind!",
						html,
						stylesheets: [],
						elapsedMs: Math.round(performance.now() - t0),
					});
				}
				const settleMs = Math.min(Math.max(Number(body.waitMs ?? 1200), 100), 6000);
				const page = await runExclusive(async () => {
					const loadPromise = cdp.waitForLoad(6000);
					await cdp.send("Page.navigate", { url: target });
					await loadPromise;
					await wait(settleMs);
					return cdp.extractPage();
				});
				return Response.json({
					ok: true,
					status: 200,
					...page,
					elapsedMs: Math.round(performance.now() - t0),
				});
			} catch (err) {
				return Response.json(
					{ ok: false, status: 500, url: "", html: "", stylesheets: [], elapsedMs: Math.round(performance.now() - t0), error: String(err) },
					{ status: 500 },
				);
			}
		}

		return new Response("Not found", { status: 404 });
	},
});

console.log(`Hula JS Browser Proxy running at http://127.0.0.1:${PORT} (CDP :${CDP_PORT})`);
