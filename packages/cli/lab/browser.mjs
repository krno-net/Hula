// One headless Chromium for taking pictures, driven over a private pipe. It loads only the page we give it.
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, platform, tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const timeoutMs = 20000;
const names = ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "microsoft-edge", "brave", "brave-browser"];

export function findBrowser() {
	const chosen = process.env.CHROMIUM_BIN ?? process.env.CHROME_PATH;
	const programs = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
	const known = {
		darwin: ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`),
		win32: programs.flatMap((dir) => ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "Chromium/Application/chrome.exe"].map((path) => join(dir, path))),
	}[platform()] ?? (process.env.PATH ?? "").split(delimiter).flatMap((dir) => names.map((name) => join(dir, name)));
	return [chosen, ...known].find((path) => {
		if (!path || !existsSync(path)) return false;
		try {
			accessSync(path, constants.X_OK);
			return true;
		} catch {
			return false;
		}
	});
}

export class Browser {
	#process;
	#pending = new Map();
	#sequence = 0;
	#session;
	#buffer = "";
	#page = "";
	#shown = new Set();
	#clean = () => {};

	static async open() {
		const path = findBrowser();
		if (!path) throw new Error("Pictures need Chrome, Chromium, Edge or Brave. Install one, or set CHROME_PATH to its program file.");
		const browser = new Browser();
		try {
			await browser.#start(path, []);
		} catch {
			await browser.close();
			try {
				// Containers without user namespaces cannot start Chromium's own sandbox.
				await browser.#start(path, ["--no-sandbox"]);
			} catch (error) {
				await browser.close();
				throw error;
			}
		}
		return browser;
	}

	async #start(path, extra) {
		// Chromium puts a socket in its temporary folder and refuses long paths, so it gets a relative one.
		const profile = mkdtempSync(join(tmpdir(), "hula-lab-"));
		mkdirSync(join(profile, "t"));
		const child = spawn(path, [
			"--headless=new", "--remote-debugging-pipe", "--user-data-dir=.", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
			"--disable-gpu", "--disable-extensions", "--disable-background-networking", "--disable-component-update", "--disable-sync",
			"--force-device-scale-factor=1", "--font-render-hinting=none", ...extra, "about:blank",
		], {
			cwd: profile, stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
			env: { ...process.env, HOME: homedir(), TMPDIR: "./t", XDG_CONFIG_HOME: join(profile, "c"), XDG_CACHE_HOME: join(profile, "k") },
		});
		this.#process = child;
		// A signal ends Node without its exit event, which would leave the browser running.
		const stop = () => process.exit(1);
		this.#clean = () => {
			process.off("exit", this.#clean).off("SIGINT", stop).off("SIGTERM", stop);
			child.kill("SIGKILL");
			rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
		};
		process.once("exit", this.#clean).once("SIGINT", stop).once("SIGTERM", stop);
		const fail = () => {
			for (const { reject } of this.#pending.values()) reject(new Error("The picture browser stopped."));
			this.#pending.clear();
		};
		child.once("error", fail).once("exit", fail);
		child.stdio[3].on("error", fail);
		child.stdio[4].setEncoding("utf8").on("data", (chunk) => this.#read(chunk));
		const { targetInfos } = await this.#send("Target.getTargets");
		const page = targetInfos.find(({ type }) => type === "page");
		const { sessionId } = await this.#send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
		this.#session = sessionId;
		await this.#send("Page.enable");
	}

	#read(chunk) {
		this.#buffer += chunk;
		let end;
		while ((end = this.#buffer.indexOf("\0")) >= 0) {
			const message = JSON.parse(this.#buffer.slice(0, end));
			this.#buffer = this.#buffer.slice(end + 1);
			const waiting = this.#pending.get(message.id);
			if (!waiting) continue;
			this.#pending.delete(message.id);
			if (message.error) waiting.reject(new Error(message.error.message));
			else waiting.resolve(message.result);
		}
	}

	#send(method, params = {}) {
		const id = ++this.#sequence;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.#pending.delete(id);
				reject(new Error("The picture browser did not answer."));
			}, timeoutMs);
			const settle = (done) => (value) => {
				clearTimeout(timer);
				done(value);
			};
			this.#pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
			this.#process.stdio[3].write(JSON.stringify({ id, method, params, ...(this.#session && { sessionId: this.#session }) }) + "\0");
		});
	}

	/** Load the page that holds the fonts. Its policy blocks scripts and every network request. */
	async prepare(css) {
		if (this.#page === css) return;
		const { frameTree } = await this.#send("Page.getFrameTree");
		const policy = "default-src 'none'; img-src blob:; font-src data:; style-src 'unsafe-inline'";
		const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${css}</style><body></body>`;
		await this.#send("Page.setDocumentContent", { frameId: frameTree.frame.id, html });
		this.#page = css;
		this.#shown.clear();
	}

	/** Give the page the pictures that the markup names, once each. */
	async #load(html, pictures) {
		for (const [name, body] of pictures) {
			if (this.#shown.has(name) || !html.includes(name)) continue;
			await this.#send("Runtime.evaluate", {
				expression: `{ const url = URL.createObjectURL(new Blob([Uint8Array.from(atob("${body.toString("base64")}"), (letter) => letter.charCodeAt(0))], { type: "image/png" }));
				const image = new Image(); image.src = url; (window.pictures ??= new Map()).set("${name}", { url, image }); image.decode().catch(() => {}).then(() => 0) }`,
				awaitPromise: true,
			});
			this.#shown.add(name);
		}
	}

	/** Draw markup and return a PNG. Scale 4 shows each interface pixel as four. */
	async picture(html, width, height, { clip, scale = 1, pictures = new Map() } = {}) {
		await this.#load(html, pictures);
		await this.#send("Emulation.setDeviceMetricsOverride", { width: Math.ceil(width), height: Math.ceil(height), deviceScaleFactor: 1, mobile: false });
		await this.#send("Runtime.evaluate", {
			expression: `document.body.innerHTML = ${JSON.stringify(html)}.replace(/hula-picture:\\d+:/g, (name) => window.pictures?.get(name)?.url ?? ""); Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode().catch(() => {}))]).then(() => 0)`,
			awaitPromise: true,
		});
		const area = clip ?? { x: 0, y: 0, width, height };
		const { data } = await this.#send("Page.captureScreenshot", { format: "png", clip: { ...area, scale } });
		return Buffer.from(data, "base64");
	}

	/** Chromium still writes to its folder until it has ended, so the folder goes after that. */
	async close() {
		const child = this.#process;
		this.#process = undefined;
		this.#session = undefined;
		this.#page = "";
		if (child && child.pid && child.exitCode === null && child.signalCode === null) {
			const ended = new Promise((resolve) => child.once("exit", resolve));
			child.kill("SIGKILL");
			await ended;
		}
		this.#clean();
	}
}
