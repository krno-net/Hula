// Pack Iconify sets into sprite sheets, upload them to Roblox for everyone to use, and write the registry modules.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, win32 } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "dist", "icons");
const registryDir = join(root, "packages", "cli", "registry", "icons");
const iconify = "https://raw.githubusercontent.com/iconify/icon-sets/master";
const roblox = "https://apis.roblox.com";

// 48px icons stay sharp at Hula's 2x scale. The 4px gap keeps neighbors from bleeding in when a sheet is scaled down.
export const layout = { sheet: 1024, size: 48, cell: 52, columns: 19 };
const perSheet = layout.columns ** 2;
// Studio limits how much source one script holds, so long name lists span several modules.
const maxNames = 150_000;
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Licenses that would restrict the games using the icons. */
export const isRestricted = (license) => /(^|-)NC(-|$)|^A?GPL/.test(license?.spdx ?? "");

// Icon bodies are outside data. Refuse links that could pull a file into a public image, and styles that would reach other icons.
const unsafe = /<(?:image|text|style|script|foreignObject|!)|\bon[a-z]+\s*=|href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)|@import/i;
// A still renderer shows the first frame, which is often blank.
const animated = /<(?:animate|animateTransform|animateMotion|set)\b/i;
// Roblox moderates a whole sheet at once, and a rejected sheet is a warning on the uploader's account.
// So leave out drugs, alcohol, tobacco and adult icons, and anything about religion, culture, nationality, gender or politics.
// shortcut: matches English names only. Look at a set before uploading it, and add a word when moderation rejects a sheet.
const countries = [];
for (let code = 0; code < 26 * 26; code++) {
	const region = String.fromCharCode(65 + Math.floor(code / 26), 65 + (code % 26));
	const name = new Intl.DisplayNames("en", { type: "region", fallback: "none" }).of(region);
	if (name) countries.push(name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, ""));
}
const words = `
	cannabis marijuana weed bong vape vaping cigars? cigarettes? smoking smoke-free tobacco hookah shisha
	beers? wines? wineglass cocktails? liquor alcohol whiske?y vodka martini champagne sake drunk glass-mug beer-?mug
	sex sexual nude penis vagina condoms? contracepti(?:on|ve) middle-finger reversed-hand-with-middle-finger-extended nazi
	pornhub xhamster xvideos onlyfans fansly grindr
	relig(?:ion|ions|ious) faith god gods deity pray praying prayer worship bless(?:ed|ing)? holy saint priest pastor pope nun monk
	christ christening (?:latin|orthodox|celtic|bible|jesus|religious)-cross cross-(?:latin|orthodox|celtic|christian) crucifix rosary communion
	(?:star-(?:of-)?)?david(?:-star)? jew torah menorah hanuk+iah? hanuk+ah chanukah dreidel challah kosher kippah yarmulke
	allah kaaba mecca eid ramadh?an halal minaret star-(?:and-)?crescent crescent-(?:and-)?star
	om ankh khanda shankh pankha diwali yin ying yinyang tao taoism shinto torii pagoda pentagram satan devil demon angel
	hands-folded folded-hands hands-together hand-metal sign-of-the-horns fish-symbol ichthys moon-(?:and-)?stars? stars?-(?:and-)?moon
	zodiac astrolog(?:y|ical) horoscope aries taurus gemini capricorn sagittarius scorpio aquarius pisces ophiuchus emirati
	temple shrine totem tribal native cultur(?:e|es|al) ethnic(?:ity)? rac(?:ism|ist|ial) kwanzaa christmas x-?mas easter lunar-new-year
	turban hijab niqab burqa headscarf veil kimono sari skin-tones? tone[1-6]
	gender[a-z]* agender bigender intersex non-?binary male female mars venus pride rainbow gay queer lgbt[a-z]* pregnan(?:t|cy)
	arab(?:ic|ia|ian)? hebrew chinese japanese korean korea indian hindi russian african asian european latino latina
	kanji hiragana katakana furigana hangul pinyin
	politic(?:s|al) democrat republican elections? electoral vote votes voting protest immigration refugees? slave fascis[tm] hammer-(?:and-)?sickle
	flags?-(?:for-)?[a-z]{2} [a-z]{2}-flag usa uk
`.trim().split(/\s+/);
const disallowed = new RegExp(
	`(?:^|-)(?:${[...words, ...countries].join("|")})(?=[-\\d]|$)`
	+ "|swastik|islam|muslim|bible|quran|koran|church|mosque|synagogue|jesus|christian|buddh|hindu|sikh|jewish|judai|transgender|homosexual|lesbian|palestin|confederate",
);
/** Whether a name belongs to a subject that must never be uploaded. */
export const isSensitive = (name) => disallowed.test(name);
/** Flag, emoji and holiday sets are mostly these subjects, so they are skipped whole. */
export const isSensitiveSet = (info) => /flag|emoji|holiday/i.test(`${info.category} ${info.name}`);

