// Resolve CSS grid tracks into column weights and a wrapping mode.
import { splitTop, trim } from "../css/values";

export interface GridTemplate {
	/** Number of columns. */
	columns: number;
	/** Per-column flex grow weight (0 for auto/fixed, >0 for Nfr). */
	fr: number[];
	/** True when all columns are equal (e.g. repeat(3, 1fr)), enabling multi-row wrapping. */
	uniform: boolean;
}

/** Parses common CSS grid-template-columns values: "auto 1fr", "1fr auto", "repeat(3, 1fr)", "repeat(2, minmax(0, 1fr))". */
export function parseGridColumns(value: string | undefined): GridTemplate | undefined {
	if (value === undefined) return undefined;
	const raw = trim(value).lower();
	if (raw === "" || raw === "none") return undefined;

	const fr: number[] = [];
	for (const track of splitTop(raw, " ")) {
		const [count, body] = track.match("^repeat%(%s*(%d+)%s*,%s*(.+)%)$");
		const repeats = count !== undefined ? tonumber(count) : 1;
		const weights = typeIs(body, "string") ? splitTop(body, " ").map(trackWeight) : [trackWeight(track)];
		// Bound expansion of author-supplied repeats before allocating any copies.
		if (repeats === undefined || repeats < 1 || weights.size() === 0 || fr.size() + repeats * weights.size() > 1024) return undefined;
		for (let i = 0; i < repeats; i++) {
			for (const weight of weights) fr.push(weight);
		}
	}
	if (fr.size() === 0) return undefined;
	return { columns: fr.size(), fr, uniform: fr[0] > 0 && fr.every((weight) => weight === fr[0]) };
}

function trackWeight(track: string): number {
	const [range] = track.match("^minmax%((.+)%)$");
	const maximum = typeIs(range, "string") ? splitTop(range, ",")[1] : track;
	if (maximum === undefined) return 0;
	const [n] = trim(maximum).match("^(%d*%.?%d+)fr$");
	return n !== undefined ? tonumber(n) ?? 0 : 0;
}
