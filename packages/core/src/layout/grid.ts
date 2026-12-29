// Resolve CSS grid tracks into column weights and a wrapping mode.
import { parseLength, splitTop, trim, type LenContext } from "../css/values";

export interface GridTemplate {
	/** Number of columns. */
	columns: number;
	/** Per-column flex grow weight (0 for auto/fixed, >0 for Nfr). */
	fr: number[];
	/** Fixed column widths in pixels, with 0 for the others. Left out when no column is fixed. */
	px?: number[];
	/** True when all columns are equal (e.g. repeat(3, 1fr) or repeat(8, 88px)), enabling multi-row wrapping. */
	uniform: boolean;
}

/** Parses common CSS grid-template-columns values: "auto 1fr", "1fr auto", "repeat(3, 1fr)", "repeat(2, minmax(0, 1fr))". */
export function parseGridColumns(value: string | undefined, ctx: LenContext = { em: 16, rem: 16 }): GridTemplate | undefined {
	if (value === undefined) return undefined;
	const raw = trim(value).lower();
	if (raw === "" || raw === "none") return undefined;

	const fr: number[] = [];
	const px: number[] = [];
	for (const track of splitTop(raw, " ")) {
		const [count, body] = track.match("^repeat%(%s*(%d+)%s*,%s*(.+)%)$");
		const repeats = count !== undefined ? tonumber(count) : 1;
		const tracks = typeIs(body, "string") ? splitTop(body, " ") : [track];
		const weights = tracks.map(trackWeight);
		const sizes = tracks.map((one) => {
			const size = parseLength(one, ctx);
			return size !== undefined && size.pct === 0 ? size.px : 0;
		});
		// Bound expansion of author-supplied repeats before allocating any copies.
		if (repeats === undefined || repeats < 1 || weights.size() === 0 || fr.size() + repeats * weights.size() > 1024) return undefined;
		for (let i = 0; i < repeats; i++) {
			for (const weight of weights) fr.push(weight);
			for (const size of sizes) px.push(size);
		}
	}
	if (fr.size() === 0) return undefined;
	const fixed = px.some((size) => size > 0);
	const uniform = (fr[0] > 0 && fr.every((weight) => weight === fr[0])) || (px[0] > 0 && px.every((size) => size === px[0]));
	return { columns: fr.size(), fr, px: fixed ? px : undefined, uniform };
}

function trackWeight(track: string): number {
	const [range] = track.match("^minmax%((.+)%)$");
	const maximum = typeIs(range, "string") ? splitTop(range, ",")[1] : track;
	if (maximum === undefined) return 0;
	const [n] = trim(maximum).match("^(%d*%.?%d+)fr$");
	return n !== undefined ? tonumber(n) ?? 0 : 0;
}
