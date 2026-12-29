// Pure CSS-to-Roblox style readers, typography, sizing, layout, placement, and paint translators.
// Stateless module: zero React hooks, zero Roblox input subscriptions.
import type { Computed, StyleEngine } from "../css/cascade";
import type { El } from "../css/selector";
import { parseColor, parseLength, parseNumber, splitTop, trim, type Len, type LenContext, type Rgba } from "../css/values";
import { parseCornerRadii, type CornerRadii } from "./corners";
import { fontFamily } from "./fonts";
import { parseGridColumns, type GridTemplate } from "./grid";
import { readTransform, type Transform } from "./transform";

interface LayoutFonts {
	readonly font: Font;
	readonly mono: Font;
}

export type SelectTextProps = ReturnType<typeof selectTextProps>;

/** How a container lays out its children: block flow, inline flow (wrapping row), flex, or grid. */
export type Layout = "block" | "inline" | "row" | "column";

export interface ParentInfo {
	el: El;
	computed: Computed;
	layout: Layout;
	/** row-reverse or column-reverse: children are ordered from the last to the first. */
	reverse?: boolean;
	/** align-items: stretch on a flex container */
	stretch: boolean;
	/** The container sizes its width to its content (AutomaticSize X), so a child must not use Scale X. */
	autoWidth?: boolean;
	/** The container sizes its height to its content (AutomaticSize Y), so a child must not use Scale Y. */
	autoHeight?: boolean;
	/** Known pixel width of the container (if explicit non-percentage width), for aspect-ratio / img sizing. */
	pxWidth?: number;
	/** Inner pixel min-width of an auto-width container (e.g. context-menu min-width: 10rem), so width:100% children span full width without Scale feedback. */
	minInnerWidth?: number;
	/** Corner radius of an overflow:hidden parent (not using CanvasGroup), inherited by edge children with no radius of their own (e.g. .collapsible-trigger:hover). */
	clipRadius?: UDim;
	/** Parsed CSS grid-template-columns when the parent has display: grid / inline-grid. */
	grid?: GridTemplate;
	/** Column gap in pixels for uniform multi-column grids. */
	gridGap?: number;
}

export interface PaintKind {
	hasText: boolean;
	image: boolean;
	/** Rendered as a CanvasGroup: opacity fades the whole subtree. */
	group: boolean;
	absolute: boolean;
	ctx: LenContext;
	/** Position and AnchorPoint from anchor positioning, which replace left/top. */
	place?: [UDim2, Vector2];
	/** Known sizes of an absolute box that scales. Roblox scales around the AnchorPoint, so it moves to the center on these axes. */
	grows?: { x?: UDim; y?: UDim };
	/** The background is drawn behind the element, so boxes with a lower z-index fit between the two. */
	backless?: boolean;
}

export const WEIGHTS: Record<string, Enum.FontWeight> = {
	"100": Enum.FontWeight.Thin,
	"200": Enum.FontWeight.ExtraLight,
	"300": Enum.FontWeight.Light,
	"400": Enum.FontWeight.Regular,
	normal: Enum.FontWeight.Regular,
	"500": Enum.FontWeight.Medium,
	"600": Enum.FontWeight.SemiBold,
	"700": Enum.FontWeight.Bold,
	bold: Enum.FontWeight.Bold,
	"800": Enum.FontWeight.ExtraBold,
	"900": Enum.FontWeight.Heavy,
};

export const SIDES = ["top", "right", "bottom", "left"] as const;

export const TEXT_X = { start: Enum.TextXAlignment.Left, center: Enum.TextXAlignment.Center, end: Enum.TextXAlignment.Right };
export const H_ALIGN = { start: Enum.HorizontalAlignment.Left, center: Enum.HorizontalAlignment.Center, end: Enum.HorizontalAlignment.Right };
export const V_ALIGN = { start: Enum.VerticalAlignment.Top, center: Enum.VerticalAlignment.Center, end: Enum.VerticalAlignment.Bottom };
export const LINE_ALIGN = { start: Enum.ItemLineAlignment.Start, center: Enum.ItemLineAlignment.Center, end: Enum.ItemLineAlignment.End };

// Official Roblox Creator Store & built-in font families selectable via CSS font-family.
export function assignProps(target: Record<string, unknown>, ...sources: object[]) {
	for (const source of sources) for (const [k, v] of pairs(source as Record<string, unknown>)) target[k] = v;
}

export function prop(c: Computed, name: string): string | undefined {
	return c.props.get(name);
}

export function length(c: Computed, name: string, ctx?: LenContext): Len | undefined {
	const v = prop(c, name);
	return v !== undefined ? parseLength(v, ctx ?? { em: c.fontSize, rem: 16 }) : undefined;
}