/** Splits an Iconify set into drawable icons, plain aliases and skipped names. */
export function readIcons(data) {
	const icons = new Map();
	const aliases = [];
	const skipped = [];
	const resolve = (name, seen = new Set()) => {
		if (Object.hasOwn(data.icons, name)) return { root: name, plain: true, icon: data.icons[name] };
		const alias = Object.hasOwn(data.aliases ?? {}, name) ? data.aliases[name] : undefined;
		if (!alias || seen.has(name)) return undefined;
		const parent = resolve(alias.parent, seen.add(name));
		if (!parent) return undefined;
		const { parent: _, hidden: __, ...own } = alias;
		if (Object.keys(own).length === 0) return parent;
		return {
			root: name,
			plain: false,
			icon: {
				...parent.icon,
				...own,
				rotate: ((parent.icon.rotate ?? 0) + (own.rotate ?? 0)) % 4,
				hFlip: Boolean(parent.icon.hFlip) !== Boolean(own.hFlip),
				vFlip: Boolean(parent.icon.vFlip) !== Boolean(own.vFlip),
			},
		};
	};
	for (const name of [...Object.keys(data.icons), ...Object.keys(data.aliases ?? {})].sort()) {
		const found = resolve(name);
		if (!found || !slug.test(name) || isSensitive(name) || isSensitive(found.root) || unsafe.test(found.icon.body) || animated.test(found.icon.body)) skipped.push(name);
		else if (found.root !== name) aliases.push([name, found.root]);
		else icons.set(name, found.icon);
	}
	return { icons, aliases: aliases.filter(([, target]) => icons.has(target)), skipped };
}

