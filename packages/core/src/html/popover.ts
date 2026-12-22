// The popover API, invoker commands and dialog triggers: what opens what, and where an anchored popover goes.
import type { Computed } from "../css/cascade";
import { parseLength, splitTop, trim } from "../css/values";
import type { Transform } from "../layout/transform";

/** An element that can be opened by id: a <dialog>, a [popover] or a <details>. */
export interface Opener {
	set: (open: boolean, modal?: boolean) => void;
	isOpen: () => boolean;
	host: () => GuiObject | undefined;
	/** Light dismiss: an auto popover closes on a click outside it or Escape. */
	auto: boolean;
}

export type Action = "toggle" | "show" | "hide" | "modal";

/** What a click on this element asks for: open, close or toggle the element with id `target`. */
export function invocation(attr: (name: string) => string | undefined): { target: string; action: Action } | undefined {
	const popoverTarget = attr("popovertarget");
	if (popoverTarget !== undefined) {
		const how = attr("popovertargetaction");
		return { target: popoverTarget, action: how === "show" ? "show" : how === "hide" ? "hide" : "toggle" };
	}
	const commandFor = attr("commandfor");
	const command = attr("command");
	if (commandFor !== undefined && command !== undefined) {
		const action: Action | undefined =
			command === "show-modal"
				? "modal"
				: command === "close" || command === "request-close" || command === "hide-popover"
					? "hide"
					: command === "show-popover"
						? "show"
						: command === "toggle-popover"
							? "toggle"
							: undefined;
		return action !== undefined ? { target: commandFor, action } : undefined;
	}
	// dropdown.js: the trigger toggles its menu popover.
	const dropdown = attr("data-dropdown-trigger");
	if (dropdown !== undefined) return { target: dropdown, action: "toggle" };
	// shadcn-html's dialog.js, alert-dialog.js and sheet.js: these buttons call showModal() on the dialog they name.
	for (const name of ["data-dialog-trigger", "data-alert-dialog-trigger", "data-sheet-trigger"]) {
		const target = attr(name);
		if (target !== undefined) return { target, action: "modal" };
	}
	return undefined;
}

/** shadcn-html's close buttons: they close the dialog they sit in. */
export function closesDialog(attr: (name: string) => string | undefined): boolean {
	return attr("data-dialog-close") !== undefined || attr("data-alert-dialog-close") !== undefined || attr("data-sheet-close") !== undefined;
}

/** A popover opened at a point (a context menu): its top-left corner there. */
export function pointPlacement(point: Vector2, overlay: GuiObject, scale = 1): LuaTuple<[UDim2, Vector2]> {
	return $tuple(
		UDim2.fromOffset((point.X - overlay.AbsolutePosition.X) / scale, (point.Y - overlay.AbsolutePosition.Y) / scale),
		new Vector2(0, 0),
	);
}

export function inside(gui: GuiObject | undefined, point: Vector2): boolean {
	if (gui === undefined || gui.Parent === undefined) return false;
	const p = gui.AbsolutePosition;
	const s = gui.AbsoluteSize;
	return point.X >= p.X && point.X <= p.X + s.X && point.Y >= p.Y && point.Y <= p.Y + s.Y;
}

function px(c: Computed, name: string): number {
	const v = c.props.get(name);
	if (v === undefined) return 0;
	return parseLength(v, { em: c.fontSize, rem: 16 })?.px ?? 0;
}

/** One axis of position-area: before the anchor, after it, centered on it, or spanning from one of its edges. */
type Track = "before" | "after" | "center" | "span-before" | "span-after";

function readArea(value: string): [Track, Track] {
	let row: Track | undefined;
	let col: Track | undefined;
	const words = splitTop(trim(value), " ").map((w) => trim(w));
	const assignSide = (w: string, alignEdge: boolean) => {
		if (w === "top" || w === "block-start") row = alignEdge ? "span-after" : "before";
		else if (w === "bottom" || w === "block-end") row = alignEdge ? "span-before" : "after";
		else if (w === "left" || w === "inline-start") col = alignEdge ? "span-after" : "before";
		else if (w === "right" || w === "inline-end") col = alignEdge ? "span-before" : "after";
		else if (w === "span-top") row = "span-before";
		else if (w === "span-bottom") row = "span-after";
		else if (w === "span-left") col = "span-before";
		else if (w === "span-right") col = "span-after";
	};
	// In shadcn-html's popover.css, 2-keyword areas like "bottom left" (data-align="start") or "bottom right"
	// (data-align="end") mean: word 0 is the side outside the anchor, word 1 aligns flush with that edge of the anchor.
	const twoPlain = words.size() === 2 && words[0].sub(1, 5) !== "span-" && words[1].sub(1, 5) !== "span-";
	words.forEach((w, i) => assignSide(w, twoPlain && i === 1));
	// One keyword ("bottom") spans the other axis, which centers the box on the anchor.
	return [row ?? "center", col ?? "center"];
}