/** Pixels for padding, gap and the like. shortcut: percentages count as 0 there; upgrade if a sheet needs them. */
export function px(c: Computed, name: string, ctx?: LenContext): number {
	return math.max(length(c, name, ctx)?.px ?? 0, 0);
}

export function colorOf(c: Computed, name: string): Rgba | undefined {
	const current = parseColor(prop(c, "color") ?? "black");
	const v = prop(c, name);
	return v !== undefined ? parseColor(v, current) : undefined;
}

export function isHidden(c: Computed): boolean {
	return prop(c, "visibility") === "hidden";
}

export function opacityOf(c: Computed): number {
	const v = prop(c, "opacity");
	if (v === undefined) return 1;
	const [pct] = v.match("^(%d*%.?%d+)%%$");
	return math.clamp(pct !== undefined ? tonumber(pct)! / 100 : (parseNumber(v) ?? 1), 0, 1);
}

export function isInlineLevel(display: string) {
	return display.sub(1, 6) === "inline";
}

export function isFlex(display: string) {
	return display === "flex" || display === "inline-flex";
}

export function isGrid(display: string) {
	return display === "grid" || display === "inline-grid";
}

/** One side's border width in pixels (0 when its style is none or hidden). */
export function sideWidth(c: Computed, side: string): number {
	const style = prop(c, `border-${side}-style`) ?? "none";
	if (style === "none" || style === "hidden") return 0;
	const w = prop(c, `border-${side}-width`) ?? "medium";
	if (w === "thin") return 1;
	if (w === "medium") return 3;
	if (w === "thick") return 5;
	return px(c, `border-${side}-width`);
}

/** Extra top/bottom padding that gives one line of text its CSS line-height (half-leading). */
export function halfLeading(c: Computed): number {
	const v = prop(c, "line-height") ?? "normal";
	const n = parseNumber(v);
	const lineHeight = v === "normal" ? c.fontSize * 1.2 : n !== undefined ? n * c.fontSize : (length(c, "line-height")?.px ?? c.fontSize);
	// shortcut: assumes a single line; multi-line text gets the leading only around the block.
	return math.max((lineHeight - c.fontSize) / 2, 0);
}

export function alignment(value: string | undefined): "start" | "center" | "end" | undefined {
	switch (value) {
		case "center":
			return "center";
		case "end":
		case "flex-end":
		case "right":
		case "self-end":
			return "end";
		case "start":
		case "flex-start":
		case "left":
		case "self-start":
		case "baseline":
			return "start";
	}
	return undefined;
}

export function flexDistribution(justify: string | undefined): Enum.UIFlexAlignment {
	if (justify === "space-between") return Enum.UIFlexAlignment.SpaceBetween;
	if (justify === "space-around") return Enum.UIFlexAlignment.SpaceAround;
	if (justify === "space-evenly") return Enum.UIFlexAlignment.SpaceEvenly;
	return Enum.UIFlexAlignment.None;
}

export function textAlignment(c: Computed, display?: string): Enum.TextXAlignment {
	if (display !== undefined && isFlex(display)) {
		const column = (prop(c, "flex-direction") ?? "row").sub(1, 6) === "column";
		return TEXT_X[alignment(prop(c, column ? "align-items" : "justify-content")) ?? "start"];
	}
	return TEXT_X[alignment(prop(c, "text-align")) ?? "start"];
}

export function fontOf(c: Computed, doc: LayoutFonts): Font {
	const named = fontFamily(prop(c, "font-family") ?? "");
	const family = named === undefined ? doc.font.Family : named === "mono" ? doc.mono.Family : named;
	const weight = (WEIGHTS[prop(c, "font-weight") ?? "400"] as Enum.FontWeight | undefined) ?? Enum.FontWeight.Regular;
	const style = prop(c, "font-style") === "italic" ? Enum.FontStyle.Italic : Enum.FontStyle.Normal;
	return new Font(family, weight, style);
}

export function resolveLineHeight(c: Computed): number | undefined {
	const raw = prop(c, "line-height");
	if (raw === undefined || raw === "normal") return undefined;
	const plain = tonumber(raw);
	if (plain !== undefined && plain > 0) return math.clamp(plain, 0.75, 3);
	const parsed = parseLength(raw, { em: c.fontSize, rem: 16 });
	if (parsed !== undefined && parsed.px > 0 && c.fontSize > 0) {
		return math.clamp(parsed.px / c.fontSize, 0.75, 3);
	}
	return undefined;
}

export function transformText(c: Computed, text: string): string {
	const t = prop(c, "text-transform");
	if (t === "uppercase") return text.upper();
	if (t === "lowercase") return text.lower();
	return text;
}

/** Keep paint separate so animated hosts get their colors from paintOf. */
export function textPaint(c: Computed, opacity: number) {
	const [color, alpha] = colorOf(c, "color") ?? [new Color3(), 1];
	return { TextColor3: color, TextTransparency: isHidden(c) ? 1 : 1 - alpha * opacity };
}

