// Measure text with the advance widths the host read from real font files.
import { setTextMetrics, type TextStyle } from "../index";

export interface FontFace {
	/** Lowercase family name as it appears in a Roblox family path, such as buildersans. */
	family: string;
	css: string;
	weight: number;
	/** Letter size as a share of TextSize, which Roblox applies to the whole line. */
	em: number;
	/** Advance per UTF-16 unit in em. 0 means the font has no such letter. */
	advances: Float32Array;
}

let faces: FontFace[] = [];

function facesOf(robloxFamily: string): FontFace[] {
	const name = robloxFamily.toLowerCase().replace(/^.*\/|\.json$/g, "");
	const match = faces.filter((face) => face.family === name);
	if (match.length) return match;
	const mono = /mono|code|inconsolata/.test(name);
	const fallback = faces.filter((face) => face.family === (mono ? "robotomono" : "buildersans"));
	return fallback.length ? fallback : faces;
}

export function installFonts(list: FontFace[]): void {
	faces = list;
	if (!list.length) return;
	const pick = ({ family, weight }: TextStyle) =>
		facesOf(family).reduce((best, face) => (Math.abs(face.weight - weight) < Math.abs(best.weight - weight) ? face : best));
	setTextMetrics({
		width(text, style) {
			const face = pick(style);
			let sum = 0;
			for (let i = 0; i < text.length; i++) sum += face.advances[text.charCodeAt(i)] || 0.5;
			return sum * face.em * style.size;
		},
		lineHeight: ({ size }) => size,
	});
}

export function cssFont(robloxFamily: string): { css: string; em: number } {
	const face = facesOf(robloxFamily)[0];
	return face ? { css: `"${face.css}", sans-serif`, em: face.em } : { css: "sans-serif", em: 0.8 };
}
