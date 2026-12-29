// Serve game code in a form the running playtest can replace. Only the temporary dev project uses it.
import { dirname, isAbsolute, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { liveSource } from "./live-source.mjs";

const runtime = join(dirname(fileURLToPath(import.meta.url)), "../live");
const places = [
	{ path: ["ReplicatedStorage"], name: "shared" },
	{ path: ["StarterPlayer", "StarterPlayerScripts"], name: "client" },
	{ path: ["ServerScriptService"], name: "server" },
	{ path: ["ServerStorage"], name: "server" },
];

export const liveFiles = {
	accepts: () => true,
	read: (name, bytes) => /\.luau?$/.test(name) ? liveSource(name, bytes.toString()) : bytes,
};

// Find the compiled folders the project maps into the game, wherever they are placed.
export function liveRoots(tree, temp, server) {
	const roots = [];
	for (const place of places) {
		if (place.name === "server" && !server) continue;
		const walk = (node, path) => {
			if (!node || typeof node !== "object") return;
			const out = typeof node.$path === "string" ? posix.normalize(node.$path) : "";
			if (/^out\/./.test(out)) {
				roots.push({ node, out, path, name: place.name, dir: join(temp, "game", String(roots.length)) });
				return;
			}
			for (const [name, child] of Object.entries(node)) if (!name.startsWith("$")) walk(child, [...path, name]);
		};
		walk(place.path.reduce((node, name) => node?.[name], tree), place.path);
	}
	return roots;
}

// Rojo matches its rules against paths below the served project, so the real one is reached through `link`.
export function linkedRules({ syncRules, globIgnorePaths }, link) {
	const both = (pattern) => [pattern, posix.join(link, pattern)];
	return {
		syncRules: syncRules?.flatMap((rule) => both(rule.pattern).map((pattern, i) =>
			({ ...rule, pattern, ...(rule.exclude && { exclude: both(rule.exclude)[i] }) }))),
		globIgnorePaths: globIgnorePaths?.flatMap(both),
	};
}

// Point the game at the converted copies and add the runtime that loads them.
export function liveTree(tree, cwd, link, roots, sources) {
	if (tree.ReplicatedStorage.HulaHot) throw new Error("ReplicatedStorage.HulaHot is already in use in the Rojo project.");
	const locate = (path) => {
		const inside = relative(cwd, resolve(cwd, path));
		return inside.startsWith("..") || isAbsolute(inside) ? resolve(cwd, path) : join(link, inside);
	};
	const relocate = (node) => {
		if (!node || typeof node !== "object") return;
		if (typeof node.$path === "string") node.$path = locate(node.$path);
		else if (node.$path?.optional) node.$path = { optional: locate(node.$path.optional) };
		for (const [name, child] of Object.entries(node)) if (!name.startsWith("$")) relocate(child);
	};
	relocate(tree);
	for (const { node, dir } of roots) node.$path = dir;
	tree.ReplicatedStorage.HulaHot = {
		$path: runtime,
		$attributes: {
			Roots: JSON.stringify(roots.map(({ path, name }) => ({ path, name }))),
			Server: roots.some(({ name }) => name === "server"),
		},
		...(sources && { Sources: { $path: sources } }),
	};
	return tree;
}