function cellSvg(icon, data, index) {
	const width = icon.width ?? data.width ?? 16;
	const height = icon.height ?? data.height ?? 16;
	const [cx, cy] = [(icon.left ?? data.left ?? 0) + width / 2, (icon.top ?? data.top ?? 0) + height / 2];
	const turns = icon.rotate ?? 0;
	const [w, h] = turns % 2 ? [height, width] : [width, height];
	const flip = [icon.hFlip ? -1 : 1, icon.vFlip ? -1 : 1];
	// Icons share one document here, so keep each icon's ids to itself.
	const body = icon.body
		.replace(/\bid="([^"]+)"/g, `id="i${index}-$1"`)
		.replace(/(url\(\s*["']?#|href\s*=\s*["']#)/g, `$1i${index}-`);
	const position = index % perSheet;
	const inset = (layout.cell - layout.size) / 2;
	const x = (position % layout.columns) * layout.cell + inset;
	const y = Math.floor(position / layout.columns) * layout.cell + inset;
	const turned = turns || icon.hFlip || icon.vFlip;
	return `<svg x="${x}" y="${y}" width="${layout.size}" height="${layout.size}" viewBox="${cx - w / 2} ${cy - h / 2} ${w} ${h}">${
		turned ? `<g transform="translate(${cx} ${cy}) rotate(${turns * 90}) scale(${flip}) translate(${-cx} ${-cy})">${body}</g>` : body
	}</svg>`;
}

// shortcut: cells follow name order, so an updated set uploads as new sheets. Keep old cell positions if uploads become scarce.
/** Lays a set out on sheets. Returns the SVG of each sheet and the names in cell order. */
export function layoutSet(data) {
	const { icons, aliases, skipped } = readIcons(data);
	const cells = [...icons.values()].map((icon, index) => cellSvg(icon, data, index));
	const sheets = [];
	for (let i = 0; i < cells.length; i += perSheet) {
		sheets.push(
			`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${layout.sheet}" height="${layout.sheet}" color="#fff">${cells.slice(i, i + perSheet).join("")}</svg>`,
		);
	}
	return { sheets, names: [...icons.keys(), ...aliases.map((pair) => pair.join("="))], skipped };
}

function render(svg, png, palette) {
	const [source, raw] = [`${png}.svg`, `${png}.raw.png`];
	writeFileSync(source, svg);
	execFileSync("resvg", ["--width", String(layout.sheet), "--height", String(layout.sheet), source, raw], { stdio: "pipe" });
	// White under the transparent edges stops dark fringes once Roblox tints and scales the icon.
	const whiten = palette ? [] : ["-channel", "RGB", "-evaluate", "set", "100%", "+channel"];
	execFileSync("magick", [raw, ...whiten, "-strip", `PNG32:${png}`], { stdio: "pipe" });
	rmSync(source);
	rmSync(raw);
}

export function packSet(data, dir) {
	const { sheets, names, skipped } = layoutSet(data);
	if (!slug.test(data.prefix) || sheets.length === 0) throw new Error(`${data.prefix}: no usable icons`);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	const { name, author, license, palette = false } = data.info;
	const set = {
		prefix: data.prefix,
		info: { name, author, license },
		palette,
		names,
		sheets: sheets.map((svg, i) => {
			const hash = createHash("sha256").update(svg).digest("hex");
			// The hash in the name keeps an old copy of the folder from being uploaded as the new sheet.
			const file = `sheet-${i + 1}-${hash.slice(0, 8)}.png`;
			render(svg, join(dir, file), palette);
			return { file, hash };
		}),
	};
	writeFileSync(join(dir, "set.json"), JSON.stringify(set));
	return { set, skipped };
}

/** TypeScript modules for a set whose sheets are all uploaded. */
export function registryModules(set, assetIds) {
	const chunks = [""];
	for (const name of set.names) {
		if (chunks.at(-1).length + name.length >= maxNames) chunks.push("");
		chunks[chunks.length - 1] += (chunks.at(-1) && " ") + name;
	}
	const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
	const { name, author, license } = set.info;
	const files = Object.fromEntries(chunks.map((names, i) => [`names-${i + 1}.ts`, `export const names = ${JSON.stringify(names)};\n`]));
	files["index.ts"] = [
		"// Generated by scripts/icon-library.mjs. Keep this credit with the icons.",
		`// ${oneLine(name)} by ${oneLine(author?.name)} (${oneLine(author?.url)}). ${oneLine(license?.title)} license: ${oneLine(license?.url)}`,
		'import type { IconSet } from "@hula/core";',
		...chunks.map((_, i) => `import { names as names${i + 1} } from "./names-${i + 1}";`),
		"",
		`export const ${set.prefix.replace(/-(.)/g, (_, c) => c.toUpperCase())}Icons: IconSet = {`,
		`	prefix: ${JSON.stringify(set.prefix)},`,
		`	size: ${layout.size},`,
		`	cell: ${layout.cell},`,
		`	columns: ${layout.columns},`,
		...(set.palette ? ["	palette: true,"] : []),
		`	names: [${chunks.map((_, i) => `names${i + 1}`).join(", ")}],`,
		`	sheets: [\n${assetIds.map((id) => `		"rbxassetid://${id}",`).join("\n")}\n	],`,
		"};",
		"",
	].join("\n");
	return files;
}

/** Sends Open Cloud requests with an API key. `send` is replaceable for tests. */
export function keyTransport(key, send = fetch) {
	return async (method, path, { json, form, file } = {}) => {
		let body = json && JSON.stringify(json);
		if (file) {
			body = new FormData();
			body.set("request", JSON.stringify(form));
			body.set("fileContent", new Blob([readFileSync(file)], { type: "image/png" }), "sheet.png");
		}
		const response = await send(`${roblox}${path}`, {
			method,
			body,
			headers: { "x-api-key": key, ...(json && { "Content-Type": "application/json" }) },
			signal: AbortSignal.timeout(60_000),
		});
		return { status: response.status, text: await response.text(), retryAfter: response.headers.get("retry-after") };
	};
}

/** Sends Open Cloud requests through a signed-in Studio, so no API key is needed. `callTool` runs one Studio MCP tool. */
export function studioTransport(callTool, studioId) {
	return async (method, endpoint, { json, form, file } = {}) => {
		const scopes = endpoint.startsWith("/asset-permissions-api") ? ["asset-permissions:write"] : [method === "GET" ? "asset:read" : "asset:write"];
		const text = await callTool("open_cloud_invoke", {
			studio_id: studioId,
			method,
			endpoint,
			scopes,
			...((json || form) && { body: JSON.stringify(json ?? { request: form }) }),
			...(file && { files: [{ name: "fileContent", path: file, contentType: "image/png" }] }),
		});
		// Studio answers "GET https://... -> 200 OK", a blank line and the response body.
		const [, status, rest] = /^[A-Z]+ \S+ -> (\d{3})[^\n]*\n*([^]*)$/.exec(text) ?? [];
		if (!status) throw new Error(`Studio: ${text.slice(0, 400)}`);
		return { status: Number(status), text: rest };
	};
}

/** Starts a Studio MCP server and connects to the open place whose name contains `placeName`. */
export async function openStudio(command, placeName) {
	const server = spawn(command, [], { stdio: ["pipe", "pipe", "ignore"] });
	const waiting = new Map();
	const fail = (error) => {
		for (const { reject } of waiting.values()) reject(error);
		waiting.clear();
	};
	server.on("error", fail);
	server.on("exit", () => fail(new Error("the Studio MCP server closed")));
	server.stdin.on("error", fail);
	createInterface({ input: server.stdout }).on("line", (line) => {
		let message;
		try {
			message = JSON.parse(line);
		} catch {
			return;
		}
		waiting.get(message.id)?.resolve(message);
		waiting.delete(message.id);
	});
	let id = 0;
	const request = async (method, params) => {
		const key = ++id;
		let timer;
		const reply = new Promise((resolve, reject) => {
			waiting.set(key, { resolve, reject });
			timer = setTimeout(() => reject(new Error("Studio did not answer")), 120_000);
		});
		server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: key, method, params })}\n`);
		const { result, error } = await reply.finally(() => {
			clearTimeout(timer);
			waiting.delete(key);
		});
		if (error) throw new Error(`Studio: ${error.message}`);
		return result;
	};
	const callTool = async (name, args) => (await request("tools/call", { name, arguments: args })).content?.[0]?.text ?? "";
	const close = () => {
		server.stdin.end();
		setTimeout(() => server.kill(), 3000).unref();
		server.unref();
		server.stdin.unref();
		server.stdout.unref();
	};
	try {
		await request("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "hula-icon-library", version: "1" } });
		server.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
		let studios = [];
		// Open places register a few seconds after the server starts.
		for (let attempt = 0; attempt < 15 && studios.length !== 1; attempt++) {
			await new Promise((done) => setTimeout(done, 1000));
			studios = JSON.parse(await callTool("list_roblox_studios", {})).studios.filter((s) => s.name?.includes(placeName));
		}
		if (studios.length !== 1) throw new Error(`${studios.length} open Studio places match "${placeName}"`);
		return { send: studioTransport(callTool, studios[0].id), close };
	} catch (error) {
		close();
		throw error;
	}
}

const pauseFor = (ms) => new Promise((done) => setTimeout(done, ms));

/** The Open Cloud calls the library needs, over either transport. */
export function robloxClient(send, wait = pauseFor) {
	async function call(method, path, options) {
		for (let attempt = 1; ; attempt++) {
			const { status, text, retryAfter } = await send(method, path, options);
			if (status >= 200 && status < 300) return JSON.parse(text);
			const pause = Number(retryAfter ?? 30);
			if (status === 429 && attempt < 5 && pause <= 120) {
				await wait(pause * 1000);
				continue;
			}
			const hint = status === 429 ? " Upload limit reached. Run the same command later to continue." : "";
			throw new Error(`Roblox answered ${status} for ${path}: ${text.slice(0, 400)}${hint}`);
		}
	}
	return {
		wait,
		async create(creator, displayName, description, file) {
			const { path } = await call("POST", "/assets/v1/assets", {
				file,
				// expectedPrice 0 makes Roblox refuse the upload instead of charging Robux.
				form: {
					assetType: "Image",
					displayName,
					description,
					creationContext: { creator, expectedPrice: 0 },
					// A draft is reviewed before it is public, and a minor problem costs the account less. Sharing it later publishes it.
					published: false,
				},
			});
			if (!/^operations\/[\w-]+$/.test(path ?? "")) throw new Error("Roblox did not return an upload operation");
			return path;
		},
		operation: (path) => call("GET", `/assets/v1/${path}`),
		asset: (id) => call("GET", `/assets/v1/assets/${id}`),
		/** Lets everyone use the images, and throws unless Roblox confirms it for each one. */
		async share(ids) {
			for (let i = 0; i < ids.length; i += 50) {
				const batch = ids.slice(i, i + 50);
				const result = await call("PATCH", "/asset-permissions-api/v1/assets/permissions", {
					json: { subjectType: "All", subjectId: "", action: "Use", requests: batch.map((id) => ({ assetId: Number(id) })) },
				});
				const open = new Set((result.successAssetIds ?? []).map(String));
				for (const { assetId, code } of result.errors ?? []) if (code === "PublicAssetCannotBeGrantedTo") open.add(String(assetId));
				const closed = batch.filter((id) => !open.has(id));
				if (closed.length > 0) throw new Error(`Roblox did not make these images public: ${closed.join(", ")}`);
			}
		},
		async quotas(userId) {
			const { assetQuotas = [] } = await call("GET", `/cloud/v2/users/${userId}/asset-quotas?maxPageSize=100`);
			return assetQuotas.filter((q) => q.assetType === "IMAGE" && q.quotaType === "RATE_LIMIT_UPLOAD");
		},
	};
}

/**
 * Uploads a packed set one sheet at a time, each only after Roblox approved the one before. `uploads` maps sheet hashes to progress, and `save` runs after each change so a rerun continues.
 * Returns the asset IDs, or undefined while Roblox is still reviewing a sheet.
 */
export async function uploadSet(set, sheetPath, client, creator, uploads, save) {
	const { name, author, license } = set.info;
	// Roblox replaces a description that holds a link with "#". The registry files keep the license link.
	const credit = `${name} by ${author?.name}. ${license?.title} license.`.slice(0, 1000);
	for (const [i, sheet] of set.sheets.entries()) {
		const entry = (uploads[sheet.hash] ??= {});
		if (entry.approved) continue;
		const isNew = !entry.assetId;
		if (!entry.operation) {
			entry.operation = await client.create(creator, `Hula icons ${set.prefix} ${i + 1}`.slice(0, 50), credit, sheetPath(sheet.file));
			save();
		}
		for (let attempt = 0; !entry.assetId; attempt++) {
			const { done, error, response } = await client.operation(entry.operation);
			if (error) {
				delete uploads[sheet.hash];
				save();
				throw new Error(`${set.prefix} ${sheet.file}: ${error.message}`);
			}
			if (done && !/^\d+$/.test(String(response?.assetId))) throw new Error(`${set.prefix} ${sheet.file}: Roblox returned no asset ID`);
			if (done) entry.assetId = String(response.assetId);
			else if (attempt === 30) throw new Error(`${set.prefix} ${sheet.file}: still processing. Run the same command later to continue.`);
			else await client.wait(2000);
		}
		save();
		for (let attempt = 0; !entry.approved; attempt++) {
			const { moderationResult, isPublished } = await client.asset(entry.assetId);
			const state = moderationResult?.moderationState;
			if (state === "Rejected") throw new Error(`${set.prefix} ${sheet.file}: Roblox moderation rejected image ${entry.assetId}`);
			if (isNew && isPublished) throw new Error(`${set.prefix} ${sheet.file}: Roblox published image ${entry.assetId} instead of keeping a draft. Turn on Draft Status for the account or group that owns the images.`);
			entry.approved = state === "Approved";
			if (!entry.approved && attempt === 30) return undefined;
			if (!entry.approved) await client.wait(10_000);
		}
		save();
	}
	const ids = set.sheets.map((sheet) => uploads[sheet.hash].assetId);
	await client.share(ids);
	return ids;
}

async function getJson(path) {
	const response = await fetch(`${iconify}/${path}`, { signal: AbortSignal.timeout(120_000) });
	if (!response.ok) throw new Error(`Iconify answered ${response.status} for ${path}`);
	return response.json();
}

async function pack(prefixes, all) {
	const collections = await getJson("collections.json");
	const unknown = prefixes.filter((prefix) => !Object.hasOwn(collections, prefix));
	if (unknown.length > 0) throw new Error(`unknown Iconify set: ${unknown.join(", ")}`);
	const failed = [];
	for (const prefix of all ? Object.keys(collections) : prefixes) {
		if (isRestricted(collections[prefix].license)) {
			console.log(`${prefix}: skipped, ${collections[prefix].license.title} would restrict games using it`);
			continue;
		}
		if (isSensitiveSet(collections[prefix])) {
			rmSync(join(outDir, prefix), { recursive: true, force: true });
			console.log(`${prefix}: skipped, flag, emoji and holiday sets are not uploaded`);
			continue;
		}
		try {
			const { set, skipped } = packSet(await getJson(`json/${prefix}.json`), join(outDir, prefix));
			console.log(`${prefix}: ${set.names.length} names on ${set.sheets.length} sheets, ${skipped.length} left out`);
		} catch (error) {
			if (!all) throw error;
			failed.push(prefix);
			console.error(`${prefix}: ${error.message}`);
		}
	}
	if (failed.length > 0) throw new Error(`could not pack: ${failed.join(", ")}`);
}

async function upload(prefixes, creator, client, studioFiles) {
	const statePath = join(outDir, "uploads.json");
	const uploads = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
	const save = () => {
		writeFileSync(`${statePath}.tmp`, JSON.stringify(uploads, null, "\t"));
		renameSync(`${statePath}.tmp`, statePath);
	};
	for (const prefix of prefixes) {
		const dir = join(outDir, prefix);
		if (!slug.test(prefix) || !existsSync(join(dir, "set.json"))) throw new Error(`${prefix}: run pack first`);
		const set = JSON.parse(readFileSync(join(dir, "set.json"), "utf8"));
		const sensitive = set.names.flatMap((entry) => entry.split("=")).filter(isSensitive);
		if (isSensitiveSet(set.info) || sensitive.length > 0) throw new Error(`${prefix}: holds icons that must not be uploaded (${sensitive.slice(0, 5).join(", ")}). Run pack again.`);
		const ids = await uploadSet(set, (file) => (studioFiles ? win32.join(studioFiles, prefix, file) : join(dir, file)), client, creator, uploads, save);
		if (!ids) {
			console.log(`${prefix}: uploaded, waiting for Roblox review. Run the same command later to finish.`);
			return;
		}
		const target = join(registryDir, prefix);
		rmSync(target, { recursive: true, force: true });
		mkdirSync(target, { recursive: true });
		for (const [file, source] of Object.entries(registryModules(set, ids))) writeFileSync(join(target, file), source);
		console.log(`${prefix}: ${ids.length} public sheets, written to packages/cli/registry/icons/${prefix}`);
	}
}

const usage = `usage:
  node scripts/icon-library.mjs pack <set...> | --all
  node scripts/icon-library.mjs quota --user <id>
  node scripts/icon-library.mjs upload <set...> | --all  --user <id> | --group <id>

Add --studio "<place name>" to go through an open Studio place, with its MCP server's path in STUDIO_MCP.
If Studio sees the packed sets at another path, as under Wine, set STUDIO_FILES to that folder as Studio lists it.
Otherwise upload and quota read an Open Cloud key from ROBLOX_API_KEY.`;

async function main([command, ...args]) {
	const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
	const [userId, groupId, place] = [option("--user"), option("--group"), option("--studio")];
	const all = args.includes("--all");
	const prefixes = args.filter((arg) => arg !== "--all");
	const isId = (id) => /^\d+$/.test(id ?? "");
	if (command === "pack" && (all || prefixes.length > 0)) return pack(prefixes, all);
	const quota = command === "quota" && isId(userId);
	const uploading = command === "upload" && (all || prefixes.length > 0) && isId(userId) !== isId(groupId);
	if (!quota && !uploading) throw new Error(usage);
	const { ROBLOX_API_KEY: key, STUDIO_MCP: studioMcp } = process.env;
	if (place && !studioMcp) throw new Error("set STUDIO_MCP to the path of Studio's MCP server");
	if (!place && !key) throw new Error("set ROBLOX_API_KEY to an Open Cloud key with asset:read, asset:write and asset-permissions:write");
	const studio = place && (await openStudio(studioMcp, place));
	const client = robloxClient(studio ? studio.send : keyTransport(key));
	try {
		if (quota) {
			const quotas = await client.quotas(userId);
			if (quotas.length === 0) console.log("Roblox lists no image upload limit for this account");
			for (const q of quotas) console.log(`images: ${q.usage ?? 0} of ${q.capacity} used per ${String(q.period).toLowerCase()}, resets ${q.usageResetTime}`);
			return;
		}
		const packed = () => readdirSync(outDir).filter((name) => existsSync(join(outDir, name, "set.json")));
		await upload(all ? packed() : prefixes, isId(groupId) ? { groupId } : { userId }, client, place && process.env.STUDIO_FILES);
	} finally {
		studio?.close();
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	main(process.argv.slice(2)).catch((error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
