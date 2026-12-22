// Resolve CSS border radii for native corners, clipping and backdrop blur.
import type { Computed } from "../css/cascade";
import { parseLength, type LenContext } from "../css/values";

export interface CornerRadii {
	/** Max radius for Roblox UICorner. */
	udim: UDim | undefined;
	/** [topLeft, topRight, bottomRight, bottomLeft] pixel radii (or pct >= 0.5 treated as pill). */
	corners: [number, number, number, number];
	/** True when all 4 corners share the same radius. */
	uniform: boolean;
	/** Max pixel radius across all 4 corners. */
	maxPx: number;
	/** True when pill/circle (>= 50% or >= 999px). */
	isPill: boolean;
}

export function parseCornerRadii(c: Computed, ctx: LenContext): CornerRadii {
	const fallback = parseLength(c.props.get("border-radius") ?? "", ctx);
	const keys = [
		"border-top-left-radius",
		"border-top-right-radius",
		"border-bottom-right-radius",
		"border-bottom-left-radius",
	] as const;
	const lens = keys.map((k) => parseLength(c.props.get(k) ?? "", ctx) ?? fallback);
	const pxVals: [number, number, number, number] = [
		lens[0]?.px ?? 0,
		lens[1]?.px ?? 0,
		lens[2]?.px ?? 0,
		lens[3]?.px ?? 0,
	];
	let maxPx = 0;
	let maxPct = 0;
	for (let i = 0; i < 4; i++) {
		const l = lens[i];
		if (l !== undefined) {
			if (l.px > maxPx) maxPx = l.px;
			if (l.pct > maxPct) maxPct = l.pct;
		}
	}
	const uniform = pxVals[0] === pxVals[1] && pxVals[1] === pxVals[2] && pxVals[2] === pxVals[3];
	const isPill = maxPct >= 0.5 || maxPx >= 999;
	const udim = maxPx > 0 || maxPct > 0 ? new UDim(math.min(maxPct, 0.5), maxPx) : undefined;
	return { udim, corners: pxVals, uniform, maxPx, isPill };
}
