// Combine CSS transform functions and individual transform properties for placement and paint.
import type { Computed } from "../css/cascade";
import { parseLength, splitTop, trim, type Len, type LenContext } from "../css/values";

export interface Transform {
	x: Len;
	y: Len;
	scale: number;
	/** degrees */
	rotate: number;
}

const ZERO: Len = { px: 0, pct: 0 };
/** No transform. */
export const STILL: Transform = { x: ZERO, y: ZERO, scale: 1, rotate: 0 };

/** Reads transform (translate, scale, rotate functions) plus the individual translate/scale/rotate properties. */
export function readTransform(c: Computed, ctx: LenContext): Transform {
	const t: Transform = { x: ZERO, y: ZERO, scale: 1, rotate: 0 };
	const len = (v: string | undefined) => (v !== undefined ? (parseLength(trim(v), ctx) ?? ZERO) : ZERO);
	const add = (a: Len, b: Len): Len => ({ px: a.px + b.px, pct: a.pct + b.pct });
	const transform = c.props.get("transform");
	if (transform !== undefined && transform !== "none") {
		for (const [fn, args] of transform.gmatch("([%a%d]+)(%b())")) {
			const parts = splitTop((args as string).sub(2, -2), ",");
			switch ((fn as string).lower()) {
				case "translate":
					t.x = add(t.x, len(parts[0]));
					t.y = add(t.y, len(parts[1]));
					break;
				case "translatex":
					t.x = add(t.x, len(parts[0]));
					break;
				case "translatey":
					t.y = add(t.y, len(parts[0]));
					break;
				case "scale":
				case "scalex":
				case "scaley":
					t.scale *= tonumber(trim(parts[0] ?? "1")) ?? 1;
					break;
				case "rotate":
				case "rotatez":
					t.rotate += angle(parts[0] ?? "0");
					break;
			}
		}
	}
	const translate = c.props.get("translate");
	if (translate !== undefined && translate !== "none") {
		const parts = splitTop(translate, " ");
		t.x = add(t.x, len(parts[0]));
		t.y = add(t.y, len(parts[1]));
	}
	const scale = c.props.get("scale");
	if (scale !== undefined && scale !== "none") t.scale *= tonumber(splitTop(scale, " ")[0]) ?? 1;
	const rotate = c.props.get("rotate");
	if (rotate !== undefined && rotate !== "none") t.rotate += angle(rotate);
	// Inside a list a relative box moves from its own place, as a translate does. shortcut: a percentage there, which counts
	// the parent's size, does nothing.
	if (c.props.get("position") === "relative") {
		const offset = (near: string, far: string): Len => {
			const from = parseLength(c.props.get(near) ?? "", ctx);
			return { px: from !== undefined ? from.px : -len(c.props.get(far)).px, pct: 0 };
		};
		t.x = add(t.x, offset("left", "right"));
		t.y = add(t.y, offset("top", "bottom"));
	}
	return t;
}

function angle(text: string): number {
	const v = trim(text).lower();
	const [n, unit] = v.match("^(%-?%d*%.?%d+)(%a*)$") as LuaTuple<[string?, string?]>;
	const value = tonumber(n) ?? 0;
	if (unit === "turn") return value * 360;
	if (unit === "rad") return math.deg(value);
	if (unit === "grad") return value * 0.9;
	return value;
}