export function textProps(c: Computed, doc: LayoutFonts) {
	return { TextSize: c.fontSize, FontFace: fontOf(c, doc), LineHeight: resolveLineHeight(c) };
}

export function allowsTextWrap(c: Computed) {
	const whiteSpace = prop(c, "white-space");
	return whiteSpace !== "nowrap" && whiteSpace !== "pre";
}

/** Whether a text gives way in a row and ends in an ellipsis, as CSS does without any flex property. */
export function shrinksText(c: Computed, parent: ParentInfo): boolean {
	return (
		parent.layout === "row" &&
		!parent.autoWidth &&
		parent.grid === undefined &&
		!allowsTextWrap(c) &&
		prop(c, "text-overflow") === "ellipsis" &&
		(parseNumber(prop(c, "flex-shrink") ?? "1") ?? 1) > 0
	);
}

export function labelProps(c: Computed, doc: LayoutFonts, constrained: boolean, display?: string, align?: Enum.TextXAlignment) {
	return {
		...textProps(c, doc),
		TextXAlignment: align ?? textAlignment(c, display),
		TextWrapped: constrained && allowsTextWrap(c),
		TextTruncate: constrained && prop(c, "text-overflow") === "ellipsis" ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None,
	};
}

export function selectTextProps(c: Computed, doc: LayoutFonts, opacity: number) {
	return {
		...textProps(c, doc),
		...textPaint(c, opacity),
		TextXAlignment: Enum.TextXAlignment.Left,
		TextYAlignment: Enum.TextYAlignment.Center,
		TextWrapped: false,
		TextTruncate: Enum.TextTruncate.AtEnd,
	};
}

export function selectGlyphProps(text: SelectTextProps, sizeReduction: number, transparency = text.TextTransparency) {
	return {
		FontFace: text.FontFace,
		TextSize: math.max(text.TextSize - sizeReduction, 10),
		TextColor3: text.TextColor3,
		TextTransparency: transparency,
		TextXAlignment: Enum.TextXAlignment.Right,
		TextYAlignment: Enum.TextYAlignment.Center,
	};
}

export const isReversed = (c: Computed) => isFlex(prop(c, "display") ?? "") && (prop(c, "flex-direction") ?? "").match("%-reverse$")[0] !== undefined;

export function listLayout(layout: Layout, c: Computed, ctx: LenContext, grid?: GridTemplate, fillCross = false) {
	const textAlign = alignment(prop(c, "text-align")) ?? "start";
	if (layout === "block")
		return {
			FillDirection: Enum.FillDirection.Vertical,
			HorizontalAlignment: H_ALIGN[textAlign],
			// In a min-width auto-width block container (e.g. context-menu / dropdown / toast), HorizontalFlex.Fill stretches children to full menu width without Scale-1 feedback.
			// Never set HorizontalFlex.Fill without a min-width anchor, or Roblox squishes wider children (e.g. buttons in .demo-stack).
			HorizontalFlex: fillCross ? Enum.UIFlexAlignment.Fill : Enum.UIFlexAlignment.None,
			ItemLineAlignment: fillCross ? Enum.ItemLineAlignment.Stretch : Enum.ItemLineAlignment.Start,
			Padding: new UDim(),
		};
	if (layout === "inline")
		return {
			FillDirection: Enum.FillDirection.Horizontal,
			Wraps: allowsTextWrap(c),
			HorizontalAlignment: H_ALIGN[textAlign],
			VerticalAlignment: Enum.VerticalAlignment.Center,
			ItemLineAlignment: Enum.ItemLineAlignment.Center,
			Padding: new UDim(),
		};
	const row = layout === "row";
	const justify = prop(c, "justify-content");
	const along = alignment(justify) ?? "start";
	// A reversed container starts at the far end.
	const main = !isReversed(c) || along === "center" ? along : along === "start" ? "end" : "start";
	const alignItems = prop(c, "align-items") ?? "normal";
	const cross = alignment(alignItems);
	const distribution = flexDistribution(justify);
	const wraps = grid !== undefined ? grid.uniform : prop(c, "flex-wrap") === "wrap";
	return {
		FillDirection: row ? Enum.FillDirection.Horizontal : Enum.FillDirection.Vertical,
		Wraps: wraps,
		Padding: new UDim(0, px(c, row ? "column-gap" : "row-gap", ctx)),
		HorizontalAlignment: H_ALIGN[row ? main : (cross ?? "start")],
		VerticalAlignment: V_ALIGN[row ? (cross ?? "start") : main],
		HorizontalFlex: row ? distribution : fillCross && cross === undefined ? Enum.UIFlexAlignment.Fill : Enum.UIFlexAlignment.None,
		VerticalFlex: row ? Enum.UIFlexAlignment.None : distribution,
		// A fixed-width column stretches items via scale-1 widths; a min-width auto-width column uses HorizontalFlex.Fill + Stretch safely.
		ItemLineAlignment:
			cross !== undefined ? LINE_ALIGN[cross] : row || fillCross ? Enum.ItemLineAlignment.Stretch : Enum.ItemLineAlignment.Start,
	};
}

