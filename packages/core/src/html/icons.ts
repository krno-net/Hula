// Icon & Remote Image Registry for <svg data-icon="..."> and <img src="https://..."> in Hula.
// Supports:
//  1) Registered Roblox asset IDs (rbxassetid://...)
//  2) Live Iconify icons (e.g. "lucide:settings", "tabler:home", or bare "settings" -> lucide)
//     downloaded once as crisp white RGBA PNGs via Hula Cloud's /icons/:prefix/:name.png proxy,
//     cached to disk with writefile() and loaded via getcustomasset() so ImageColor3 tints them cleanly.
//  3) Remote PNG/JPG URLs on <img src="https://..."> cached automatically via request() + writefile() + getcustomasset().
//  4) BuilderSans-safe Unicode glyph fallbacks when running in standard Roblox Studio without custom asset APIs.

export interface ResolvedIcon {
	kind: "image" | "glyph";
	value: string;
}

export interface RemoteIconOptions {
	/** Base URL serving /<prefix>/<name>.png (e.g. "http://127.0.0.1:4181/icons"). */
	baseUrl: string;
	/** Default Iconify icon set when no "prefix:" is specified (defaults to "lucide"). */
	defaultPrefix?: string;
	/** Local folder used by writefile() / getcustomasset() (defaults to "hula-icons"). */
	cacheFolder?: string;
	/** Rasterized icon resolution in pixels (defaults to 64). */
	size?: number;
}

interface HttpResponseLike {
	Success?: boolean;
	StatusCode?: number;
	Body?: string;
}

interface HttpRequestOpts {
	Url: string;
	Method?: string;
	Headers?: Record<string, string>;
	Body?: string;
}

declare const request: ((opts: HttpRequestOpts) => HttpResponseLike) | undefined;
declare const http_request: ((opts: HttpRequestOpts) => HttpResponseLike) | undefined;
declare const writefile: ((filePath: string, data: string) => void) | undefined;
declare const isfile: ((filePath: string) => boolean) | undefined;
declare const isfolder: ((folderPath: string) => boolean) | undefined;
declare const makefolder: ((folderPath: string) => void) | undefined;
declare const getcustomasset: ((filePath: string) => string) | undefined;

export const DEFAULT_ICON_NAMES: readonly string[] = [
	"check",
	"x",
	"close",
	"chevron-down",
	"chevron-up",
	"chevron-left",
	"chevron-right",
	"chevrons-up-down",
	"arrow-left",
	"arrow-right",
	"arrow-up",
	"arrow-down",
	"plus",
	"minus",
	"search",
	"menu",
	"more-horizontal",
	"more-vertical",
	"circle",
	"dot",
	"info",
	"alert-circle",
	"alert-triangle",
	"star",
	"heart",
	"calendar",
	"clock",
	"settings",
	"user",
	"sun",
	"moon",
	"panel",
	"sidebar",
	"loader",
	"spinner",
	"copy",
	"trash",
	"edit",
];

// Builder Sans safe fallbacks for common shadcn / Lucide icons.
const DEFAULT_GLYPHS: Record<string, string> = {
	check: "√",
	x: "×",
	close: "×",
	"chevron-down": "▼",
	"chevron-up": "▲",
	"chevron-left": "‹",
	"chevron-right": "›",
	"chevrons-up-down": "↕",
	"arrow-left": "←",
	"arrow-right": "→",
	"arrow-up": "↑",
	"arrow-down": "↓",
	plus: "+",
	minus: "−",
	search: "⌕",
	menu: "≡",
	"more-horizontal": "•••",
	"more-vertical": "⋮",
	circle: "●",
	dot: "•",
	info: "i",
	"alert-circle": "!",
	"alert-triangle": "!",
	star: "★",
	heart: "♥",
	calendar: "▤",
	clock: "◔",
	settings: "⚙",
	user: "●",
	sun: "☀",
	moon: "☾",
	panel: "□",
	sidebar: "▤",
	loader: "○",
	spinner: "○",
	copy: "□",
	trash: "×",
	edit: "◇",
	"sliders-horizontal": "≡",
	keyboard: "▤",
	terminal: ">",
	home: "□",
	shield: "◇",
	"layout-dashboard": "⊞",
	activity: "∿",
	radar: "◎",
	"layout-grid": "▦",
	"maximize-2": "⛶",
	"minimize-2": "◱",
	"locate-fixed": "⊕",
	video: "▷",
	camera: "◎",
	eye: "◉",
	"eye-off": "◌",
	code: "</>",
	cpu: "⊞",
	box: "□",
	layers: "≡",
	folder: "▤",
	file: "▤",
	wrench: "⚙",
	sparkles: "✦",
	compass: "◎",
	flame: "▲",
	globe: "◎",
	lock: "■",
	unlock: "□",
	bell: "●",
	bookmark: "▤",
	rocket: "↗",
	target: "⊕",
	palette: "◉",
	music: "♪",
	gamepad: "◈",
	"gamepad-2": "◈",
	bug: "◆",
	database: "≡",
	cloud: "○",
	server: "≡",
	link: "∞",
	key: "◇",
	hash: "#",
	tag: "◇",
	package: "□",
	puzzle: "◈",
	gauge: "◔",
	users: "●",
	play: "›",
	pause: "‖",
	square: "■",
	"refresh-cw": "←",
	"rotate-ccw": "←",
	zap: "★",
	crosshair: "+",
	"corner-down-left": "←",
	"arrow-up-right": "↗",
};

