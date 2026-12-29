// Browse the packed icon sets on this computer and see which ones are on Roblox.
import { createReadStream, existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layout } from "./icon-library.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const packedDir = join(here, "..", "dist", "icons");
const registry = join(here, "..", "packages", "cli", "registry");
const maxResults = 1000;

/** Lists a set's icons as { name, cell }. Aliases share the cell of the icon they point to. */
export function readCells(names) {
	const cells = new Map();
	const icons = [];
	for (const entry of names) {
		const [name, target] = entry.split("=");
		const cell = target === undefined ? cells.size : cells.get(target);
		if (target === undefined) cells.set(name, cell);
		icons.push({ name, cell, alias: target !== undefined });
	}
	return icons;
}

/** Finds icons whose name contains every word. Exact names come first, then names that start with the search. */
export function findIcons(sets, query) {
	const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
	const phrase = words.join("-");
	const found = [];
	for (const { prefix, icons } of sets) {
		const best = new Map();
		for (const { name, cell, alias } of icons) {
			if (words.length === 0 ? alias : !words.every((word) => name.includes(word))) continue;
			const rank = name === phrase ? 0 : name.startsWith(phrase) ? 1 : 2;
			if (!best.has(cell) || rank < best.get(cell).rank) best.set(cell, { prefix, name, cell, rank });
		}
		for (const icon of best.values()) found.push(icon);
	}
	if (words.length > 0) found.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length);
	return found.map(({ prefix, name, cell }) => [prefix, name, cell]);
}

/** Asset IDs of a finished upload, in sheet order. Read each time so new uploads show after a refresh. */
function uploadedSheets(prefix) {
	const file = join(registry, "icons", prefix, "index.ts");
	return existsSync(file) ? readFileSync(file, "utf8").match(/rbxassetid:\/\/\d+/g) ?? [] : [];
}

function readSets() {
	const folders = existsSync(packedDir) ? readdirSync(packedDir).filter((name) => existsSync(join(packedDir, name, "set.json"))) : [];
	return folders.map((prefix) => {
		const { info, palette, names, sheets } = JSON.parse(readFileSync(join(packedDir, prefix, "set.json"), "utf8"));
		const icons = readCells(names);
		return { prefix, info, palette, icons, sheets: sheets.map((sheet) => sheet.file), count: icons.filter((icon) => !icon.alias).length };
	}).sort((a, b) => a.info.name.localeCompare(b.info.name));
}

export function createBrowser(sets) {
	const byPrefix = new Map(sets.map((set) => [set.prefix, set]));
	const files = {
		"/": [join(here, "icon-browser.html"), "text/html; charset=utf-8"],
		"/theme.css": [join(registry, "theme.css"), "text/css; charset=utf-8"],
	};
	return createServer((request, response) => {
		const url = new URL(request.url, "http://localhost");
		const sendFile = (file, type) => {
			response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
			createReadStream(file).pipe(response);
		};
		const sendJson = (data) => {
			response.writeHead(200, { "Content-Type": "application/json" });
			response.end(JSON.stringify(data));
		};
		if (request.method === "GET") {
			if (Object.hasOwn(files, url.pathname)) return sendFile(...files[url.pathname]);
			if (url.pathname === "/api/sets") {
				return sendJson({
					layout,
					sets: sets.map(({ prefix, info, palette, count }) => ({ prefix, info, palette, count, uploaded: uploadedSheets(prefix) })),
				});
			}
			if (url.pathname === "/api/icons") {
				const prefix = url.searchParams.get("set");
				const query = (url.searchParams.get("q") ?? "").slice(0, 100);
				const scope = prefix ? sets.filter((set) => set.prefix === prefix) : sets;
				const icons = prefix || query.trim() ? findIcons(url.searchParams.has("uploaded") ? scope.filter((set) => uploadedSheets(set.prefix).length > 0) : scope, query) : [];
				return sendJson({ total: icons.length, icons: prefix ? icons : icons.slice(0, maxResults) });
			}
			const [, prefix, number] = /^\/sheets\/([a-z0-9-]+)\/(\d{1,3})\.png$/.exec(url.pathname) ?? [];
			if (byPrefix.has(prefix) && byPrefix.get(prefix).sheets[number - 1]) {
				return sendFile(join(packedDir, prefix, byPrefix.get(prefix).sheets[number - 1]), "image/png");
			}
		}
		response.writeHead(404).end();
	});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const sets = readSets();
	if (sets.length === 0) {
		console.error("No packed icon sets. Run: node scripts/icon-library.mjs pack lucide");
		process.exitCode = 1;
	} else {
		const port = Number(process.env.PORT ?? 4185);
		createBrowser(sets).listen(port, "127.0.0.1", () => console.log(`Icon browser: http://localhost:${port}`));
	}
}