/** Parses CSS `aspect-ratio: 16 / 9` or `aspect-ratio: 1.5` into width / height. */
export function parseAspectRatio(value: string | undefined): number | undefined {
	if (value === undefined) return undefined;
	const v = trim(value).lower();
	if (v === "" || v === "auto") return undefined;
	const [a, b] = v.match("^(%d*%.?%d+)%s*/%s*(%d*%.?%d+)$") as LuaTuple<[string?, string?]>;
	if (a !== undefined && b !== undefined) {
		const num = tonumber(a);
		const den = tonumber(b);
		if (num !== undefined && den !== undefined && den > 0) return num / den;
	}
	const single = parseNumber(v);
	return single !== undefined && single > 0 ? single : undefined;
}

/** Width or height: [size, automatic]. `fill` is what "auto" means for a block-level box. */
export function axis(c: Computed, name: string, fill: boolean, ctx: LenContext): LuaTuple<[UDim, boolean]> {
	const len = length(c, name, ctx);
	if (len !== undefined) return $tuple(new UDim(len.pct, len.px), false);
	if (fill) return $tuple(new UDim(1, 0), false);
	return $tuple(new UDim(), true);
}

export function automatic(x: boolean, y: boolean): Enum.AutomaticSize {
	if (x && y) return Enum.AutomaticSize.XY;
	if (x) return Enum.AutomaticSize.X;
	if (y) return Enum.AutomaticSize.Y;
	return Enum.AutomaticSize.None;
}

/** Where an absolutely positioned box sits in its containing block: [Position, AnchorPoint]. */
export function placement(c: Computed, t: Transform): LuaTuple<[UDim2, Vector2]> {
	const left = length(c, "left");
	const right = length(c, "right");
	const top = length(c, "top");
	const bottom = length(c, "bottom");
	const margin = (side: string) => length(c, `margin-${side}`)?.px ?? 0;
	let x = new UDim();
	let ax = 0;
	if (left !== undefined) x = new UDim(left.pct, left.px + margin("left"));
	else if (right !== undefined) {
		x = new UDim(1 - right.pct, -right.px - margin("right"));
		ax = 1;
	}
	let y = new UDim();
	let ay = 0;
	if (top !== undefined) y = new UDim(top.pct, top.px + margin("top"));
	else if (bottom !== undefined) {
		y = new UDim(1 - bottom.pct, -bottom.px - margin("bottom"));
		ay = 1;
	}
	// translate(-50%) moves by half the box's own size, which is what AnchorPoint does.
	return $tuple(new UDim2(x.Scale, x.Offset + t.x.px, y.Scale, y.Offset + t.y.px), new Vector2(ax - t.x.pct, ay - t.y.pct));
}

/**
 * Where a modal dialog sits on the page: centered on an axis whose margins are auto (CSS: inset 0 + margin auto),
 * otherwise placed by top/right/bottom/left like any fixed box (a sheet pinned to one side).
 */
export function modalPlacement(c: Computed, t: Transform): LuaTuple<[UDim2, Vector2]> {
	const [placed, anchor] = placement(c, t);
	const autoX = prop(c, "margin-left") === "auto" && prop(c, "margin-right") === "auto";
	const autoY = prop(c, "margin-top") === "auto" && prop(c, "margin-bottom") === "auto";
	// A dialog that is not positioned (the old Hula <dialog open modal>) centers too.
	const positioned = prop(c, "position") === "fixed" || prop(c, "position") === "absolute";
	const centerX = autoX || !positioned;
	const centerY = autoY || !positioned;
	return $tuple(
		new UDim2(centerX ? 0.5 : placed.X.Scale, placed.X.Offset, centerY ? 0.5 : placed.Y.Scale, placed.Y.Offset),
		new Vector2(centerX ? 0.5 - t.x.pct : anchor.X, centerY ? 0.5 - t.y.pct : anchor.Y),
	);
}

/** The middle of a length as a share of it. An odd pixel count takes the pixel before, because an offset has no halves. */
function middleOf(size: UDim): number {
	const pixels = math.abs(size.Offset);
	// One or two pixels beside a share would put the middle too far off.
	return pixels >= (size.Scale === 0 ? 1 : 3) ? math.floor(pixels / 2) / pixels : 0.5;
}