// Map common short Hula icon names to their canonical Lucide Iconify names.
const LUCIDE_ALIASES: Record<string, string> = {
	close: "x",
	dot: "circle",
	panel: "layout-panel-left",
	sidebar: "panel-left",
	spinner: "loader-circle",
	edit: "pencil",
	trash: "trash-2",
};

function getHttpRequestFn(): ((opts: HttpRequestOpts) => HttpResponseLike) | undefined {
	if (typeIs(request, "function")) return request;
	if (typeIs(http_request, "function")) return http_request;
	return undefined;
}

function hasCustomAssetApi(): boolean {
	return typeIs(writefile, "function") && typeIs(getcustomasset, "function") && getHttpRequestFn() !== undefined;
}

function hashString(input: string): string {
	let h = 5381;
	for (let i = 1; i <= input.size(); i++) {
		h = (h * 33 + string.byte(input, i)[0]) % 2147483647;
	}
	return string.format("%x", h);
}

function sanitizeSegment(raw: string): string {
	return raw.lower().gsub("[^a-z0-9%-]", "")[0];
}

function splitIconSpec(raw: string, defaultPrefix: string): [string, string] {
	const lowered = raw.lower();
	const [colonIdx] = lowered.find(":", 1, true);
	if (colonIdx !== undefined && colonIdx > 1) {
		const prefix = sanitizeSegment(lowered.sub(1, colonIdx - 1));
		const name = sanitizeSegment(lowered.sub(colonIdx + 1));
		return [prefix !== "" ? prefix : defaultPrefix, name];
	}
	const clean = sanitizeSegment(lowered);
	const mapped = defaultPrefix === "lucide" ? (LUCIDE_ALIASES[clean] ?? clean) : clean;
	return [defaultPrefix, mapped];
}

export class IconRegistry {
	private readonly assets = new Map<string, string>();
	private readonly glyphs = new Map<string, string>();
	private readonly urlAssets = new Map<string, string>();
	private readonly pending = new Set<string>();
	private readonly failed = new Set<string>();
	private readonly listeners = new Map<string, Set<() => void>>();

	private remoteBaseUrl: string | undefined;
	private defaultPrefix = "lucide";
	private cacheFolder = "hula-icons";
	private iconSize = 64;
	private folderReady = false;

	constructor() {
		for (const [k, v] of pairs(DEFAULT_GLYPHS)) this.glyphs.set(k as string, v as string);
		// Auto-adopt Hula Cloud's Iconify PNG proxy when launched via loader.luau
		const globalBase = (_G as Record<string, unknown>).__HulaIconBaseUrl;
		if (typeIs(globalBase, "string") && globalBase !== "") {
			this.remoteBaseUrl = globalBase.gsub("/+$", "")[0];
		}
	}

	/** Configures automatic Iconify PNG fetching + local disk caching via writefile() & getcustomasset(). */
	configureRemote(opts: RemoteIconOptions) {
		this.remoteBaseUrl = opts.baseUrl.gsub("/+$", "")[0];
		if (opts.defaultPrefix !== undefined && opts.defaultPrefix !== "") this.defaultPrefix = opts.defaultPrefix;
		if (opts.cacheFolder !== undefined && opts.cacheFolder !== "") this.cacheFolder = opts.cacheFolder;
		if (opts.size !== undefined && opts.size >= 16) this.iconSize = math.clamp(math.round(opts.size), 16, 256);
		this.failed.clear();
	}

	/** Registers a Roblox image asset ("rbxassetid://..." or getcustomasset()) for an icon name. */
	registerAsset(name: string, assetId: string) {
		const key = name.lower();
		this.assets.set(key, assetId);
		this.notify(key);
	}

	/** Registers a fallback text glyph for an icon name. */
	registerGlyph(name: string, glyph: string) {
		this.glyphs.set(name.lower(), glyph);
	}

