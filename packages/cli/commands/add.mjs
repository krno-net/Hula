// Validate the full selection before copying any registry files.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

// Pair matching styles and components, and offer each icon set as "icons/<prefix>". Documentation never becomes an installable item.
function registryItems(registry) {
	const items = new Map([["theme", { css: join(registry, "theme.css") }]]);
	for (const f of readdirSync(join(registry, "components"))) {
		if (f.endsWith(".css")) items.set(f.slice(0, -4), { css: join(registry, "components", f) });
	}
	for (const f of readdirSync(join(registry, "ui"))) {
		if (!f.endsWith(".tsx")) continue;
		const name = f.slice(0, -4);
		items.set(name, { ...(items.get(name) ?? {}), tsx: join(registry, "ui", f) });
	}
	const icons = join(registry, "icons");
	if (existsSync(icons)) {
		for (const f of readdirSync(icons, { withFileTypes: true })) {
			if (f.isDirectory()) items.set(`icons/${f.name}`, { icons: join(icons, f.name) });
		}
	}
	return items;
}

function copy(from, dest, overwrite) {
	if (existsSync(dest) && !overwrite) {
		console.log(`skipped ${dest} (already exists, pass --overwrite to replace it)`);
		return;
	}
	mkdirSync(dirname(dest), { recursive: true });
	copyFileSync(from, dest);
	console.log(`added ${dest}`);
}

export function add(registry, args, readConfig) {
	const items = registryItems(registry);
	const names = args.includes("--all") ? [...items.keys()].filter((name) => !items.get(name).icons) : args.filter((arg) => !arg.startsWith("--"));
	const overwrite = args.includes("--overwrite");
	const available = [...items.keys()].join(", ");
	if (names.length === 0) throw new Error(`name what to add. Available: ${available}`);
	// Names come from the command line: only accept ones in the registry (no path tricks), and check all before copying any.
	const unknown = names.filter((n) => !items.has(n));
	if (unknown.length > 0) throw new Error(`unknown "${unknown.join(", ")}". Available: ${available}`);
	const config = readConfig();
	const styles = join("src", config.styles);
	const ui = join("src", config.ui ?? "client/ui");
	for (const name of names) {
		const item = items.get(name);
		if (item.css) copy(item.css, name === "theme" ? join(styles, "theme.css") : join(styles, "components", `${name}.css`), overwrite);
		if (item.tsx) copy(item.tsx, join(ui, `${name}.tsx`), overwrite);
		if (item.icons) for (const f of readdirSync(item.icons)) copy(join(item.icons, f), join(ui, name, f), overwrite);
	}
}