/** How far Position and AnchorPoint move to put the anchor in the middle of a box that grows. The box itself stays where it is. */
export function towardCenter(anchor: Vector2, grows: PaintKind["grows"]): LuaTuple<[UDim2, Vector2]> {
	const [x, y] = [grows?.x, grows?.y];
	const by = new Vector2(x !== undefined ? middleOf(x) - anchor.X : 0, y !== undefined ? middleOf(y) - anchor.Y : 0);
	return $tuple(new UDim2(by.X * (x?.Scale ?? 0), math.round(by.X * (x?.Offset ?? 0)), by.Y * (y?.Scale ?? 0), math.round(by.Y * (y?.Offset ?? 0))), by);
}

/** The instance properties that animate: colors, transparencies, rotation, and position for absolute boxes. */
export function paintOf(c: Computed, kind: PaintKind): Record<string, unknown> {
	const opacity = isHidden(c) ? 0 : opacityOf(c);
	const own = kind.group ? 1 : opacity;
	const background = colorOf(c, "background-color");
	const out: Record<string, unknown> = kind.hasText ? textPaint(c, own) : {};
	out.BackgroundColor3 = background?.[0] ?? new Color3();
	out.BackgroundTransparency = background !== undefined && kind.backless !== true ? 1 - background[1] * own : 1;
	if (kind.image) out.ImageTransparency = 1 - own;
	if (kind.group) out.GroupTransparency = 1 - opacity;
	const t = readTransform(c, kind.ctx);
	out.Rotation = t.rotate;
	if (kind.absolute) {
		const [position, anchor] = kind.place ?? placement(c, t);
		const [shift, toCenter] = towardCenter(anchor, kind.grows);
		out.Position = position.add(shift);
		out.AnchorPoint = new Vector2(anchor.X + toCenter.X, anchor.Y + toCenter.Y);
	}
	return out;
}

/** The text a ::before / ::after box shows, or undefined when it has no box (content: none or normal). */
export function contentText(c: Computed, el: El): string | undefined {
	const v = prop(c, "content");
	if (v === undefined || v === "none" || v === "normal") return undefined;
	let out = "";
	for (const token of splitTop(v, " ")) {
		const t = trim(token);
		const [quoted] = t.match(`^["'](.*)["']$`);
		if (quoted !== undefined) out += quoted as string;
		else {
			const [name] = t.match("^attr%(%s*([%w%-]+)%s*%)$");
			if (name !== undefined) out += el.attrs.get(name as string) ?? "";
		}
	}
	// Translate shadcn inline SVG data-URI marks (combobox selected check, dropdown check/radio) to crisp glyphs.
	if (out === "") {
		const bgImg = prop(c, "background-image") ?? "";
		if (bgImg.find("data:image/svg+xml", 1, true)[0] !== undefined) {
			if (bgImg.find("circle", 1, true)[0] !== undefined) return "●";
			if (bgImg.find("path", 1, true)[0] !== undefined) return "√";
		}
	}
	return out;
}

export interface BoxSizeResult {
	width: UDim;
	height: UDim;
	autoX: boolean;
	autoY: boolean;
	stretchedInAutoWidth: boolean;
	/** width / height, for a relative width whose height follows. */
	aspect?: number;
}

function scrollsY(c: Computed): boolean {
	const overflow = prop(c, "overflow-y") ?? prop(c, "overflow");
	return overflow === "auto" || overflow === "scroll";
}

/** Elements with a size of their own, which a row does not stretch. */
const REPLACED = new Set(["img", "svg", "input", "select", "textarea", "progress", "meter", "br"]);

