// Read letter widths from the fonts of a local Studio install. Fonts are never copied or shipped.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir, platform } from "node:os";
import { basename, join } from "node:path";

const weights = { thin: 100, extralight: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, heavy: 900, black: 900 };

/** Paths that match a pattern with * inside folder and file names. fs.globSync needs Node 22. */
function matching(pattern) {
	const [root, ...parts] = pattern.replaceAll("\\", "/").split("/");
	return parts.reduce((found, part) => found.flatMap((dir) => {
		if (!part.includes("*")) return existsSync(`${dir}/${part}`) ? [`${dir}/${part}`] : [];
		const name = new RegExp(`^${part.split("*").map((text) => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
		try {
			return readdirSync(dir + "/").filter((entry) => name.test(entry)).map((entry) => `${dir}/${entry}`);
		} catch {
			return []; // Not a folder, or not ours to read.
		}
	}), [root]);
}

function studioFonts() {
	if (process.env.HULA_FONTS) return process.env.HULA_FONTS;
	const home = homedir();
	const wine = "drive_c/users/*/AppData/Local/Roblox/Versions/*/content/fonts";
	const patterns = {
		win32: [join(process.env.LOCALAPPDATA ?? home, "Roblox/Versions/*/content/fonts")],
		darwin: ["/Applications/RobloxStudio.app/Contents/Resources/content/fonts"],
	}[platform()] ?? [`${home}/.local/share/*/prefixes/*/${wine}`, `${home}/.var/app/*/data/*/prefixes/*/${wine}`, `${home}/.*/runtime/pfx/${wine}`];
	for (const pattern of patterns) {
		const found = matching(pattern).filter((dir) => existsSync(join(dir, "families"))).sort();
		if (found.length) return found.at(-1);
	}
}

function systemFont() {
	const known = ["C:/Windows/Fonts/segoeui.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf"].find((path) => existsSync(path));
	if (known) return known;
	try {
		const file = execFileSync("fc-match", ["-f", "%{file}", "Inter,sans-serif:fontformat=TrueType"], { encoding: "utf8", timeout: 3000 });
		return /\.[ot]tf$/i.test(file) && existsSync(file) ? file : undefined;
	} catch {}
}

/** Advance widths in em, and the share of a line that one em takes. */
export function readFont(file) {
	const data = readFileSync(file);
	const tables = {};
	for (let i = 0; i < data.readUInt16BE(4); i++) {
		const at = 12 + i * 16;
		tables[data.toString("latin1", at, at + 4)] = data.readUInt32BE(at + 8);
	}
	const { head, hhea, hmtx, cmap } = tables;
	const unit = data.readUInt16BE(head + 18);
	const line = data.readInt16BE(hhea + 4) - data.readInt16BE(hhea + 6);
	const count = data.readUInt16BE(hhea + 34);
	const advance = (glyph) => data.readUInt16BE(hmtx + Math.min(glyph, count - 1) * 4) / unit;
	const advances = new Float32Array(65536);
	for (let i = 0; i < data.readUInt16BE(cmap + 2); i++) {
		const sub = cmap + data.readUInt32BE(cmap + 8 + i * 8);
		const format = data.readUInt16BE(sub);
		if (format === 12) {
			for (let g = 0; g < data.readUInt32BE(sub + 12); g++) {
				const at = sub + 16 + g * 12;
				const start = data.readUInt32BE(at), end = Math.min(data.readUInt32BE(at + 4), 65535), glyph = data.readUInt32BE(at + 8);
				for (let code = start; code <= end; code++) advances[code] = advance(glyph + code - start);
			}
		} else if (format === 4) {
			const size = data.readUInt16BE(sub + 6);
			const ends = sub + 14, starts = ends + size + 2, deltas = starts + size, offsets = deltas + size;
			for (let s = 0; s < size; s += 2) {
				const start = data.readUInt16BE(starts + s), end = data.readUInt16BE(ends + s);
				const delta = data.readUInt16BE(deltas + s), offset = data.readUInt16BE(offsets + s);
				for (let code = start; code <= end && code < 65535; code++) {
					const raw = offset ? data.readUInt16BE(offsets + s + offset + (code - start) * 2) : code;
					const glyph = raw || !offset ? (raw + delta) & 65535 : 0;
					if (glyph) advances[code] = advance(glyph);
				}
			}
		}
	}
	return { em: unit / line, advances };
}

/** The default fonts plus every Roblox family the project names. */
export function loadFonts(projectText) {
	const dir = studioFonts();
	const faces = [];
	const add = (file, family, weight) => {
		try {
			faces.push({ family, css: `hula-${family}`, weight, file, ...readFont(file) });
		} catch {} // An unreadable face leaves the others in use.
	};
	if (!dir) {
		const file = systemFont();
		if (file) add(file, "buildersans", 400);
		return { faces, source: file ? `${basename(file)} instead of Builder Sans, because no Roblox Studio install was found` : "estimated widths, because no usable font was found" };
	}
	const text = projectText.toLowerCase().replaceAll(/[\s_-]/g, "");
	for (const file of matching(join(dir, "families/*.json"))) {
		const family = basename(file, ".json").toLowerCase();
		if (!["buildersans", "robotomono"].includes(family) && !text.includes(family)) continue;
		for (const face of JSON.parse(readFileSync(file, "utf8")).faces) {
			const local = /^rbxasset:\/\/(fonts\/[\w-]+\.[ot]tf)$/.exec(face.assetId ?? "")?.[1];
			const path = local && join(dir, "..", local);
			if (path && existsSync(path) && face.style === "normal") add(path, family, face.weight ?? weights[face.name?.toLowerCase()] ?? 400);
		}
	}
	return { faces, source: "Studio fonts" };
}

export function fontCss(faces) {
	return faces.map(({ css, weight, file }) =>
		`@font-face{font-family:"${css}";font-weight:${weight};src:url(data:font/${file.endsWith("otf") ? "otf" : "ttf"};base64,${readFileSync(file).toString("base64")})}`).join("\n");
}
