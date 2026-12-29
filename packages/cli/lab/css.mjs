// Find CSS that Hula drops without a word, so an effect that never appears has an explanation.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const registry = fileURLToPath(new URL("../registry/", import.meta.url));
const supportedParts = new Set(["::-webkit-slider-thumb", "::placeholder", "::backdrop"]);
// These change nothing a player could see in Roblox.
const harmless = /^(--|-webkit-|-moz-|-ms-)|^(will-change|user-select|box-sizing|color-scheme|touch-action|resize|contain|isolation|appearance|text-rendering|scroll-behavior|outline-style|border-style|position-try-fallbacks|flex-flow)$/;
const longhand = /^(border-(top|right|bottom|left)(-(width|style|color))?|border-(top|bottom)-(left|right)-radius|border-(block|inline)-(start|end)|(margin|padding)-(block|inline)(-(start|end))?|overflow-[xy]|outline-(width|color|offset)|transition-behavior)$/;
const instead = {
	"letter-spacing": "Roblox has no letter spacing.", filter: "Use a semi-transparent fill.", "backdrop-filter": "Use a semi-transparent fill.",
	"clip-path": "Use an image with transparency.", "mask-image": "Use an image with transparency.", "grid-template-areas": "Place items with columns and order.",
	"grid-template-rows": "Set the height of the items.", float: "Use flex.", "transform-origin": "Boxes scale from their center. Ones that size to their content, and boxes in a row or column, scale from the top left.",
	"text-wrap": "Set a max-width.", "background-image": "Use an img element.", "mix-blend-mode": "Use a semi-transparent fill.",
};

const plain = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
// Web fonts that Hula maps to a Roblox font, and names that mean the default.
const standIns = ["mono", "inter", "gotham", "builder", "jetbrains", "fira", "sansserif", "systemui", "uisansserif", "inherit", "initial", "unset"];

const blank = (text) => text.replace(/[^\n]/g, " ");

/** One line per property or selector that has no effect, with the places it is used. */
export function ignoredCss(styles, { properties, selectors, fonts = [] }) {
	const known = new Set(properties);
	const pseudos = new Set(selectors.flatMap((item) => item.match(/:{1,2}[a-z-]+/g) ?? []));
	const families = [...fonts.map(plain), ...standIns];
	const found = new Map();
	const note = (what, path, css, at) => {
		if (!found.has(what)) found.set(what, []);
		found.get(what).push(`${path}.css:${css.slice(0, at).split("\n").length}`);
	};
	for (const { path, css } of styles) {
		// Copies from the component library are checked where they are made.
		const original = registry + path + ".css";
		if (existsSync(original) && readFileSync(original, "utf8") === css) continue;
		const bare = css.replace(/\/\*[\s\S]*?\*\//g, blank);
		for (const match of bare.matchAll(/font-family\s*:\s*([^;{}]+)/gi)) {
			const names = match[1].split(",").map(plain);
			if (!match[1].includes("var(") && !names.some((name) => families.some((family) => name === family || (standIns.includes(family) && name.includes(family))))) note(`font-family: ${match[1].trim()}`, path, css, match.index);
		}
		const text = bare.replace(/"[^"\n]*"|'[^'\n]*'/g, (quoted) => '"' + blank(quoted.slice(2)) + '"');
		for (const match of text.matchAll(/(?<=^|[;{}])\s*([a-z-]+)\s*:([^;{}]*)(?=[;}])/gi)) {
			const name = match[1].toLowerCase();
			const at = match.index + match[0].indexOf(match[1]);
			if (/(radial|conic)-gradient\(/.test(match[2])) note(/radial/.test(match[2]) ? "radial-gradient()" : "conic-gradient()", path, css, at);
			else if (!known.has(name) && !longhand.test(name) && !harmless.test(name)) note(name, path, css, at);
		}
		for (const match of text.matchAll(/([^;{}]+)\{/g)) {
			if (match[1].trim().startsWith("@")) continue;
			for (const pseudo of match[1].matchAll(/::?[a-z-]+/g)) {
				if (!pseudos.has(pseudo[0]) && !pseudos.has(":" + pseudo[0])) if (!supportedParts.has(pseudo[0])) note(pseudo[0], path, css, match.index + pseudo.index);
			}
		}
	}
	return [...found].map(([what, places]) => `- ${what} (${places.slice(0, 3).join(", ")}${places.length > 3 ? ` and ${places.length - 3} more` : ""})${instead[what] ? ": " + instead[what] : what.startsWith("font-family") ? ": No such font in Roblox. The css guide lists the names." : ""}`);
}