/** Resolves CSS width/height, flex-basis, AutomaticSize invariants, aspect-ratio, anchor-size(), grid columns, and inset stretching. */
export function computeBoxSize(input: {
	c: Computed;
	parent: ParentInfo;
	ctx: LenContext;
	tag: string;
	display: string;
	className: string;
	absolute: boolean;
	modal: boolean;
	anchor: GuiObject | undefined;
	docScale: number;
	/** Place among the siblings, from 1. Picks the grid column. */
	index: number;
}): BoxSizeResult {
	const { c, parent, ctx, tag, display, className, absolute, modal, anchor, docScale, index } = input;
	const alignSelf = alignment(prop(c, "align-self"));
	// Flex items are blockified, so a stretching column fills them whatever their display.
	const stretched = parent.layout === "column" && ((parent.stretch && alignSelf === undefined) || prop(c, "align-self") === "stretch");
	// Filling a parent that sizes to its content would feed back in Roblox (each grows the other without bound).
	// shortcut: such children size to their own content instead of the widest sibling; fine for text, upgrade if a shrink-wrapped column needs equal-width items.
	const fillWidth =
		!modal &&
		!absolute &&
		tag !== "br" &&
		!parent.autoWidth &&
		(stretched || (parent.layout === "block" && !isInlineLevel(display)));
	const ownRatio = parseAspectRatio(prop(c, "aspect-ratio"));
	// A row with a height of its own stretches its items to it, and their children can take shares of that.
	const fillHeight =
		!modal &&
		!absolute &&
		parent.layout === "row" &&
		!parent.autoHeight &&
		parent.grid === undefined &&
		ownRatio === undefined &&
		!REPLACED.has(tag) &&
		prop(parent.computed, "flex-wrap") !== "wrap" &&
		// A row that scrolls lets its items grow past it.
		!scrollsY(parent.computed) &&
		((parent.stretch && alignSelf === undefined) || prop(c, "align-self") === "stretch");
	const xAxis = axis(c, "width", fillWidth || tag === "br", ctx);
	const yAxis = axis(c, "height", fillHeight, ctx);
	let width = xAxis[0];
	let autoX = xAxis[1];
	let height = yAxis[0];
	let sizesToContent = yAxis[1];

	// CSS flex-basis sets the main-axis size when width/height is auto (e.g. .carousel-slide { flex: 0 0 100% }, td/th { flex: 1 }).
	const basis = length(c, "flex-basis", ctx);
	if (basis !== undefined) {
		if (parent.layout === "row" && autoX && !parent.autoWidth) {
			width = new UDim(basis.pct, basis.px);
			autoX = false;
		} else if (parent.layout === "column" && sizesToContent && !parent.autoHeight) {
			height = new UDim(basis.pct, basis.px);
			sizesToContent = false;
		}
	}

	// Roblox GUI Invariant #1: never emit a scale-sized width or height inside an AutomaticSize parent:
	// it feeds back infinitely (1500px+ popovers on X, 30,000px+ infinite scroll on Y like .image > img { height: 100% }).
	let stretchedInAutoWidth = false;
	if (!absolute && !modal && parent.autoWidth && width.Scale > 0) {
		if (width.Scale >= 0.99) stretchedInAutoWidth = true;
		width = new UDim(0, width.Offset);
		autoX = true;
	}
	const aspectRatio = ownRatio ?? parseAspectRatio(prop(parent.computed, "aspect-ratio"));
	if (!absolute && !modal && parent.autoHeight && height.Scale > 0) {
		if (tag === "img" && height.Offset === 0) {
			const refW = !autoX && width.Scale === 0 && width.Offset > 0 ? width.Offset : (parent.pxWidth ?? 160);
			height = new UDim(0, math.max(math.round(refW / (aspectRatio ?? 1)), 16));
			sizesToContent = false;
		} else {
			height = new UDim(0, height.Offset);
			sizesToContent = true;
		}
	}
	// Resolve CSS `aspect-ratio` into explicit pixel height when width is known in pixels and height is auto.
	if (sizesToContent && aspectRatio !== undefined && !autoX && width.Scale === 0 && width.Offset > 0) {
		height = new UDim(0, math.max(math.round(width.Offset / aspectRatio), 1));
		sizesToContent = false;
	}
	// A share of the parent is only known to Roblox, so a constraint works out the height. It fits inside a box that is tall enough.
	let aspect: number | undefined;
	if (sizesToContent && ownRatio !== undefined && !autoX && width.Scale > 0) {
		aspect = ownRatio;
		height = new UDim(0, 10000);
		sizesToContent = false;
	}
	// CSS Anchor Positioning: width: anchor-size(width) / height: anchor-size(height).
	if (anchor !== undefined) {
		const wRaw = prop(c, "width") ?? "";
		const hRaw = prop(c, "height") ?? "";
		if (autoX && wRaw.find("anchor-size(", 1, true)[0] !== undefined) {
			const pxW = math.round((wRaw.find("height", 1, true)[0] !== undefined ? anchor.AbsoluteSize.Y : anchor.AbsoluteSize.X) / docScale);
			width = new UDim(0, pxW);
			autoX = false;
		}
		if (sizesToContent && hRaw.find("anchor-size(", 1, true)[0] !== undefined) {
			const pxH = math.round((hRaw.find("width", 1, true)[0] !== undefined ? anchor.AbsoluteSize.X : anchor.AbsoluteSize.Y) / docScale);
			height = new UDim(0, pxH);
			sizesToContent = false;
		}
	}
	const track = !absolute && !modal ? parent.grid?.px?.[(math.max(index, 1) - 1) % parent.grid.columns] : undefined;
	if (autoX && track !== undefined && track > 0) {
		width = new UDim(0, track);
		autoX = false;
	}
	// Uniform multi-column CSS Grid (e.g. repeat(3, 1fr)): divide row width evenly minus column gaps.
	if (autoX && !absolute && !modal && parent.grid !== undefined && parent.grid.uniform && parent.grid.columns > 1 && !parent.autoWidth) {
		const cols = parent.grid.columns;
		const gap = parent.gridGap ?? 0;
		width = new UDim(1 / cols, -math.ceil((gap * (cols - 1)) / cols));
		autoX = false;
	}
	if (absolute) {
		// left + right (or top + bottom) with an auto size stretch the box between them,
		// UNLESS opposing margins are `auto` (CSS `inset: 0; margin: auto` centers a content-sized dialog).
		const l = length(c, "left", ctx);
		const r = length(c, "right", ctx);
		const t = length(c, "top", ctx);
		const b = length(c, "bottom", ctx);
		const autoMarginX = prop(c, "margin-left") === "auto" && prop(c, "margin-right") === "auto";
		const autoMarginY = prop(c, "margin-top") === "auto" && prop(c, "margin-bottom") === "auto";
		if (autoX && !autoMarginX && l !== undefined && r !== undefined) {
			width = new UDim(1 - l.pct - r.pct, -l.px - r.px);
			autoX = false;
		}
		if (sizesToContent && !autoMarginY && t !== undefined && b !== undefined) {
			height = new UDim(1 - t.pct - b.pct, -t.px - b.px);
			sizesToContent = false;
		}
	}
	// A flex-grown scroll container keeps its flex height; a standalone height:auto + max-height ScrollingFrame
	// (e.g. .combobox-listbox) uses AutomaticSize.Y capped by UISizeConstraint.MaxSize.Y so it isn't 0px tall.
	const flexGrowsY = parent.layout === "column" && (parseNumber(prop(c, "flex-grow") ?? "0") ?? 0) > 0;
	const autoY = sizesToContent && (className !== "ScrollingFrame" || (!flexGrowsY && length(c, "max-height", ctx) !== undefined));
	return { width, height, autoX, autoY, stretchedInAutoWidth, aspect };
}

