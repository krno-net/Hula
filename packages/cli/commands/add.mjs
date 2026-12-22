// Validate the full selection before copying any registry files.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

// The registry is shadcn-html's own CSS (see registry/SOURCE and registry/LICENSE-shadcn-html), plus React
// components (registry/ui) for the parts shadcn-html builds with a script that creates elements: toast, combobox...
// Each item maps to its files: { css, tsx }.
function registryItems(registry) {
	const items = new Map([["theme", { css: join(registry, "theme.css") }]]);
	for (const f of readdirSync(join(registry, "components"))) items.set(f.replace(/\.css$/, ""), { css: join(registry, "components", f) });
	for (const f of readdirSync(join(registry, "ui"))) {
		const name = f.replace(/\.tsx$/, "");
		items.set(name, { ...(items.get(name) ?? {}), tsx: join(registry, "ui", f) });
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
	const names = args.includes("--all") ? [...items.keys()] : args.filter((arg) => !arg.startsWith("--"));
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
	}
}
