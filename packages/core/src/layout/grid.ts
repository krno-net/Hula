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

	const [repCount, repTrack] = raw.match("^repeat%(%s*(%d+)%s*,%s*(.+)%)$") as LuaTuple<[string?, string?]>;
	if (repCount !== undefined && repTrack !== undefined) {
		const n = math.max(tonumber(repCount) ?? 1, 1);
		const fr: number[] = [];
		for (let i = 0; i < n; i++) fr.push(1);
		return { columns: n, fr, uniform: true };
	}

	const tracks = splitTop(raw, " ");
	if (tracks.size() === 0) return undefined;
	const fr: number[] = [];
	let allEqual = true;
	for (const track of tracks) {
		const [n] = track.match("^(%d*%.?%d+)fr$");
		if (n !== undefined) {
			fr.push(tonumber(n) ?? 1);
		} else if (track.find("1fr", 1, true)[0] !== undefined) {
			fr.push(1);
		} else {
			fr.push(0);
		}
		if (fr[fr.size() - 1] !== fr[0]) allEqual = false;
	}
	return { columns: tracks.size(), fr, uniform: allEqual && fr[0] > 0 };
}