export interface BorderAnalysis {
	sideWidths: number[];
	sideColors: Array<Rgba | undefined>;
	uniform: boolean;
	stroke: number;
	strokeColor: Rgba | undefined;
	sideLines: boolean;
}

/** Splits 4-sided borders into either a uniform Roblox UIStroke or per-side overlay lines. */
export function computeBorderStyle(c: Computed, currentColor: Rgba | undefined): BorderAnalysis {
	const sideWidths = SIDES.map((side) => sideWidth(c, side));
	const sideColors = SIDES.map((side) => colorOf(c, `border-${side}-color`) ?? currentColor);
	let uniform = true;
	for (let i = 1; i < 4; i++) {
		const [a, b] = [sideColors[i], sideColors[0]];
		if (sideWidths[i] !== sideWidths[0] || a?.[0] !== b?.[0] || a?.[1] !== b?.[1]) uniform = false;
	}
	const stroke = uniform ? sideWidths[0] : 0;
	const strokeColor = sideColors[0];
	let sideLines = false;
	if (!uniform) for (const w of sideWidths) if (w > 0) sideLines = true;
	return { sideWidths, sideColors, uniform, stroke, strokeColor, sideLines };
}

export interface HostClassResolution {
	cornerRadii: CornerRadii;
	cornerRadius: UDim | undefined;
	clipsRound: boolean;
	className: string;
	hasText: boolean;
	overflow: string | undefined;
	scrolls: boolean;
	/** The box has to fade or clip as one, so its size matters. */
	fades: boolean;
}