	/** Subscribes to completion of an async icon or remote image download. */
	subscribe(key: string, cb: () => void): () => void {
		const norm = key.lower();
		let set = this.listeners.get(norm);
		if (set === undefined) {
			set = new Set();
			this.listeners.set(norm, set);
		}
		set.add(cb);
		return () => {
			set?.delete(cb);
			if (set !== undefined && set.size() === 0) this.listeners.delete(norm);
		};
	}

	/** Resolves an icon by name (supports "lucide:settings", "tabler:home", or bare "settings"). */
	resolve(name: string | undefined): ResolvedIcon | undefined {
		if (name === undefined || name === "") return undefined;
		const key = name.lower();
		const directAsset = this.assets.get(key);
		if (directAsset !== undefined) return { kind: "image", value: directAsset };

		// Try Iconify remote PNG cache (disk sync check, then async fetch via request + writefile + getcustomasset)
		const baseUrl = this.resolveRemoteBaseUrl();
		if (baseUrl !== undefined) {
			const [prefix, iconName] = splitIconSpec(key, this.defaultPrefix);
			if (iconName !== "") {
				if ((_G as Record<string, unknown>).__HulaBrowserIcons === true) {
					return { kind: "image", value: `${baseUrl}/${prefix}/${iconName}.svg` };
				}
				if (hasCustomAssetApi()) {
					const cacheKey = `${prefix}:${iconName}`;
					const cachedAsset = this.assets.get(cacheKey);
					if (cachedAsset !== undefined) return { kind: "image", value: cachedAsset };

					const filePath = `${this.cacheFolder}/${prefix}_${iconName}_${this.iconSize}.png`;
					const diskAsset = this.tryReadDiskAsset(filePath);
					if (diskAsset !== undefined) {
						this.assets.set(key, diskAsset);
						this.assets.set(cacheKey, diskAsset);
						return { kind: "image", value: diskAsset };
					}

					if (!this.pending.has(cacheKey) && !this.failed.has(cacheKey)) {
						this.fetchAndCache(`${baseUrl}/${prefix}/${iconName}.png?size=${this.iconSize}`, filePath, [key, cacheKey], false);
					}
				}
			}
		}

		const glyph = this.glyphs.get(key) ?? this.glyphs.get(splitIconSpec(key, this.defaultPrefix)[1]);
		if (glyph !== undefined) return { kind: "glyph", value: glyph };
		return { kind: "glyph", value: "◆" };
	}

	/** Resolves a remote http(s):// image URL via request() + writefile() + getcustomasset(). */
	resolveUrl(url: string | undefined): string {
		if (url === undefined || url === "") return "";
		const isHttp = url.sub(1, 8) === "https://" || url.sub(1, 7) === "http://";
		if (!isHttp) return url;
		if (!hasCustomAssetApi()) return url;

		const key = url.lower();
		const cached = this.urlAssets.get(key);
		if (cached !== undefined) return cached;

		const filePath = `${this.cacheFolder}/img_${hashString(url)}.png`;
		const diskAsset = this.tryReadDiskAsset(filePath);
		if (diskAsset !== undefined) {
			this.urlAssets.set(key, diskAsset);
			return diskAsset;
		}

		if (!this.pending.has(key) && !this.failed.has(key)) {
			this.fetchAndCache(url, filePath, [key], true);
		}
		return "";
	}

	/** Resolves Hula Cloud's 9-slice soft Gaussian drop shadow PNG via getcustomasset() (undefined if unavailable). */
	resolveShadowAsset(): string | undefined {
		const baseUrl = this.resolveRemoteBaseUrl();
		if (baseUrl === undefined || !hasCustomAssetApi()) return undefined;
		const key = "__shadow_9slice__";
		const cached = this.urlAssets.get(key);
		if (cached !== undefined) return cached;
		const filePath = `${this.cacheFolder}/shadow_9slice_128.png`;
		const diskAsset = this.tryReadDiskAsset(filePath);
		if (diskAsset !== undefined) {
			this.urlAssets.set(key, diskAsset);
			return diskAsset;
		}
		if (!this.pending.has(key) && !this.failed.has(key)) {
			const origin = baseUrl.gsub("/icons$", "")[0];
			this.fetchAndCache(`${origin}/assets/shadow-9slice.png`, filePath, [key], true);
		}
		return undefined;
	}