/** Start and anchor point along one axis. `gapBefore`/`gapAfter` are the margins facing the anchor. */
function along(track: Track, start: number, size: number, gapBefore: number, gapAfter: number): [number, number] {
	switch (track) {
		case "before":
			return [start - gapBefore, 1];
		case "after":
			return [start + size + gapAfter, 0];
		case "span-before":
			return [start + size, 1];
		case "span-after":
			return [start, 0];
		default:
			return [start + size / 2, 0.5];
	}
}

const FLIP: Record<Track, Track> = { before: "after", after: "before", center: "center", "span-before": "span-after", "span-after": "span-before" };

/**
 * Where a popover anchored to `anchor` goes, from position-area (and anchor() in top/left), as Position and AnchorPoint
 * in `overlay`. Undefined when the popover does not use anchor positioning.
 */
export function anchorPlacement(
	c: Computed,
	t: Transform,
	anchor: GuiObject,
	overlay: GuiObject,
	own: Vector2 | undefined,
	scale = 1,
): [UDim2, Vector2] | undefined {
	// An array, not $tuple: roblox-ts keeps only the first value of a LuaTuple typed as part of a union.
	const area = c.props.get("position-area");
	const topValue = c.props.get("top") ?? "";
	const leftValue = c.props.get("left") ?? "";
	const usesAnchorFn = topValue.find("anchor(", 1, true)[0] !== undefined || leftValue.find("anchor(", 1, true)[0] !== undefined;
	if (area === undefined && !usesAnchorFn) return undefined;

	const origin = overlay.AbsolutePosition;
	const a = anchor.AbsolutePosition.sub(origin).div(scale);
	const size = anchor.AbsoluteSize.div(scale);
	const view = overlay.AbsoluteSize.div(scale);
	const ownScaled = own !== undefined ? own.div(scale) : undefined;
	const [mt, mr, mb, ml] = [px(c, "margin-top"), px(c, "margin-right"), px(c, "margin-bottom"), px(c, "margin-left")];

	let x: [number, number];
	let y: [number, number];
	if (area !== undefined) {
		let [row, col] = readArea(area);
		y = along(row, a.Y, size.Y, mb, mt);
		x = along(col, a.X, size.X, mr, ml);
		// position-try-fallbacks: flip to the other side when the box would leave the viewport.
		const tries = c.props.get("position-try-fallbacks") ?? "";
		if (ownScaled !== undefined) {
			const top = y[0] - ownScaled.Y * y[1];
			if (tries.find("flip-block", 1, true)[0] !== undefined && (top < 0 || top + ownScaled.Y > view.Y)) {
				row = FLIP[row];
				y = along(row, a.Y, size.Y, mb, mt);
			}
			const left = x[0] - ownScaled.X * x[1];
			if (tries.find("flip-inline", 1, true)[0] !== undefined && (left < 0 || left + ownScaled.X > view.X)) {
				col = FLIP[col];
				x = along(col, a.X, size.X, mr, ml);
			}
		}
	} else {
		// top: anchor(bottom); left: anchor(left) and the like.
		const edge = (value: string, start: number, length: number) => {
			const [side] = value.match("anchor%(%s*([%w%-]+)");
			if (side === "bottom" || side === "right" || side === "end") return start + length;
			if (side === "center") return start + length / 2;
			return start;
		};
		y = [usesAnchorFn && topValue !== "" ? edge(topValue, a.Y, size.Y) + mt : a.Y + size.Y + mt, 0];
		x = [leftValue.find("anchor(", 1, true)[0] !== undefined ? edge(leftValue, a.X, size.X) + ml : a.X + ml, 0];
	}
	// translate in px moves the box; in % it shifts by its own size, which AnchorPoint does.
	return [UDim2.fromOffset(x[0] + t.x.px, y[0] + t.y.px), new Vector2(x[1] - t.x.pct, y[1] - t.y.pct)];
}