/** Selects the Roblox instance class (Frame, ScrollingFrame, CanvasGroup, TextLabel, TextButton, ImageLabel). */
export function resolveHostClassName(input: {
	c: Computed;
	el: El;
	ctx: LenContext;
	tag: string;
	native: boolean;
	isTextBox: boolean;
	isButton: boolean;
	textOnly: boolean;
	svgImage: boolean;
	opacity: number;
	transitions: ReadonlyMap<string, TweenInfo> | undefined;
	startC: Computed | undefined;
	hasOpacityKeyframe: boolean;
	host: GuiObject | undefined;
	/** What an absolute box sits in. */
	within: GuiObject | undefined;
	wasGroupRef: { current: boolean };
	/** Whether the box was over 900 px when it was last on screen. */
	large: boolean | undefined;
	/** The width of the parent, when it is known in px. */
	parentWidth: number | undefined;
}): HostClassResolution {
	const { c, el, ctx, tag, native, isTextBox, isButton, textOnly, svgImage, opacity, transitions, startC, hasOpacityKeyframe, within, wasGroupRef, large, parentWidth } = input;
	const overflow = prop(c, "overflow-y") ?? prop(c, "overflow");
	const scrolls = scrollsY(c);
	const cornerRadii = parseCornerRadii(c, ctx);
	const cornerRadius = cornerRadii.udim;
	const clipsRound =
		!scrolls &&
		tag !== "progress" &&
		tag !== "meter" &&
		(overflow === "hidden" || overflow === "clip") &&
		cornerRadii.isPill;
	const fades =
		opacity < 1 ||
		transitions?.has("opacity") === true ||
		(startC !== undefined && opacityOf(startC) !== opacity) ||
		hasOpacityKeyframe;
	const containerClass = scrolls ? "ScrollingFrame" : "Frame";
	// Full-width / sheet / large (>900px) surfaces exceed Roblox's 1024px CanvasGroup texture budget and render blurry; keep them native Frames.
	// A box pinned to both sides of a large one is known to be large before it mounts, so it never changes class midway.
	const pinned = (from: string, to: string, size: number) => size > 900 && length(c, from) !== undefined && length(c, to) !== undefined;
	const largeSurface =
		(within !== undefined && (pinned("left", "right", within.AbsoluteSize.X) || pinned("top", "bottom", within.AbsoluteSize.Y))) ||
		el.classes.has("sheet") ||
		(length(c, "width", ctx)?.px ?? 0) > 900 ||
		(length(c, "height", ctx)?.px ?? 0) > 900 ||
		// A full width or height is a guess until the box is measured.
		(large ?? ((prop(c, "width") === "100%" && (parentWidth ?? ctx.vw ?? 1280) > 900) || (prop(c, "height") === "100%" && (ctx.vh ?? 720) > 900)));
	const groups = (fades || clipsRound) && !textOnly && !isTextBox && containerClass === "Frame";
	if (largeSurface) wasGroupRef.current = false;
	else if (groups) wasGroupRef.current = true;
	// TextBox renders inside an outer Frame wrapper (UIPadding on TextBox directly breaks Roblox's caret alignment).
	const className = isTextBox
		? "Frame"
		: (native && tag === "img") || svgImage
			? "ImageLabel"
			: isButton
				? "TextButton"
				: textOnly
					? "TextLabel"
					: containerClass === "Frame" && wasGroupRef.current
						? "CanvasGroup"
						: containerClass;
	const hasText = className === "TextLabel" || className === "TextButton";
	return { cornerRadii, cornerRadius, clipsRound, className, hasText, overflow, scrolls, fades: groups };
}

export interface ChildLayoutInfo {
	grid: GridTemplate | undefined;
	layout: Layout;
	stretchNow: boolean;
	gridGapNow: number | undefined;
}

/** The width of a grid whose columns are equal and fixed, or undefined. */
export function tracksWidth(c: Computed, grid: GridTemplate | undefined, gap: number): number | undefined {
	if (grid?.px === undefined || !grid.uniform || grid.columns < 2) return undefined;
	// shortcut: rows that are centered or spread wrap at the edge of the container, not after the last column.
	const justify = prop(c, "justify-content");
	if (flexDistribution(justify) !== Enum.UIFlexAlignment.None || (alignment(justify) ?? "start") !== "start") return undefined;
	return grid.px[0] * grid.columns + gap * (grid.columns - 1);
}

/** Resolves a container's child flow mode (block, inline, flex row/column, or CSS Grid). */
export function resolveChildLayout(input: {
	display: string;
	c: Computed;
	ctx: LenContext;
	textOnly: boolean;
	children: defined[];
	el: El;
	engine: StyleEngine;
	isTextChild: (child: defined) => boolean;
	getHtmlChildProps: (child: defined) => { tag: string; style?: string; buildEl: () => El } | undefined;
}): ChildLayoutInfo {
	const { display, c, ctx, textOnly, children, engine, isTextChild, getHtmlChildProps } = input;
	const grid = isGrid(display) ? parseGridColumns(prop(c, "grid-template-columns"), ctx) : undefined;
	let layout: Layout = "block";
	if (isFlex(display)) layout = (prop(c, "flex-direction") ?? "row").sub(1, 6) === "column" ? "column" : "row";
	else if (grid !== undefined) layout = "row";
	else if (!textOnly) {
		let allInline = children.size() > 0;
		for (const child of children) {
			if (isTextChild(child)) continue;
			const htmlChild = getHtmlChildProps(child);
			if (htmlChild === undefined) {
				allInline = false;
				break;
			}
			const childStyle = engine.compute(htmlChild.buildEl(), c, htmlChild.style);
			const childDisplay = prop(childStyle, "display") ?? "inline";
			const childPosition = prop(childStyle, "position");
			if (childPosition === "absolute" || childPosition === "fixed") continue;
			if (childDisplay !== "none" && !isInlineLevel(childDisplay)) {
				allInline = false;
				break;
			}
		}
		if (allInline) layout = "inline";
	}
	const alignItems = prop(c, "align-items") ?? "normal";
	const stretchNow = alignItems === "normal" || alignItems === "stretch";
	const gridGapNow = grid !== undefined ? px(c, "column-gap", ctx) : undefined;
	return { grid, layout, stretchNow, gridGapNow };
}