	/** Rasterizes and caches arbitrary inline multi-color SVG markup via Hula Cloud /icons/svg + getcustomasset(). */
	resolveInlineSvg(svgMarkup: string, size = 128): string | undefined {
		if (svgMarkup === "") return undefined;
		const baseUrl = this.resolveRemoteBaseUrl();
		if (baseUrl === undefined || !hasCustomAssetApi()) return undefined;
		const hash = hashString(`${size}:${svgMarkup}`);
		const key = `svg:${hash}`;
		const cached = this.urlAssets.get(key);
		if (cached !== undefined) return cached;
		const filePath = `${this.cacheFolder}/svg_${hash}_${size}.png`;
		const diskAsset = this.tryReadDiskAsset(filePath);
		if (diskAsset !== undefined) {
			this.urlAssets.set(key, diskAsset);
			return diskAsset;
		}
		if (!this.pending.has(key) && !this.failed.has(key)) {
			const reqFn = getHttpRequestFn();
			if (reqFn === undefined || !typeIs(writefile, "function") || !typeIs(getcustomasset, "function")) return undefined;
			this.pending.add(key);
			task.spawn(() => {
				const safeSvg = svgMarkup.gsub("\\", "\\\\")[0].gsub('"', '\\"')[0].gsub("\n", " ")[0].gsub("\r", "")[0];
				const payload = `{"svg":"${safeSvg}","size":${size}}`;
				const [okPost, rawPost] = pcall(reqFn, {
					Url: `${baseUrl}/svg`,
					Method: "POST",
					Headers: { "Content-Type": "application/json" },
					Body: payload,
				});
				const postRes = okPost && typeIs(rawPost, "table") ? (rawPost as HttpResponseLike) : undefined;
				const body = postRes?.Body;
				const [pngUrl] = typeIs(body, "string") ? body.match('"url"%s*:%s*"([^"]+)"') : [undefined];
				if (typeIs(pngUrl, "string") && pngUrl !== "") {
					this.pending.delete(key);
					this.fetchAndCache(pngUrl, filePath, [key], true);
					return;
				}
				this.pending.delete(key);
				this.failed.add(key);
			});
		}
		return undefined;
	}

	private resolveRemoteBaseUrl(): string | undefined {
		if (this.remoteBaseUrl !== undefined) return this.remoteBaseUrl;
		const globalBase = (_G as Record<string, unknown>).__HulaIconBaseUrl;
		if (typeIs(globalBase, "string") && globalBase !== "") {
			this.remoteBaseUrl = globalBase.gsub("/+$", "")[0];
			return this.remoteBaseUrl;
		}
		return undefined;
	}

	private ensureCacheFolder() {
		if (this.folderReady) return;
		this.folderReady = true;
		if (typeIs(makefolder, "function")) {
			const exists = typeIs(isfolder, "function") ? pcall(isfolder, this.cacheFolder)[1] === true : false;
			if (!exists) pcall(makefolder, this.cacheFolder);
		}
	}

	private tryReadDiskAsset(filePath: string): string | undefined {
		if (!typeIs(isfile, "function") || !typeIs(getcustomasset, "function")) return undefined;
		const [okCheck, exists] = pcall(isfile, filePath);
		if (!okCheck || exists !== true) return undefined;
		const [okAsset, assetId] = pcall(getcustomasset, filePath);
		if (okAsset && typeIs(assetId, "string") && assetId !== "") return assetId;
		return undefined;
	}

	private fetchAndCache(url: string, filePath: string, keys: string[], isImageUrl: boolean) {
		const reqFn = getHttpRequestFn();
		if (reqFn === undefined || !typeIs(writefile, "function") || !typeIs(getcustomasset, "function")) return;
		for (const k of keys) this.pending.add(k);

		task.spawn(() => {
			const [okReq, rawRes] = pcall(reqFn, {
				Url: url,
				Method: "GET",
				Headers: { "ngrok-skip-browser-warning": "true" },
			});
			const res = okReq && typeIs(rawRes, "table") ? (rawRes as HttpResponseLike) : undefined;
			const status = res !== undefined ? (tonumber(res.StatusCode) ?? 200) : 500;
			const body = res?.Body;
			const succeeded = res !== undefined && res.Success !== false && status < 400 && typeIs(body, "string") && body.size() > 8;

			if (succeeded && body !== undefined) {
				this.ensureCacheFolder();
				const [okWrite] = pcall(writefile, filePath, body);
				if (okWrite) {
					const [okAsset, assetId] = pcall(getcustomasset, filePath);
					if (okAsset && typeIs(assetId, "string") && assetId !== "") {
						for (const k of keys) {
							this.pending.delete(k);
							if (isImageUrl) this.urlAssets.set(k, assetId);
							else this.assets.set(k, assetId);
							this.notify(k);
						}
						return;
					}
				}
			}

			for (const k of keys) {
				this.pending.delete(k);
				this.failed.add(k);
			}
		});
	}

	private notify(key: string) {
		const set = this.listeners.get(key);
		if (set === undefined) return;
		for (const cb of set) cb();
	}
}
