// Renders HTML elements as Roblox UI objects, styled by the CSS engine.
import React, { Children, createContext, memo, useContext, useEffect, useMemo, useRef, useState } from "@rbxts/react";
import { createPortal } from "@rbxts/react-roblox";
import { GuiService, UserInputService } from "@rbxts/services";
import { anchorPlacement, closesDialog, inside, invocation, pointPlacement } from "./popover";
import { parseBackdropBlur } from "./blur";
import { DocumentRegistry } from "./document";
import {
	AbsoluteLayer,
	BgGradientLayer,
	NativeCorner,
	parseBoxShadow,
	parseCornerRadii,
	parseGridColumns,
	parseLinearGradient,
	parseOutline,
	parseTextShadow,
	supportsNativeIndividualCorners,
	supportsNativeUIShadow,
	useNativeShadows,
	useSticky,
	type GridTemplate,
	type OutlineSpec,
	type ShadowSpec,
} from "./visuals";
import {
	accordionChange,
	activate as runBehavior,
	contextMenu,
	groupKinds,
	highlights,
	isInteractive,
	memberKind,
	tooltipHover,
	type Group,
	type Groups,
	type Handle,
} from "./behaviors";
import type { Computed, StyleEngine } from "../css/cascade";
import type { El } from "../css/selector";
import { parseColor, parseLength, parseNumber, splitTop, trim, type Len, type LenContext, type Rgba } from "../css/values";
import {
	keyframeRun,
	readAnimation,
	readTransform,
	readTransitions,
	transitionsStroke,
	useAnimated,
	useKeyframes,
	type KeyframeRun,
	type Transform,
	type Transitions,
} from "./motion";
import {
	DetailsContext,
	ModalLayer,
	OverlayContext,
	RangeParts,
	type RangeLook,
	SelectPopup,
	decorateText,
	makeEvent,
	markerText,
	readRange,
	snap,
	type HulaEvent,
	type OptionData,
} from "./controls";

/** What can go inside an HTML element: elements, text, numbers, and lists of them. */
export type HtmlNode = React.ReactNode | string | number | ReadonlyArray<HtmlNode>;

export interface HtmlProps {
	class?: string;
	className?: string;
	id?: string;
	/** Inline CSS, as in HTML: "display: flex; gap: 8px" */
	style?: string;
	children?: HtmlNode;
	disabled?: boolean;
	hidden?: boolean;
	readonly?: boolean;
	readOnly?: boolean;
	checked?: boolean;
	open?: boolean;
	required?: boolean;
	type?: string;
	value?: string | number;
	defaultValue?: string | number;
	placeholder?: string;
	src?: string;
	alt?: string;
	href?: string;
	name?: string;
	role?: string;
	title?: string;
	for?: string;
	htmlFor?: string;
	defaultChecked?: boolean;
	min?: string | number;
	max?: string | number;
	step?: string | number;
	/** Popover API: with `open`, the element matches :popover-open (Hula has no showPopover()). */
	popover?: string | boolean;
	/** Opens, closes or toggles the [popover] with this id (popovertargetaction: "show" | "hide" | "toggle"). */
	popovertarget?: string;
	popovertargetaction?: string;
	/** Invoker commands: command="show-modal" | "close" | "toggle-popover"... on the element with id commandfor. */
	commandfor?: string;
	command?: string;
	/** <dialog closedby="any">: a backdrop click closes it; "none": Escape does not. */
	closedby?: string;

	/** Hula extension: <dialog open modal> shows over the page with a backdrop (what showModal() does in a browser). */
	modal?: boolean;
	onClick?: (event: HulaEvent) => void;
	/** Fires on every edit, like React: e.target.value, e.target.checked. */
	onChange?: (event: HulaEvent) => void;
	onFocus?: (event: HulaEvent) => void;
	onBlur?: (event: HulaEvent) => void;
	/** <details>: fires when it opens or closes (e.target.open). */
	onToggle?: (event: HulaEvent) => void;
	/** Pointer events carry offsetX / offsetY inside the element, and its size as target.clientWidth / clientHeight. */
	onMouseEnter?: (event: HulaEvent) => void;
	onMouseLeave?: (event: HulaEvent) => void;
	onMouseMove?: (event: HulaEvent) => void;
	[attribute: `data-${string}`]: string | number | boolean | undefined;
	[attribute: `aria-${string}`]: string | number | boolean | undefined;
}

export type Document = DocumentRegistry;

/** How a container lays out its children: block flow, inline flow (wrapping row), flex, or grid. */
export type Layout = "block" | "inline" | "row" | "column";

export interface ParentInfo {
	el: El;
	computed: Computed;
	layout: Layout;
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

interface Slot {
	index: number;
	count: number;
	/** LayoutOrder: Roblox lists sort by it, not by JSX order. */
	order: number;
	/** Lazy getter for element siblings so SlotContext stays referentially stable across parent re-renders. */
	getSiblings?: () => defined[];
}

export const DocumentContext = createContext<Document | undefined>(undefined);
export const ParentContext = createContext<ParentInfo | undefined>(undefined);
const SlotContext = createContext<Slot>({ index: 1, count: 1, order: 0 });
/**
 * Where position: absolute boxes go: the layer of the nearest positioned ancestor.
 * Undefined means there is none (they use the page overlay); { layer: undefined } means it is still mounting.
 */
const AbsoluteContext = createContext<{ layer?: Frame } | undefined>(undefined);
/** Closes the <dialog> an element sits in (shadcn-html's data-dialog-close buttons). */
const DialogContext = createContext<(() => void) | undefined>(undefined);
/** Closes the popover an element sits in (a menu item that was picked). */
const PopoverContext = createContext<(() => void) | undefined>(undefined);
/** The groups an element sits in (tab list, toggle group, accordion...), by kind. */
const GroupsContext = createContext<Groups>(new Map());

type Overrides = ReadonlyMap<string, [string | undefined, unknown]>;

/** Props with the attributes a behavior set. An override counts only while the prop still has the value it replaced. */
function withOverrides(given: Props, overrides: Overrides): Props {
	if (overrides.size() === 0) return given;
	const raw = given as unknown as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	for (const [k, v] of pairs(raw)) out[k as string] = v;
	for (const [name, [value, base]] of overrides) if (raw[name] === base) out[name] = value;
	return out as unknown as Props;
}

function readAttr(props: Props, name: string): string | undefined {
	const v = (props as unknown as Record<string, unknown>)[name];
	return v === undefined || v === false ? undefined : v === true ? "" : tostring(v);
}

function classSet(props: Props): Set<string> {
	const out = new Set<string>();
	for (const [cls] of `${props.class ?? ""} ${props.className ?? ""}`.gmatch("%S+")) out.add(cls as string);
	return out;
}

const NOT_ATTRIBUTES = new Set([
	"children", "__tag", "style", "class", "className", "key", "ref", "defaultValue", "defaultChecked", "modal",
	"onClick", "onChange", "onFocus", "onBlur", "onToggle", "onMouseEnter", "onMouseLeave", "onMouseMove", "__pseudo",
]);
const ATTRIBUTE_NAMES: Record<string, string> = { htmlFor: "for", readOnly: "readonly", tabIndex: "tabindex" };
const TEXT_INPUT_TYPES = new Set(["text", "email", "password", "search", "url", "tel", "number"]);

const WEIGHTS: Record<string, Enum.FontWeight> = {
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

type Props = HtmlProps & { __tag: string; __pseudo?: string };
type Child = defined;

function isHtmlChild(child: Child): child is React.ReactElement<Props> {
	return typeIs(child, "table") && HTML_ELEMENT_TYPES.has((child as React.ReactElement).type);
}

function isText(child: Child): child is string | number {
	return typeIs(child, "string") || typeIs(child, "number");
}

function attributesOf(props: Props): Map<string, string> {
	const attrs = new Map<string, string>();
	for (const [key, value] of pairs(props as unknown as Record<string, unknown>)) {
		if (!typeIs(key, "string") || NOT_ATTRIBUTES.has(key)) continue;
		const name = (ATTRIBUTE_NAMES[key] as string | undefined) ?? key;
		if (value === true) attrs.set(name, "");
		else if (typeIs(value, "string")) attrs.set(name, value);
		else if (typeIs(value, "number")) attrs.set(name, tostring(value));
	}
	return attrs;
}

interface UiState {
	hover: boolean;
	focus: boolean;
	focusVisible: boolean;
	active: boolean;
}
const IDLE: UiState = { hover: false, focus: false, focusVisible: false, active: false };

function makeEl(
	tag: string,
	props: Props,
	parent: El | undefined,
	slot: Slot,
	state: UiState,
	live?: Map<string, boolean>,
	precomputedClasses?: Set<string>,
): El {
	const classText = trim(`${props.class ?? ""} ${props.className ?? ""}`);
	let classes = precomputedClasses;
	if (classes === undefined) {
		classes = new Set<string>();
		for (const [cls] of classText.gmatch("%S+")) classes.add(cls as string);
	}
	const attrs = attributesOf(props);
	if (classText !== "") attrs.set("class", classText);
	// Live state (checked, open) wins over the attribute the element was created with.
	if (live !== undefined)
		for (const [name, on] of live) {
			if (on) attrs.set(name, "");
			else attrs.delete(name);
		}
	const el: El = {
		tag,
		id: props.id,
		classes,
		attrs,
		parent,
		index: slot.index,
		count: slot.count,
		root: false,
		hover: state.hover,
		focus: state.focus,
		focusVisible: state.focusVisible,
		active: state.active,
	};
	// Children and siblings as written in the JSX, built only when a :has() or sibling selector asks.
	let kids: El[] | undefined;
	el.kids = () => {
		if (kids === undefined) kids = elsOf(htmlKids(props.children), el);
		return kids;
	};
	let before: El[] | undefined;
	let after: El[] | undefined;
	const sides = () => {
		const sibs = slot.getSiblings?.();
		const all = sibs !== undefined ? elsOf(sibs, parent) : [];
		before = [];
		after = [];
		for (let i = slot.index - 2; i >= 0; i--) before.push(all[i]);
		for (let i = slot.index; i < all.size(); i++) after.push(all[i]);
	};
	el.before = () => {
		if (before === undefined) sides();
		return before!;
	};
	el.after = () => {
		if (after === undefined) sides();
		return after!;
	};
	return el;
}

/** Flattens React.Fragment wrappers so every direct child gets its own LayoutOrder and CSS sibling index. */
function flattenChildren(children: unknown, out: defined[] = []): defined[] {
	for (const item of Children.toArray(children as React.ReactNode) as unknown as defined[]) {
		if (typeIs(item, "table") && (item as { type?: unknown }).type === React.Fragment) {
			const p = (item as { props?: { children?: unknown } }).props;
			if (p?.children !== undefined) flattenChildren(p.children, out);
		} else {
			out.push(item);
		}
	}
	return out;
}

/** The non-text children, in the order renderChildren numbers them. */
function htmlKids(children: unknown): defined[] {
	const out: defined[] = [];
	for (const child of flattenChildren(children)) if (!isText(child)) out.push(child);
	return out;
}

const OPAQUE_PROPS = { __tag: "#component" } as Props;

// shortcut: a child that is a component (not an HTML tag) is opaque, a box selectors cannot see into.
function elsOf(list: defined[], parent: El | undefined): El[] {
	const getSiblings = () => list;
	return list.map((child, i) => {
		const props = isHtmlChild(child) ? child.props : OPAQUE_PROPS;
		return makeEl(props.__tag, props, parent, { index: i + 1, count: list.size(), order: i, getSiblings }, IDLE);
	});
}

function assign(target: Record<string, unknown>, ...sources: object[]) {
	for (const source of sources) for (const [k, v] of pairs(source as Record<string, unknown>)) target[k] = v;
}

// ---------------------------------------------------------------- reading computed values

function prop(c: Computed, name: string): string | undefined {
	return c.props.get(name);
}

function length(c: Computed, name: string, ctx?: LenContext): Len | undefined {
	const v = prop(c, name);
	return v !== undefined ? parseLength(v, ctx ?? { em: c.fontSize, rem: 16 }) : undefined;
}

/** Pixels for padding, gap and the like. shortcut: percentages count as 0 there; upgrade if a sheet needs them. */
function px(c: Computed, name: string, ctx?: LenContext): number {
	return math.max(length(c, name, ctx)?.px ?? 0, 0);
}

function colorOf(c: Computed, name: string): Rgba | undefined {
	const current = parseColor(prop(c, "color") ?? "black");
	const v = prop(c, name);
	return v !== undefined ? parseColor(v, current) : undefined;
}

function opacityOf(c: Computed): number {
	const v = prop(c, "opacity");
	if (v === undefined) return 1;
	const [pct] = v.match("^(%d*%.?%d+)%%$");
	return math.clamp(pct !== undefined ? tonumber(pct)! / 100 : (parseNumber(v) ?? 1), 0, 1);
}

function isInlineLevel(display: string) {
	return display.sub(1, 6) === "inline";
}

function isFlex(display: string) {
	return display === "flex" || display === "inline-flex";
}

function isGrid(display: string) {
	return display === "grid" || display === "inline-grid";
}

const SIDES = ["top", "right", "bottom", "left"] as const;

/** One side's border width in pixels (0 when its style is none or hidden). */
function sideWidth(c: Computed, side: string): number {
	const style = prop(c, `border-${side}-style`) ?? "none";
	if (style === "none" || style === "hidden") return 0;
	const w = prop(c, `border-${side}-width`) ?? "medium";
	if (w === "thin") return 1;
	if (w === "medium") return 3;
	if (w === "thick") return 5;
	return px(c, `border-${side}-width`);
}

/** Extra top/bottom padding that gives one line of text its CSS line-height (half-leading). */
function halfLeading(c: Computed): number {
	const v = prop(c, "line-height") ?? "normal";
	const n = parseNumber(v);
	const lineHeight = v === "normal" ? c.fontSize * 1.2 : n !== undefined ? n * c.fontSize : (length(c, "line-height")?.px ?? c.fontSize);
	// shortcut: assumes a single line; multi-line text gets the leading only around the block.
	return math.max((lineHeight - c.fontSize) / 2, 0);
}

function alignment(value: string | undefined): "start" | "center" | "end" | undefined {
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

const TEXT_X = { start: Enum.TextXAlignment.Left, center: Enum.TextXAlignment.Center, end: Enum.TextXAlignment.Right };
const H_ALIGN = { start: Enum.HorizontalAlignment.Left, center: Enum.HorizontalAlignment.Center, end: Enum.HorizontalAlignment.Right };
const V_ALIGN = { start: Enum.VerticalAlignment.Top, center: Enum.VerticalAlignment.Center, end: Enum.VerticalAlignment.Bottom };
const LINE_ALIGN = { start: Enum.ItemLineAlignment.Start, center: Enum.ItemLineAlignment.Center, end: Enum.ItemLineAlignment.End };

function flexDistribution(justify: string | undefined): Enum.UIFlexAlignment {
	if (justify === "space-between") return Enum.UIFlexAlignment.SpaceBetween;
	if (justify === "space-around") return Enum.UIFlexAlignment.SpaceAround;
	if (justify === "space-evenly") return Enum.UIFlexAlignment.SpaceEvenly;
	return Enum.UIFlexAlignment.None;
}

function textAlignment(c: Computed, display: string): Enum.TextXAlignment {
	if (isFlex(display)) {
		const column = (prop(c, "flex-direction") ?? "row").sub(1, 6) === "column";
		return TEXT_X[alignment(prop(c, column ? "align-items" : "justify-content")) ?? "start"];
	}
	return TEXT_X[alignment(prop(c, "text-align")) ?? "start"];
}

// Official Roblox Creator Store & built-in font families selectable via CSS font-family.
const FONT_FAMILIES: Array<[string, string]> = [
	["jetbrains", "rbxasset://fonts/families/RobotoMono.json"],
	["fira", "rbxasset://fonts/families/RobotoMono.json"],
	["mono", "rbxasset://fonts/families/RobotoMono.json"],
	["inter", "rbxassetid://12187365364"],
	["gotham", "rbxasset://fonts/families/GothamSSm.json"],
	["builder", "rbxasset://fonts/families/BuilderSans.json"],
];

function fontOf(c: Computed, doc: Document): Font {
	const family = (prop(c, "font-family") ?? "").lower();
	let fontFamily = doc.font.Family;
	if (family !== "") {
		for (const [needle, resolved] of FONT_FAMILIES) {
			if (family.find(needle, 1, true)[0] !== undefined) {
				fontFamily = needle === "mono" ? doc.mono.Family : resolved;
				break;
			}
		}
	}
	const weight = (WEIGHTS[prop(c, "font-weight") ?? "400"] as Enum.FontWeight | undefined) ?? Enum.FontWeight.Regular;
	const style = prop(c, "font-style") === "italic" ? Enum.FontStyle.Italic : Enum.FontStyle.Normal;
	return new Font(fontFamily, weight, style);
}

function resolveLineHeight(c: Computed): number | undefined {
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

function transformText(c: Computed, text: string): string {
	const t = prop(c, "text-transform");
	if (t === "uppercase") return text.upper();
	if (t === "lowercase") return text.lower();
	return text;
}

function textProps(c: Computed, doc: Document, opacity: number) {
	const [color, alpha] = colorOf(c, "color") ?? [new Color3(), 1];
	const lh = resolveLineHeight(c);
	return {
		TextColor3: color,
		TextTransparency: 1 - alpha * opacity,
		TextSize: c.fontSize,
		FontFace: fontOf(c, doc),
		LineHeight: lh,
	};
}

// ---------------------------------------------------------------- layout pieces

function listLayout(layout: Layout, c: Computed, ctx: LenContext, grid?: GridTemplate, fillCross = false) {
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
			Wraps: true,
			HorizontalAlignment: H_ALIGN[textAlign],
			VerticalAlignment: Enum.VerticalAlignment.Center,
			ItemLineAlignment: Enum.ItemLineAlignment.Center,
			Padding: new UDim(),
		};
	const row = layout === "row";
	const justify = prop(c, "justify-content");
	const main = alignment(justify) ?? "start";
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
function parseAspectRatio(value: string | undefined): number | undefined {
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
function axis(c: Computed, name: string, fill: boolean, ctx: LenContext): LuaTuple<[UDim, boolean]> {
	const len = length(c, name, ctx);
	if (len !== undefined) return $tuple(new UDim(len.pct, len.px), false);
	if (fill) return $tuple(new UDim(1, 0), false);
	return $tuple(new UDim(), true);
}

function automatic(x: boolean, y: boolean): Enum.AutomaticSize {
	if (x && y) return Enum.AutomaticSize.XY;
	if (x) return Enum.AutomaticSize.X;
	if (y) return Enum.AutomaticSize.Y;
	return Enum.AutomaticSize.None;
}

function sizeConstraint(c: Computed, ctx: LenContext, extraMinW = 0) {
	const min = new Vector2(math.max(px(c, "min-width", ctx), extraMinW), px(c, "min-height", ctx));
	const maxW = length(c, "max-width", ctx);
	const maxH = length(c, "max-height", ctx);
	if (min.X === 0 && min.Y === 0 && maxW === undefined && maxH === undefined) return undefined;
	// shortcut: only pixel limits; percentage max sizes are ignored.
	const max = new Vector2(maxW !== undefined && maxW.pct === 0 ? maxW.px : math.huge, maxH !== undefined && maxH.pct === 0 ? maxH.px : math.huge);
	return <uisizeconstraint MinSize={min} MaxSize={max} />;
}

function flexItem(c: Computed, parent: ParentInfo, slotIndex: number) {
	// CSS `margin: 0 auto` / `margin-inline: auto` centers a block or column item horizontally via UIFlexItem.ItemLineAlignment.Center.
	const autoCenterX =
		(parent.layout === "block" || parent.layout === "column") &&
		prop(c, "margin-left") === "auto" &&
		prop(c, "margin-right") === "auto";
	if (parent.layout !== "row" && parent.layout !== "column") {
		if (!autoCenterX) return undefined;
		return <uiflexitem FlexMode={Enum.UIFlexMode.None} ItemLineAlignment={Enum.ItemLineAlignment.Center} />;
	}
	const gridFr = parent.grid !== undefined && !parent.grid.uniform ? (parent.grid.fr[slotIndex - 1] ?? 0) : 0;
	const autoMarginPush = parent.layout === "row" && prop(c, "margin-left") === "auto" ? 1 : 0;
	const grow = math.max(parseNumber(prop(c, "flex-grow") ?? "0") ?? 0, gridFr, autoMarginPush);
	const ownAlign = alignment(prop(c, "align-self")) ?? (autoCenterX ? "center" : undefined);
	const stretchSelf = prop(c, "align-self") === "stretch";
	if (grow <= 0 && ownAlign === undefined && !stretchSelf) return undefined;
	return (
		<uiflexitem
			FlexMode={grow > 0 ? Enum.UIFlexMode.Custom : Enum.UIFlexMode.None}
			GrowRatio={grow}
			ShrinkRatio={parseNumber(prop(c, "flex-shrink") ?? "1") ?? 1}
			ItemLineAlignment={stretchSelf ? Enum.ItemLineAlignment.Stretch : ownAlign !== undefined ? LINE_ALIGN[ownAlign] : Enum.ItemLineAlignment.Automatic}
		/>
	);
}

function padding(top: number, right: number, bottom: number, left: number) {
	if (top + right + bottom + left === 0) return undefined;
	return (
		<uipadding
			PaddingTop={new UDim(0, top)}
			PaddingRight={new UDim(0, right)}
			PaddingBottom={new UDim(0, bottom)}
			PaddingLeft={new UDim(0, left)}
		/>
	);
}

// ---------------------------------------------------------------- children

/** Keeps SlotContext referentially stable when index/count/order are unchanged, so React.memo children bail out. */
const SlotItem = memo(
	({
		index,
		count,
		order,
		siblings,
		children,
	}: {
		index: number;
		count: number;
		order: number;
		siblings: defined[];
		children: React.ReactNode;
	}) => {
		const siblingsRef = useRef(siblings);
		siblingsRef.current = siblings;
		const slotValue = useMemo<Slot>(() => ({ index, count, order, getSiblings: () => siblingsRef.current }), [index, count, order]);
		return <SlotContext.Provider value={slotValue}>{children}</SlotContext.Provider>;
	},
);

/** Renders children in order, giving each its LayoutOrder and sibling position. */
function renderChildren(children: HtmlNode, onText: (text: string, order: number) => React.Element): React.Element[] {
	const items = flattenChildren(children);
	const siblings: defined[] = [];
	for (const item of items) if (!isText(item)) siblings.push(item);
	const count = siblings.size();
	let index = 0;
	const seenKeys = new Set<string>();
	return items.map((item, order) => {
		if (isText(item)) return onText(tostring(item), order);
		index++;
		const element = item as React.ReactElement;
		const baseKey = element.key !== undefined ? tostring(element.key) : `child-${order}`;
		const uniqueKey = seenKeys.has(baseKey) ? `${baseKey}-${order}` : baseKey;
		seenKeys.add(uniqueKey);
		return (
			<SlotItem key={uniqueKey} index={index} count={count} order={order} siblings={siblings}>
				{item as React.ReactNode}
			</SlotItem>
		);
	});
}

/** A loose run of text inside a container (an "anonymous inline box"). */
function TextRun({ text, order }: { text: string; order: number }) {
	const doc = useContext(DocumentContext)!;
	const parent = useContext(ParentContext)!;
	const c = parent.computed;
	const fill = parent.layout === "block";
	const wrap = fill && prop(c, "white-space") !== "nowrap" && prop(c, "white-space") !== "pre";
	const [shown, rich] = decorateText(transformText(c, text), prop(c, "text-decoration-line"));
	return (
		<textlabel
			{...textProps(c, doc, 1)}
			Text={shown}
			RichText={rich}
			BackgroundTransparency={1}
			Size={new UDim2(fill ? 1 : 0, 0, 0, 0)}
			AutomaticSize={fill ? Enum.AutomaticSize.Y : Enum.AutomaticSize.XY}
			TextWrapped={wrap}
			TextXAlignment={TEXT_X[alignment(prop(c, "text-align")) ?? "start"]}
			LayoutOrder={order}
		/>
	);
}

/** Lays out the root of a Hula document: children flow as blocks. */
export function renderRootChildren(children: HtmlNode) {
	return renderChildren(children, (text, order) => <TextRun key={`text-${order}`} text={text} order={order} />);
}

// ---------------------------------------------------------------- the element

/** Options of a <select>: its <option> children, including those inside <optgroup>. */
function collectOptions(children: HtmlNode, out: OptionData[] = []): OptionData[] {
	for (const child of flattenChildren(children)) {
		if (!isHtmlChild(child)) continue;
		const p = child.props;
		if (p.__tag === "optgroup") collectOptions(p.children, out);
		else if (p.__tag === "option") {
			const text = flattenChildren(p.children).map((t) => tostring(t)).join("");
			out.push({ value: p.value !== undefined ? tostring(p.value) : text, label: text, disabled: p.disabled === true });
		}
	}
	return out;
}

// ---------------------------------------------------------------- paint, position and pseudo-elements

interface PaintKind {
	hasText: boolean;
	image: boolean;
	/** Rendered as a CanvasGroup: opacity fades the whole subtree. */
	group: boolean;
	absolute: boolean;
	ctx: LenContext;
	/** Position and AnchorPoint from anchor positioning, which replace left/top. */
	place?: [UDim2, Vector2];
}

/** Where an absolutely positioned box sits in its containing block: [Position, AnchorPoint]. */
function placement(c: Computed, t: Transform): LuaTuple<[UDim2, Vector2]> {
	const left = length(c, "left");
	const right = length(c, "right");
	const top = length(c, "top");
	const bottom = length(c, "bottom");
	let x = new UDim();
	let ax = 0;
	if (left !== undefined) x = new UDim(left.pct, left.px);
	else if (right !== undefined) {
		x = new UDim(1 - right.pct, -right.px);
		ax = 1;
	}
	let y = new UDim();
	let ay = 0;
	if (top !== undefined) y = new UDim(top.pct, top.px);
	else if (bottom !== undefined) {
		y = new UDim(1 - bottom.pct, -bottom.px);
		ay = 1;
	}
	// translate(-50%) moves by half the box's own size, which is what AnchorPoint does.
	return $tuple(new UDim2(x.Scale, x.Offset + t.x.px, y.Scale, y.Offset + t.y.px), new Vector2(ax - t.x.pct, ay - t.y.pct));
}

/**
 * Where a modal dialog sits on the page: centered on an axis whose margins are auto (CSS: inset 0 + margin auto),
 * otherwise placed by top/right/bottom/left like any fixed box (a sheet pinned to one side).
 */
function modalPlacement(c: Computed, t: Transform): LuaTuple<[UDim2, Vector2]> {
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

/** The instance properties that animate: colors, transparencies, rotation, and position for absolute boxes. */
function paintOf(c: Computed, kind: PaintKind): Record<string, unknown> {
	const opacity = opacityOf(c);
	const own = kind.group ? 1 : opacity;
	const background = colorOf(c, "background-color");
	const out: Record<string, unknown> = {
		BackgroundColor3: background?.[0] ?? new Color3(),
		BackgroundTransparency: background !== undefined ? 1 - background[1] * own : 1,
	};
	if (kind.hasText) {
		const [color, alpha] = colorOf(c, "color") ?? [new Color3(), 1];
		out.TextColor3 = color;
		out.TextTransparency = 1 - alpha * own;
	}
	if (kind.image) out.ImageTransparency = 1 - own;
	if (kind.group) out.GroupTransparency = 1 - opacity;
	const t = readTransform(c, kind.ctx);
	out.Rotation = t.rotate;
	if (kind.absolute) {
		const [position, anchor] = kind.place ?? placement(c, t);
		out.Position = position;
		out.AnchorPoint = anchor;
	}
	return out;
}

/** The text a ::before / ::after box shows, or undefined when it has no box (content: none or normal). */
function contentText(c: Computed, el: El): string | undefined {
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

/** Pointer position inside a GUI object, in its own pixels. */
function pointerEvent(host: GuiObject, value: string): HulaEvent {
	let mouse = UserInputService.GetMouseLocation();
	const gui = host.FindFirstAncestorWhichIsA("ScreenGui");
	if (gui !== undefined && !gui.IgnoreGuiInset) mouse = mouse.sub(GuiService.GetGuiInset()[0]);
	const event = makeEvent(value);
	event.offsetX = mouse.X - host.AbsolutePosition.X;
	event.offsetY = mouse.Y - host.AbsolutePosition.Y;
	event.target.clientWidth = host.AbsoluteSize.X;
	event.target.clientHeight = host.AbsoluteSize.Y;
	return event;
}

/** A child instance (UIStroke, UIScale) whose properties transition like the element's own. */
function AnimatedPart({
	className,
	values,
	transitions,
	children,
}: {
	className: string;
	values: Record<string, unknown>;
	transitions?: Transitions;
	children?: React.ReactNode;
}) {
	const [host, setHost] = useState<Instance>();
	const own: Record<string, unknown> = { ...values };
	useAnimated(host, own, transitions, className);
	own.ref = setHost; // a stable ref: a new callback each render would detach and reattach every time
	return (React.createElement as unknown as (...args: unknown[]) => React.Element)(className, own, children);
}

// ---------------------------------------------------------------- the element

function renderHtmlElementEntry(props: Props) {
	const stats = useContext(StatsContext);
	if (stats === undefined) return renderElement(props);
	const start = os.clock();
	const result = renderElement(props);
	stats.renders++;
	stats.seconds += os.clock() - start;
	return result;
}

export const HtmlElement = memo((props: Props) => renderHtmlElementEntry(props));

const HTML_ELEMENT_TYPES = new Set<unknown>([HtmlElement]);
const TAG_COMPONENTS = new Map<string, React.ComponentType<Props>>();

/** Dedicated memoized component per HTML tag so React unmounts/remounts across tag changes (e.g. <input> -> <button>). */
export function getHtmlTagComponent(tag: string): React.ComponentType<Props> {
	let comp = TAG_COMPONENTS.get(tag);
	if (comp === undefined) {
		comp = memo((props: Props) => renderHtmlElementEntry(props));
		TAG_COMPONENTS.set(tag, comp);
		HTML_ELEMENT_TYPES.add(comp);
	}
	return comp;
}

/** Render counters for HulaProvider's debug output. */
export interface RenderStats {
	renders: number;
	seconds: number;
}
export const StatsContext = createContext<RenderStats | undefined>(undefined);

function renderElement(given: Props) {
	const [overrides, setOverrides] = useState<Overrides>(new Map());
	const props = withOverrides(given, overrides);
	const propsRef = useRef(props);
	propsRef.current = props;
	const givenRef = useRef(given);
	givenRef.current = given;
	// Compute class set once per render so handle.hasClass and makeEl share it (O(1) lookup vs 11 gmatch scans).
	const classesNow = classSet(props);
	const classesRef = useRef(classesNow);
	classesRef.current = classesNow;
	const parentInfoRef = useRef<ParentInfo>();
	const absCtxRef = useRef<{ layer?: Frame }>();
	const handleRef = useRef<Handle>();
	if (handleRef.current === undefined)
		handleRef.current = {
			tag: given.__tag,
			attr: (name) => readAttr(propsRef.current, name),
			set: (name, value) =>
				setOverrides((current) => {
					const upcoming = new Map<string, [string | undefined, unknown]>();
					for (const [k, v] of current) upcoming.set(k, v);
					upcoming.set(name, [value, (givenRef.current as unknown as Record<string, unknown>)[name]]);
					return upcoming;
				}),
			hasClass: (cls) => classesRef.current.has(cls),
		};
	const handle = handleRef.current;
	const groups = useContext(GroupsContext);
	const closePopover = useContext(PopoverContext);
	const doc = useContext(DocumentContext);
	const parent = useContext(ParentContext);
	if (doc === undefined || parent === undefined) error("Hula: HTML elements must be inside <HulaProvider>");
	const slot = useContext(SlotContext);
	const overlay = useContext(OverlayContext);
	const toggleDetails = useContext(DetailsContext);
	const containing = useContext(AbsoluteContext);
	const tag = props.__tag;
	const pseudo = props.__pseudo;
	const inputType = (props.type ?? "text").lower();
	const disabled = props.disabled === true;
	const propValue = props.value !== undefined ? tostring(props.value) : undefined;

	// Every hook runs on every render, whatever the tag, so React's hook order stays fixed.
	const [ui, setUi] = useState(IDLE);
	const [ownChecked, setOwnChecked] = useState(props.defaultChecked ?? props.checked ?? false);
	const [ownOpen, setOwnOpen] = useState(props.open === true);
	const [ownModal, setOwnModal] = useState(false);
	const [, setMoved] = useState(0);
	const openRef = useRef(false);
	const hostRef = useRef<GuiObject>();
	const textBoxRef = useRef<TextBox>();
	const [ownValue, setOwnValue] = useState(props.defaultValue !== undefined ? tostring(props.defaultValue) : propValue);
	const [popupOpen, setPopupOpen] = useState(false);
	const [host, setHost] = useState<GuiObject>();
	const [layer, setLayer] = useState<Frame>();
	const lastValidNumber = useRef("");
	const mounted = useRef(false);
	const wasGroup = useRef(false);
	const cursorIdRef = useRef<number>();
	const randomNameRef = useRef<string>();
	const wasVisibleRef = useRef(false);
	const [exiting, setExiting] = useState(false);
	const [, setAssetTick] = useState(0);
	const set = (patch: Partial<UiState>) => setUi((s) => ({ ...s, ...patch }));
	useEffect(() => {
		mounted.current = true;
		return () => {
			if (cursorIdRef.current !== undefined) doc.cursor.leave(cursorIdRef.current);
		};
	}, [doc]);
	useEffect(() => {
		if (host === undefined || !doc.randomizeNames) return;
		if (randomNameRef.current === undefined) randomNameRef.current = doc.nextRandomName();
		host.Name = randomNameRef.current;
	}, [host, doc]);

	const isCheckable = tag === "input" && (inputType === "checkbox" || inputType === "radio");
	const rawClass = tostring(props.class ?? props.className ?? "");
	const isSwitch = isCheckable && (props.role === "switch" || ` ${rawClass} `.find(" switch ", 1, true)[0] !== undefined);
	const isRange = tag === "input" && inputType === "range";
	const checked = props.checked ?? ownChecked;
	const isPopover = props.popover !== undefined && props.popover !== false;
	const popoverMode = props.popover === "manual" ? "manual" : "auto";
	const opens = pseudo === undefined && (tag === "details" || tag === "dialog" || isPopover);
	const controlledOpen = props.onToggle !== undefined && props.open !== undefined;
	const open = opens ? (controlledOpen ? props.open === true : ownOpen) : props.open === true;
	openRef.current = open;
	hostRef.current = host;
	const attr = (name: string) => readAttr(props, name);
	const closeDialog = useContext(DialogContext);

	/** Opens or closes this dialog, popover or details. `asModal`: a dialog opened as with showModal(). */
	const changeOpen = (upcoming: boolean, asModal = false) => {
		if (upcoming === openRef.current) {
			// Context menus re-invoked while already open need a re-render to move to the new cursor point.
			if (upcoming) setMoved((n) => n + 1);
			return;
		}
		if (tag === "details" && !accordionChange(handle, groups.get("accordion"), upcoming, (other) => other.setOpen?.(false))) return;
		if (tag === "details") groups.get("treeitem")?.root.set("aria-expanded", upcoming ? "true" : "false");
		openRef.current = upcoming;
		if (upcoming) setOwnModal(asModal);
		if (!controlledOpen) setOwnOpen(upcoming);
		const group = upcoming && tag === "details" && props.name !== undefined ? doc.detailsGroups.get(props.name) : undefined;
		if (group !== undefined) for (const close of group) close(changeOpen);
		props.onToggle?.(makeEvent("", false, upcoming));
	};
	// An open attribute set later (open={state}) opens or closes it too.
	useEffect(() => {
		if (opens && !controlledOpen && props.open !== undefined && props.open !== openRef.current) changeOpen(props.open === true);
	}, [props.open]);
	const value = propValue ?? ownValue;

	const setChecked = (upcoming: boolean) => {
		if (props.checked === undefined) setOwnChecked(upcoming);
		props.onChange?.(makeEvent(propValue ?? "on", upcoming));
	};
	const activate = () => {
		if (disabled) return;
		if (tag === "input" && inputType === "checkbox") setChecked(!checked);
		else if (tag === "input" && inputType === "radio") {
			const group = props.name !== undefined ? doc.radios.get(props.name) : undefined;
			if (group !== undefined) for (const listener of group) listener(propValue ?? "on");
			else setChecked(true);
		} else if (textBoxRef.current !== undefined) textBoxRef.current.CaptureFocus();
		else if (host !== undefined && host.IsA("TextBox")) host.CaptureFocus();
		else props.onClick?.(makeEvent(value));
	};

	// <label for="id"> reaches this control through the document registry.
	const activateRef = useRef(activate);
	activateRef.current = activate;
	useEffect(() => {
		const id = props.id;
		if (id === undefined || pseudo !== undefined) return;
		const fn = () => activateRef.current();
		doc.controls.set(id, fn);
		return () => {
			if (doc.controls.get(id) === fn) doc.controls.delete(id);
		};
	}, [doc, props.id, pseudo]);

	if (tag === "details") handle.setOpen = (upcoming) => changeOpen(upcoming);
	// number-input.js calls stepUp() / stepDown(): one step, kept inside min and max.
	if (tag === "input" && inputType === "number")
		handle.step = (direction) => {
			const stepSize = tonumber(props.step) ?? 1;
			let upcoming = (tonumber(value) ?? 0) + direction * stepSize;
			const low = tonumber(props.min);
			const high = tonumber(props.max);
			if (low !== undefined) upcoming = math.max(upcoming, low);
			if (high !== undefined) upcoming = math.min(upcoming, high);
			const text = tostring(upcoming);
			if (props.value === undefined) setOwnValue(text);
			props.onChange?.(makeEvent(text));
		};

	// Every element with an id is reachable by scripts (a tab's aria-controls panel, a sidebar trigger's target).
	useEffect(() => {
		const id = props.id;
		if (id === undefined || pseudo !== undefined) return;
		doc.handles.set(id, handle);
		return () => {
			if (doc.handles.get(id) === handle) doc.handles.delete(id);
		};
	}, [doc, props.id, pseudo]);
	const isSidebar = pseudo === undefined && handle.hasClass("app-sidebar");
	useEffect(() => {
		if (!isSidebar) return;
		doc.sidebars.add(handle);
		return () => {
			doc.sidebars.delete(handle);
		};
	}, [doc, isSidebar]);
	// Joining the nearest group of its kind: a tab its tab list, a toggle its toggle group...
	useEffect(() => {
		if (pseudo !== undefined) return;
		const kind = memberKind(handle);
		const group = kind !== undefined ? groups.get(kind) : undefined;
		if (group === undefined) return;
		group.members.add(handle);
		return () => {
			group.members.delete(handle);
		};
	}, [groups, pseudo]);
	// The groups this element starts, merged over the ones it sits in. Stable, so members stay registered.
	const ownGroups = useRef(new Map<string, Group>());
	const startedKinds = pseudo === undefined ? groupKinds(handle) : [];
	const childGroups = useMemo((): Groups => {
		if (startedKinds.size() === 0) return groups;
		const merged = new Map<string, Group>();
		for (const [kind, group] of groups) merged.set(kind, group);
		for (const kind of startedKinds) {
			let group = ownGroups.current.get(kind);
			if (group === undefined) {
				group = { root: handle, members: new Set() };
				ownGroups.current.set(kind, group);
			}
			merged.set(kind, group);
		}
		return merged;
	}, [groups, startedKinds.join(",")]);

	// Dialogs, popovers and details register by id so buttons elsewhere can open them.
	const changeOpenRef = useRef(changeOpen);
	changeOpenRef.current = changeOpen;
	// Stable callbacks for PopoverContext / DialogContext / DetailsContext so React.memo subtrees never re-render on parent updates.
	const closeSelfRef = useRef<() => void>();
	if (closeSelfRef.current === undefined) closeSelfRef.current = () => changeOpenRef.current(false);
	const toggleSelfRef = useRef<() => void>();
	if (toggleSelfRef.current === undefined) toggleSelfRef.current = () => changeOpenRef.current(!openRef.current);
	const autoPopover = isPopover && popoverMode === "auto";
	useEffect(() => {
		const id = props.id;
		if (id === undefined || !opens) return;
		const opener = {
			set: (upcoming: boolean, asModal?: boolean) => changeOpenRef.current(upcoming, asModal),
			isOpen: () => openRef.current,
			host: () => hostRef.current,
			auto: autoPopover,
		};
		doc.openers.set(id, opener);
		return () => {
			if (doc.openers.get(id) === opener) doc.openers.delete(id);
		};
	}, [doc, props.id, opens, autoPopover]);

	// <details name="x"> is an exclusive group: opening one closes the rest.
	useEffect(() => {
		const name = props.name;
		if (tag !== "details" || name === undefined || pseudo !== undefined) return;
		let group = doc.detailsGroups.get(name);
		if (group === undefined) {
			group = new Set();
			doc.detailsGroups.set(name, group);
		}
		const listener = (opened: unknown) => {
			if (opened !== changeOpenRef.current && openRef.current) changeOpenRef.current(false);
		};
		group.add(listener);
		return () => {
			group!.delete(listener);
			if (group!.size() === 0) doc.detailsGroups.delete(name);
		};
	}, [doc, tag, props.name, pseudo]);

	// Light dismiss: an open auto popover closes on a click outside it; Escape closes it and modal dialogs.
	const modalNow = tag === "dialog" && (props.modal === true || ownModal);
	useEffect(() => {
		if (!open || !opens) return;
		const lightDismiss = isPopover && popoverMode === "auto";
		// shadcn-html's alert-dialog.js blocks Escape; closedby="none" does natively.
		const alertDialog = (props.class ?? "").find("alert-dialog", 1, true)[0] !== undefined;
		const escapes = (lightDismiss || modalNow) && attr("closedby") !== "none" && !alertDialog;
		if (!lightDismiss && !escapes) return;
		const connection = UserInputService.InputBegan.Connect((input) => {
			if (input.KeyCode === Enum.KeyCode.Escape) {
				if (escapes) changeOpen(false);
				return;
			}
			const kind = input.UserInputType;
			if (!lightDismiss || (kind !== Enum.UserInputType.MouseButton1 && kind !== Enum.UserInputType.Touch)) return;
			const point = new Vector2(input.Position.X, input.Position.Y);
			if (inside(hostRef.current, point)) return;
			if (props.id !== undefined && inside(doc.invokers.get(props.id), point)) return; // its button toggles it itself
			for (const [, other] of doc.openers)
				if (other.auto && other.isOpen() && other.host() !== hostRef.current && inside(other.host(), point)) return;
			changeOpen(false);
		});
		return () => connection.Disconnect();
	}, [open, modalNow]);

	// An anchored popover follows its button when that moves (scrolling, layout changes).
	useEffect(() => {
		if (!open || !isPopover || props.id === undefined) return;
		const anchor = doc.invokers.get(props.id);
		if (anchor === undefined) return;
		const bump = () => setMoved((n) => n + 1);
		const connections = [anchor.GetPropertyChangedSignal("AbsolutePosition").Connect(bump), anchor.GetPropertyChangedSignal("AbsoluteSize").Connect(bump)];
		return () => {
			for (const connection of connections) connection.Disconnect();
		};
	}, [open]);

	/** popovertarget, commandfor and shadcn-html's trigger attributes. */
	const invoke = (from: GuiObject | undefined) => {
		const ask = invocation(attr);
		if (ask === undefined) return;
		const target = doc.openers.get(ask.target);
		if (target === undefined) return;
		if (from !== undefined) doc.invokers.set(ask.target, from);
		doc.points.delete(ask.target);
		const upcoming = ask.action === "toggle" ? !target.isOpen() : ask.action !== "hide";
		// One auto popover at a time, unless the new one opens from inside an open one (a submenu).
		if (upcoming && target.auto)
			for (const [, other] of doc.openers) {
				const otherHost = other.host();
				const nested = from !== undefined && otherHost !== undefined && from.IsDescendantOf(otherHost);
				if (other !== target && other.auto && other.isOpen() && !nested) other.set(false);
			}
		target.set(upcoming, ask.action === "modal");
	};
	const invokes = pseudo === undefined && invocation(attr) !== undefined;
	const scripted = pseudo === undefined && isInteractive(handle);
	const lightsUp = pseudo === undefined && highlights(handle);
	const tooltipTrigger = pseudo === undefined && attr("data-tooltip-trigger") !== undefined;
	const rightClick = (input: InputObject) => {
		if (input.UserInputType !== Enum.UserInputType.MouseButton2 || attr("data-context-menu") === undefined) return;
		contextMenu(handle, doc, new Vector2(input.Position.X, input.Position.Y));
	};
	const sinkGroups = childGroups;
	const closes = pseudo === undefined && closeDialog !== undefined && closesDialog(attr);

	// Radios with the same name: picking one tells the others.
	useEffect(() => {
		const name = props.name;
		if (!(tag === "input" && inputType === "radio") || name === undefined || pseudo !== undefined) return;
		let group = doc.radios.get(name);
		if (group === undefined) {
			group = new Set();
			doc.radios.set(name, group);
		}
		const mine = propValue ?? "on";
		const listener = (picked: string) => {
			if (picked === mine) setChecked(true);
			else if (props.checked === undefined) setOwnChecked(false);
		};
		group.add(listener);
		return () => {
			group!.delete(listener);
			if (group!.size() === 0) doc.radios.delete(name);
		};
	}, [tag, inputType, props.name, propValue, props.checked, props.onChange]);

	const live = new Map<string, boolean>();
	if (isCheckable) live.set("checked", checked);
	if (opens) live.set("open", open);
	const el: El =
		pseudo !== undefined
			? { ...parent.el, pseudo }
			: makeEl(tag, props, parent.el, slot, disabled ? { ...ui, hover: false, active: false } : ui, live, classesNow);
	const c = doc.engine.compute(el, parent.computed, pseudo !== undefined ? undefined : props.style);
	const display = prop(c, "display") ?? "inline";
	const tracksHover = pseudo === undefined && doc.engine.tracksState(el, "hover");
	const tracksActive = pseudo === undefined && doc.engine.tracksState(el, "active");
	const tracksFocus = pseudo === undefined && doc.engine.tracksState(el, "focus");
	const pseudoText = pseudo !== undefined ? contentText(c, el) : undefined;
	const position = prop(c, "position") ?? "static";
	const absolute = position === "absolute" || position === "fixed";
	// Where an absolute box mounts; undefined while that layer is not ready yet.
	const target = position === "fixed" || containing === undefined ? overlay : containing.layer;
	const ctx: LenContext = { em: c.fontSize, rem: 16, vw: doc.viewport.X, vh: doc.viewport.Y };
	const transitions = readTransitions(c);

	// Exit animation for display: none on popovers/dialogs or transition-behavior: allow-discrete.
	const wantsHide = display === "none" || (pseudo !== undefined && pseudoText === undefined) || (absolute && target === undefined);
	const allowDiscrete =
		prop(c, "transition-behavior") === "allow-discrete" || (opens && transitions !== undefined && transitions.has("opacity"));
	let exitDuration = 0;
	if (allowDiscrete && transitions !== undefined) {
		for (const [, tw] of transitions) exitDuration = math.max(exitDuration, tw.Time);
		exitDuration = math.min(exitDuration, 0.35);
	}
	useEffect(() => {
		if (!wantsHide) {
			wasVisibleRef.current = true;
			if (exiting) setExiting(false);
			return;
		}
		if (wasVisibleRef.current && exitDuration > 0 && !(absolute && target === undefined)) {
			wasVisibleRef.current = false;
			setExiting(true);
			const timer = task.delay(exitDuration, () => setExiting(false));
			return () => task.cancel(timer);
		}
		wasVisibleRef.current = false;
	}, [wantsHide, exitDuration]);

	useSticky(host, !wantsHide && position === "sticky", px(c, "top", ctx), doc.scale);

	// Subscribe to async Iconify PNG / inline SVG / remote <img> / 9-slice shadow custom-asset downloads.
	const svgIconName = pseudo === undefined && tag === "svg" ? (readAttr(props, "data-icon") ?? readAttr(props, "aria-label")) : undefined;
	const inlineSvgMarkup = pseudo === undefined && tag === "svg" ? readAttr(props, "data-svg") : undefined;
	const imgSrc = pseudo === undefined && tag === "img" ? props.src : undefined;
	const isNativeSelect = pseudo === undefined && tag === "select";
	const asyncAssetKey =
		svgIconName ??
		(inlineSvgMarkup !== undefined ? `svg:${inlineSvgMarkup}` : undefined) ??
		(imgSrc !== undefined && (imgSrc.sub(1, 8) === "https://" || imgSrc.sub(1, 7) === "http://") ? imgSrc : undefined);
	useEffect(() => {
		if (isNativeSelect) {
			const u1 = doc.icons.subscribe("chevron-down", () => setAssetTick((n) => n + 1));
			const u2 = doc.icons.subscribe("check", () => setAssetTick((n) => n + 1));
			return () => {
				u1();
				u2();
			};
		}
		if (asyncAssetKey === undefined) return;
		if (inlineSvgMarkup !== undefined) {
			// Subscribe by exact hash key generated inside IconRegistry
			let h = 5381;
			const payload = `128:${inlineSvgMarkup}`;
			for (let i = 1; i <= payload.size(); i++) h = (h * 33 + string.byte(payload, i)[0]) % 2147483647;
			return doc.icons.subscribe(`svg:${string.format("%x", h)}`, () => setAssetTick((n) => n + 1));
		}
		return doc.icons.subscribe(asyncAssetKey, () => setAssetTick((n) => n + 1));
	}, [doc, asyncAssetKey, inlineSvgMarkup, isNativeSelect]);

	// Register ScrollingFrames with ScrollManager for strict cursor-based scroll isolation.
	useEffect(() => {
		if (host === undefined || !host.IsA("ScrollingFrame")) return;
		doc.scroll.register(host);
		return () => doc.scroll.unregister(host);
	}, [doc, host]);

	// Register named elements (id / data-component / data-hula-id) with PresenceManager for live AI cursors & highlights.
	const presenceId = props.id;
	const presenceComp = props["data-component"] as string | undefined;
	const presenceHulaId = props["data-hula-id"] as string | undefined;
	useEffect(() => {
		if (host === undefined || pseudo !== undefined) return;
		const keys: string[] = [];
		if (presenceId !== undefined && presenceId !== "") keys.push(presenceId);
		if (presenceComp !== undefined && presenceComp !== "") keys.push(presenceComp);
		if (presenceHulaId !== undefined && presenceHulaId !== "") keys.push(presenceHulaId);
		if (keys.size() === 0) return;
		for (const k of keys) doc.presence.registerTarget(k, host);
		return () => {
			for (const k of keys) doc.presence.unregisterTarget(k, host);
		};
	}, [doc, host, pseudo, presenceId, presenceComp, presenceHulaId]);

	// Sync CSS cursor if this element is currently hovered.
	const rawCursor = prop(c, "cursor");
	useEffect(() => {
		if (cursorIdRef.current !== undefined && rawCursor !== undefined) doc.cursor.update(cursorIdRef.current, rawCursor);
	}, [doc, rawCursor]);

	// Experimental CSS backdrop-filter: blur(Npx) registration (zero-cost when doc.blur is disabled).
	const backdropBlurPx =
		!wantsHide && pseudo === undefined ? parseBackdropBlur(prop(c, "backdrop-filter") ?? prop(c, "-webkit-backdrop-filter"), ctx) : 0;
	const blurCornerPx = backdropBlurPx > 0 ? parseCornerRadii(c, ctx).maxPx : 0;
	useEffect(() => {
		if (host === undefined || backdropBlurPx <= 0) return;
		return doc.blur.register(host, backdropBlurPx, blurCornerPx);
	}, [doc, host, backdropBlurPx, blurCornerPx]);

	if (wantsHide && !exiting) {
		useAnimated(undefined, {}, undefined, "none");
		useKeyframes(undefined, undefined);
		useNativeShadows(undefined, undefined, undefined, 1);
		return undefined;
	}

	// Which children show: a closed <details> shows only its <summary>; <select> draws its options itself.
	let shownChildren: HtmlNode = pseudo !== undefined ? (pseudoText !== "" ? pseudoText : undefined) : props.children;
	if (tag === "details" && !open) {
		const summaries: defined[] = [];
		for (const child of flattenChildren(props.children))
			if (isHtmlChild(child) && child.props.__tag === "summary") summaries.push(child);
		shownChildren = summaries as unknown as HtmlNode;
	}
	const native = pseudo === undefined;
	const options = native && tag === "select" ? collectOptions(props.children) : [];
	const selectedOption = options.find((o) => o.value === value) ?? options[0];
	if (native && (tag === "select" || isCheckable || isRange || tag === "progress" || tag === "meter" || tag === "textarea"))
		shownChildren = undefined;

	const children = flattenChildren(shownChildren);
	let textOnly = children.size() > 0;
	for (const child of children) if (!isText(child)) textOnly = false;
	let ownText = textOnly ? transformText(c, children.map((t) => tostring(t)).join("")) : "";

	// Markers: list items and summaries.
	const marker =
		native && (display === "list-item" || tag === "summary")
			? markerText(prop(c, "list-style-type") ?? (tag === "summary" ? (open ? "disclosure-open" : "disclosure-closed") : undefined), slot.index)
			: undefined;
	const appearanceNone = prop(c, "appearance") === "none";
	if (native && tag === "select") {
		// Render selected label (fill width) + IconRegistry chevron-down icon (flush-right) inside the button.
		ownText = "";
		textOnly = true;
	} else if (native && isCheckable) {
		// shortcut: a checkbox tick drawn with one-sided borders cannot be drawn in Roblox, so checkboxes keep a glyph.
		const glyph = isSwitch || (appearanceNone && inputType === "radio") ? "" : inputType === "checkbox" ? "✓" : "●";
		ownText = checked ? glyph : "";
		textOnly = true;
	}

	// ::before and ::after. Absolute ones mount in a layer; in-flow ones join the text or the children.
	const pseudoNodes: React.Element[] = [];
	const flowPseudo: Partial<Record<"before" | "after", React.Element>> = {};
	if (native && doc.engine.mayHavePseudo(el) && !(isCheckable && inputType === "checkbox" && !isSwitch)) {
		for (const which of ["before", "after"] as const) {
			const pc = doc.engine.compute({ ...el, pseudo: which }, c);
			const text = contentText(pc, el);
			if (text === undefined || prop(pc, "display") === "none") continue;
			const node = <HtmlElement key={`::${which}`} __tag={tag} __pseudo={which} />;
			const ppos = prop(pc, "position");
			if (ppos === "absolute" || ppos === "fixed") pseudoNodes.push(node);
			else if (textOnly) ownText = which === "before" ? text + ownText : ownText + text;
			else flowPseudo[which] = node;
		}
	}
	if (marker !== undefined && textOnly) ownText = `${marker} ${ownText}`;

	// <svg> icon resolution via IconRegistry (custom inline SVG, Iconify PNG via getcustomasset, or glyph fallback).
	const inlineSvgAsset = native && tag === "svg" && inlineSvgMarkup !== undefined ? doc.icons.resolveInlineSvg(inlineSvgMarkup, 128) : undefined;
	const svgIcon =
		inlineSvgAsset !== undefined
			? { kind: "image" as const, value: inlineSvgAsset, keepColor: true }
			: native && tag === "svg"
				? (() => {
						const r = doc.icons.resolve(attr("data-icon") ?? attr("aria-label"));
						return r !== undefined ? { kind: r.kind, value: r.value, keepColor: false } : undefined;
					})()
				: undefined;
	if (svgIcon?.kind === "glyph") {
		ownText = svgIcon.value;
		textOnly = true;
	}

	// What this element is in Roblox.
	const isTextBox = native && ((tag === "input" && !isCheckable && !isRange) || tag === "textarea");
	const labelFor = native && tag === "label" ? (props.htmlFor ?? props.for) : undefined;
	const isButton =
		native &&
		!isTextBox &&
		(tag === "button" ||
			tag === "select" ||
			tag === "summary" ||
			isCheckable ||
			labelFor !== undefined ||
			props.onClick !== undefined ||
			invokes ||
			closes ||
			scripted);
	const overflow = prop(c, "overflow-y") ?? prop(c, "overflow");
	const scrolls = overflow === "auto" || overflow === "scroll";

	// Motion & rounded clipping (supports uniform & per-corner border-radius).
	const cornerRadii = parseCornerRadii(c, ctx);
	const cornerRadius = cornerRadii.udim;
	const clipsRound =
		!scrolls &&
		tag !== "progress" &&
		tag !== "meter" &&
		(overflow === "hidden" || overflow === "clip") &&
		cornerRadii.isPill;
	const opacity = exiting ? 0 : opacityOf(c);
	const startC = !mounted.current && doc.engine.hasStartingStyles ? doc.engine.compute(el, parent.computed, props.style, true) : undefined;
	const animation = readAnimation(c);
	const stops = animation !== undefined ? doc.engine.keyframes(animation.name) : undefined;
	let fades = opacity < 1 || transitions?.has("opacity") === true || (startC !== undefined && opacityOf(startC) !== opacity);
	if (stops !== undefined) for (const stop of stops) for (const d of stop.decls) if (d.prop === "opacity") fades = true;
	const containerClass = scrolls ? "ScrollingFrame" : "Frame";
	// Full-width / sheet / large (>900px) surfaces exceed Roblox's 1024px CanvasGroup texture budget and render blurry; keep them native Frames.
	const largeSurface =
		el.classes.has("sheet") ||
		prop(c, "width") === "100%" ||
		prop(c, "height") === "100%" ||
		(host !== undefined && (host.AbsoluteSize.X > 900 || host.AbsoluteSize.Y > 900));
	if (largeSurface) wasGroup.current = false;
	else if ((fades || clipsRound) && !textOnly && !isTextBox && containerClass === "Frame") wasGroup.current = true;
	// TextBox renders inside an outer Frame wrapper (UIPadding on TextBox directly breaks Roblox's caret alignment).
	const className = isTextBox
		? "Frame"
		: (native && tag === "img") || svgIcon?.kind === "image"
			? "ImageLabel"
			: isButton
				? "TextButton"
				: textOnly
					? "TextLabel"
					: containerClass === "Frame" && wasGroup.current
						? "CanvasGroup"
						: containerClass;
	const hasText = className === "TextLabel" || className === "TextButton";
	const anchor = isPopover && open && props.id !== undefined ? doc.invokers.get(props.id) : undefined;
	const point = isPopover && open && props.id !== undefined ? doc.points.get(props.id) : undefined;
	const placedModal = native && modalNow && open && overlay !== undefined;
	const place = placedModal
		? modalPlacement(c, readTransform(c, ctx))
		: point !== undefined && overlay !== undefined && absolute
			? pointPlacement(point, overlay, doc.scale)
			: anchor !== undefined && overlay !== undefined && absolute
				? anchorPlacement(c, readTransform(c, ctx), anchor, overlay, host?.AbsoluteSize, doc.scale)
				: undefined;
	// A modal dialog is placed like an absolute box (its own Position), whatever its CSS position.
	const kind: PaintKind = {
		hasText,
		image: className === "ImageLabel",
		group: className === "CanvasGroup",
		absolute: absolute || placedModal,
		ctx,
		place,
	};

	// Children layout.
	const grid = isGrid(display) ? parseGridColumns(prop(c, "grid-template-columns")) : undefined;
	let layout: Layout = "block";
	if (isFlex(display)) layout = (prop(c, "flex-direction") ?? "row").sub(1, 6) === "column" ? "column" : "row";
	else if (grid !== undefined) layout = "row";
	else if (!textOnly) {
		let allInline = children.size() > 0;
		for (const child of children) {
			if (isText(child)) continue;
			if (!isHtmlChild(child)) {
				allInline = false;
				break;
			}
			const childEl = makeEl(child.props.__tag, child.props, el, { index: 1, count: 1, order: 0 }, IDLE);
			const childStyle = doc.engine.compute(childEl, c, child.props.style);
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

	// Size. "auto" width fills the parent for block-level boxes in block flow and stretched flex columns.
	const modal = native && modalNow && open && overlay !== undefined;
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
	const xAxis = axis(c, "width", fillWidth || tag === "br", ctx);
	const yAxis = axis(c, "height", false, ctx);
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
	// Roblox GUI Invariant #1: never emit a scale-sized width or height inside an AutomaticSize parent —
	// it feeds back infinitely (1500px+ popovers on X, 30,000px+ infinite scroll on Y like .image > img { height: 100% }).
	let stretchedInAutoWidth = false;
	if (!absolute && !modal && parent.autoWidth && width.Scale > 0) {
		if (width.Scale >= 0.99) stretchedInAutoWidth = true;
		width = new UDim(0, width.Offset);
		autoX = true;
	}
	const aspectRatio = parseAspectRatio(prop(c, "aspect-ratio")) ?? parseAspectRatio(prop(parent.computed, "aspect-ratio"));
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
	// CSS Anchor Positioning: width: anchor-size(width) / height: anchor-size(height).
	if (anchor !== undefined) {
		const wRaw = prop(c, "width") ?? "";
		const hRaw = prop(c, "height") ?? "";
		if (autoX && wRaw.find("anchor-size(", 1, true)[0] !== undefined) {
			const pxW = math.round((wRaw.find("height", 1, true)[0] !== undefined ? anchor.AbsoluteSize.Y : anchor.AbsoluteSize.X) / doc.scale);
			width = new UDim(0, pxW);
			autoX = false;
		}
		if (sizesToContent && hRaw.find("anchor-size(", 1, true)[0] !== undefined) {
			const pxH = math.round((hRaw.find("width", 1, true)[0] !== undefined ? anchor.AbsoluteSize.X : anchor.AbsoluteSize.Y) / doc.scale);
			height = new UDim(0, pxH);
			sizesToContent = false;
		}
	}
	// Uniform multi-column CSS Grid (e.g. repeat(3, 1fr)): divide row width evenly minus column gaps.
	if (autoX && !absolute && !modal && parent.grid !== undefined && parent.grid.uniform && parent.grid.columns > 1 && !parent.autoWidth) {
		const cols = parent.grid.columns;
		const gap = parent.gridGap ?? 0;
		width = new UDim(1 / cols, -math.ceil((gap * (cols - 1)) / cols));
		autoX = false;
	}
	if (absolute) {
		// left + right (or top + bottom) with an auto size stretch the box between them —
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

	// Paint.
	const background = colorOf(c, "background-color");
	const currentColor = colorOf(c, "color");
	// Four equal sides are a UIStroke; anything else is drawn as lines in the element's layer.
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
	const shadows = parseBoxShadow(prop(c, "box-shadow"), ctx, currentColor);
	const outline = parseOutline(c, ctx, currentColor);
	const focusRing: OutlineSpec | undefined =
		outline ?? (shadows?.ring !== undefined ? { width: shadows.ring.spread, color: shadows.ring.color, offset: 0 } : undefined);
	const drops = shadows !== undefined && shadows.drops.size() > 0 ? shadows.drops : undefined;
	const insets = shadows !== undefined && shadows.insets.size() > 0 ? shadows.insets : undefined;
	const textShadows = hasText ? parseTextShadow(prop(c, "text-shadow"), ctx, currentColor) : undefined;
	const bgGradient = parseLinearGradient(prop(c, "background-image"), currentColor, kind.group ? 1 : opacity);
	const accent = colorOf(c, "accent-color")?.[0] ?? Color3.fromRGB(0, 117, 255);
	const leading = hasText && ownText !== "" && !isCheckable && svgIcon === undefined ? halfLeading(c) : 0;
	const margins =
		modal || absolute ? [0, 0, 0, 0] : [px(c, "margin-top", ctx), px(c, "margin-right", ctx), px(c, "margin-bottom", ctx), px(c, "margin-left", ctx)];
	const hasMargin = margins[0] + margins[1] + margins[2] + margins[3] > 0;
	const pad = [px(c, "padding-top", ctx) + leading, px(c, "padding-right", ctx), px(c, "padding-bottom", ctx) + leading, px(c, "padding-left", ctx)];
	const zIndex = parseNumber(prop(c, "z-index") ?? "");
	const positioned = position !== "static";
	const cursorName = rawCursor ?? (disabled ? "not-allowed" : isButton ? "pointer" : isTextBox ? "text" : "auto");
	const pointerNone = prop(c, "pointer-events") === "none";
	const overflowX = prop(c, "overflow-x") ?? prop(c, "overflow");
	const clipsAny =
		prop(c, "overflow") === "hidden" ||
		prop(c, "overflow") === "clip" ||
		overflowX === "hidden" ||
		overflowX === "clip" ||
		overflowX === "auto" ||
		prop(c, "overflow-y") === "hidden" ||
		prop(c, "overflow-y") === "clip";

	// Referentially stable ParentInfo so React.memo children bail out when parent style/layout didn't change.
	const pxWidthNow = !autoX && width.Scale === 0 && width.Offset > 0 ? width.Offset : undefined;
	const ownMinW = px(c, "min-width", ctx);
	const effectiveMinW = ownMinW > 0 ? ownMinW : (parent.minInnerWidth ?? 0);
	const minInnerWNow = autoX ? math.max(effectiveMinW - pad[1] - pad[3], 0) : 0;
	const fillCrossMenu = autoX && effectiveMinW > 0;
	const clipRadiusNow =
		!clipsRound && (overflow === "hidden" || overflow === "clip") && cornerRadius !== undefined ? cornerRadius : undefined;
	const prevInfo = parentInfoRef.current;
	const info: ParentInfo =
		prevInfo !== undefined &&
		prevInfo.computed === c &&
		prevInfo.layout === layout &&
		prevInfo.stretch === stretchNow &&
		prevInfo.autoWidth === autoX &&
		prevInfo.autoHeight === autoY &&
		prevInfo.pxWidth === pxWidthNow &&
		prevInfo.minInnerWidth === minInnerWNow &&
		prevInfo.clipRadius === clipRadiusNow &&
		prevInfo.gridGap === gridGapNow &&
		prevInfo.grid?.columns === grid?.columns &&
		prevInfo.grid?.uniform === grid?.uniform
			? prevInfo
			: (parentInfoRef.current = {
					el,
					computed: c,
					layout,
					stretch: stretchNow,
					autoWidth: autoX,
					autoHeight: autoY,
					pxWidth: pxWidthNow,
					minInnerWidth: minInnerWNow,
					clipRadius: clipRadiusNow,
					grid,
					gridGap: gridGapNow,
				});
	const autoAny = autoX || autoY;
	const nativeShadowOk = supportsNativeUIShadow();
	const nativeCornerOk = supportsNativeIndividualCorners();
	const hasDrops = !nativeShadowOk && !autoAny && drops !== undefined && drops.size() > 0;
	const hasInsets = !nativeShadowOk && insets !== undefined && insets.size() > 0;
	const hasMixedCorners =
		!nativeCornerOk && !cornerRadii.uniform && cornerRadii.maxPx > 0 && !cornerRadii.isPill && background !== undefined && background[1] > 0;
	const shadowAsset = hasDrops ? doc.icons.resolveShadowAsset() : undefined;
	// Text-only boxes (like .tooltip) only need a positioned layer when they actually have absolute ::before/::after pseudos
	// (e.g. .switch::after thumb, .radio:checked::after dot, .dropdown-check::before checkmark).
	const hasAbsPseudo = pseudoNodes.size() > 0;
	const needsPosLayer = (positioned && !textOnly && !isTextBox) || hasAbsPseudo;
	const layered = needsPosLayer || sideLines || hasDrops || hasInsets || hasMixedCorners;
	// When autoAny is true, AbsoluteLayer mounts OUTSIDE host (as a sibling in the wrapper) so it can NEVER feed back into AutomaticSize.
	// Text-only items without sideLines (like .dropdown-check) mount AbsoluteLayer internally with inset-clamped offset pixels so HorizontalFlex.Fill stretches the TextButton directly.
	const externalLayer = layered && autoAny && !modal && !absolute && !(textOnly && !sideLines);
	const internalLayer = layered && !externalLayer;
	// Roblox UIGradient on TextButton/TextLabel tints TextColor3 as well as BackgroundColor3;
	// hoist linear-gradient backgrounds for text-bearing boxes onto a sibling Frame behind host (ZIndex = 0).
	const externalGrad = bgGradient !== undefined && hasText && !modal && !absolute;
	const wrapped = !modal && !absolute && (hasMargin || externalLayer || externalGrad);

	const cssOrderRaw = prop(c, "order");
	const cssOrder = cssOrderRaw !== undefined ? parseNumber(cssOrderRaw) : undefined;
	const effectiveOrder = cssOrder !== undefined ? math.floor(cssOrder) : slot.order;

	const instanceProps: Record<string, unknown> = {
		Size: wrapped ? new UDim2(autoX ? 0 : 1, 0, autoY ? 0 : 1, 0) : new UDim2(width, height),
		AutomaticSize: automatic(autoX, autoY),
		BorderSizePixel: 0,
		ClipsDescendants: clipsAny,
		Visible: prop(c, "visibility") !== "hidden",
		LayoutOrder: wrapped ? 0 : effectiveOrder,
		ZIndex: zIndex !== undefined ? math.clamp(math.floor(zIndex) + 1, 1, 1000) : 1,
		ref: setHost, // stable, so React does not detach and reattach it on every render
		Event: {
			// Hover is state only for elements a :hover rule can match; for the rest a re-render would be wasted.
			MouseEnter: (rbx: GuiObject) => {
				if (rbx.IsA("ScrollingFrame")) doc.scroll.enter(rbx);
				if (pointerNone) return;
				if (cursorName !== "auto") {
					if (cursorIdRef.current === undefined) cursorIdRef.current = doc.cursor.allocate();
					doc.cursor.enter(cursorIdRef.current, cursorName);
				}
				if (tracksHover) set({ hover: true });
				if (lightsUp) handle.set("data-highlighted", "");
				if (tooltipTrigger) tooltipHover(handle, doc, rbx, true);
				if (invokes && handle.hasClass("nav-menu-trigger")) {
					const ask = invocation(attr);
					const target = ask !== undefined ? doc.openers.get(ask.target) : undefined;
					if (target !== undefined && !target.isOpen()) invoke(rbx);
				}
				props.onMouseEnter?.(pointerEvent(rbx, value ?? ""));
			},
			MouseLeave: (rbx: GuiObject) => {
				if (rbx.IsA("ScrollingFrame")) doc.scroll.leave(rbx);
				if (cursorIdRef.current !== undefined) doc.cursor.leave(cursorIdRef.current);
				if (pointerNone) return;
				if (tracksHover || ui.active) set({ hover: false, active: false });
				if (lightsUp) handle.set("data-highlighted", undefined);
				if (tooltipTrigger) tooltipHover(handle, doc, rbx, false);
				props.onMouseLeave?.(pointerEvent(rbx, value ?? ""));
			},
			MouseMoved: props.onMouseMove !== undefined && !pointerNone ? (rbx: GuiObject) => props.onMouseMove!(pointerEvent(rbx, value ?? "")) : undefined,
			InputBegan: attr("data-context-menu") !== undefined && !pointerNone ? (_: GuiObject, input: InputObject) => rightClick(input) : undefined,
		},
	};
	if (pointerNone) assign(instanceProps, { Active: false, Selectable: false });
	if (className === "ScrollingFrame") {
		assign(instanceProps, {
			ClipsDescendants: true,
			CanvasSize: new UDim2(),
			AutomaticCanvasSize: Enum.AutomaticSize.Y,
			ScrollingDirection: Enum.ScrollingDirection.Y,
			ScrollBarThickness: 4,
			ScrollBarImageColor3: colorOf(c, "color")?.[0] ?? new Color3(0.5, 0.5, 0.5),
			ScrollBarImageTransparency: 0.72,
			VerticalScrollBarInset: Enum.ScrollBarInset.ScrollBar,
		});
	}
	if (modal || isRange) assign(instanceProps, { Active: true });

	if (hasText) {
		const wrap =
			(!autoX || length(c, "max-width", ctx) !== undefined) &&
			prop(c, "white-space") !== "nowrap" &&
			prop(c, "white-space") !== "pre";
		const pushRight = parent.layout === "row" && prop(c, "margin-left") === "auto";
		const truncate = prop(c, "text-overflow") === "ellipsis" ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None;
		assign(instanceProps, textProps(c, doc, opacity), {
			TextXAlignment: isCheckable || svgIcon !== undefined ? Enum.TextXAlignment.Center : pushRight ? Enum.TextXAlignment.Right : textAlignment(c, display),
			TextWrapped: wrap,
			TextTruncate: truncate,
		});
	}
	assign(instanceProps, paintOf(c, kind));
	if (bgGradient !== undefined && !exiting) {
		if (externalGrad) {
			// Sibling BgGradientLayer at ZIndex=0 paints the gradient behind host so TextColor3 stays untinted.
			instanceProps.BackgroundTransparency = 1;
		} else if (!hasText) {
			instanceProps.BackgroundColor3 = new Color3(1, 1, 1);
			instanceProps.BackgroundTransparency = 0;
		}
	}
	if (exiting) {
		if (kind.group) instanceProps.GroupTransparency = 1;
		else {
			instanceProps.BackgroundTransparency = 1;
			if (hasText) instanceProps.TextTransparency = 1;
		}
	}
	if (className === "TextButton" || className === "TextLabel") {
		const [shown, rich] = decorateText(ownText, prop(c, "text-decoration-line"));
		assign(instanceProps, { Text: shown, RichText: rich });
	}
	if (className === "TextButton") {
		assign(instanceProps, { AutoButtonColor: false, Active: !disabled, Selectable: !disabled });
		assign(instanceProps.Event as Record<string, unknown>, {
			Activated: () => {
				if (disabled) return;
				if (tag === "select") setPopupOpen(!popupOpen);
				else if (tag === "summary" && toggleDetails !== undefined) toggleDetails();
				else if (labelFor !== undefined) doc.controls.get(labelFor)?.();
				if (invokes) invoke(host);
				if (closes) closeDialog!();
				if (scripted) runBehavior(handle, groups, doc, closePopover, closeDialog);
				if (isCheckable) activate();
				else if (tag !== "select") props.onClick?.(makeEvent(value));
			},
			InputBegan: (_: GuiObject, input: InputObject) => {
				const t = input.UserInputType;
				if (tracksActive && (t === Enum.UserInputType.MouseButton1 || t === Enum.UserInputType.Touch)) set({ active: true });
				rightClick(input);
			},
			InputEnded: (_: GuiObject, input: InputObject) => {
				const t = input.UserInputType;
				if (ui.active && (t === Enum.UserInputType.MouseButton1 || t === Enum.UserInputType.Touch)) set({ active: false });
			},
			SelectionGained: () => {
				if (tracksFocus) set({ focus: true, focusVisible: true });
			},
			SelectionLost: () => {
				if (tracksFocus || ui.focus) set({ focus: false, focusVisible: false });
			},
		});
	} else if (isTextBox) {
		// Clicking anywhere in the padded Frame shell focuses the inner TextBox.
		assign(instanceProps, { ClipsDescendants: true });
		assign(instanceProps.Event as Record<string, unknown>, {
			InputBegan: (_: GuiObject, input: InputObject) => {
				const t = input.UserInputType;
				if (!disabled && (t === Enum.UserInputType.MouseButton1 || t === Enum.UserInputType.Touch)) {
					textBoxRef.current?.CaptureFocus();
				}
				rightClick(input);
			},
		});
	} else if (className === "ImageLabel") {
		const fit = prop(c, "object-fit");
		const resolvedImage = svgIcon?.kind === "image" ? svgIcon.value : doc.icons.resolveUrl(props.src);
		assign(instanceProps, {
			Image: resolvedImage,
			ImageColor3: svgIcon?.kind === "image" && !svgIcon.keepColor ? (currentColor?.[0] ?? new Color3(1, 1, 1)) : new Color3(1, 1, 1),
			ScaleType:
				fit === "cover"
					? Enum.ScaleType.Crop
					: fit === "contain" || svgIcon?.kind === "image"
						? Enum.ScaleType.Fit
						: Enum.ScaleType.Stretch,
		});
	}

	// Motion: @keyframes owns what it animates; everything else transitions (or snaps) to its new value.
	let run: KeyframeRun | undefined;
	if (animation !== undefined && stops !== undefined && stops.size() > 0) {
		const base = paintOf(c, kind);
		const frames = stops.map((stop) => ({
			offset: stop.offset,
			props: paintOf(doc.engine.compute(el, parent.computed, props.style, false, stop.decls), kind),
		}));
		if (frames[0].offset > 0) frames.unshift({ offset: 0, props: base });
		if (frames[frames.size() - 1].offset < 1) frames.push({ offset: 1, props: base });
		// Only properties that actually change between stops are animated.
		const changing = new Set<string>();
		for (const frame of frames)
			for (const [key, v] of pairs(frame.props)) if (frames[0].props[key] !== v && key !== "AnchorPoint") changing.add(key as string);
		for (const frame of frames) {
			const kept: Record<string, unknown> = {};
			for (const key of changing) kept[key] = frame.props[key];
			frame.props = kept;
		}
		if (changing.size() > 0) run = keyframeRun(animation, frames);
	}
	let owned: Set<string> | undefined;
	if (run !== undefined) {
		owned = new Set();
		for (const [key] of pairs(run.frames[0].props)) owned.add(key as string);
	}
	// @starting-style: the first frame uses the starting values, then transitions to the real ones.
	let initial: Record<string, unknown> | undefined;
	if (startC !== undefined) {
		const from = paintOf(startC, kind);
		for (const [key, v] of pairs(from)) if (instanceProps[key as string] !== v) initial = from;
	}
	const animIdentity = `${className}|${tag}|${wrapped ? "w" : "u"}|${autoX ? "ax" : "fx"}|${autoY ? "ay" : "fy"}`;
	useAnimated(host, instanceProps, transitions, animIdentity, initial, owned);
	useKeyframes(host, run);
	const nativeBoxShadows: ShadowSpec[] | undefined =
		nativeShadowOk && (drops !== undefined || insets !== undefined)
			? [...(drops ?? []), ...(insets ?? [])]
			: undefined;
	useNativeShadows(host, nativeBoxShadows, nativeShadowOk ? textShadows : undefined, kind.group ? 1 : opacity);

	// Box decorations.
	const decorations: React.Element[] = [];
	if (bgGradient !== undefined && !hasText) {
		decorations.push(
			<uigradient
				key="bg-gradient"
				Color={bgGradient.color}
				Transparency={bgGradient.transparency}
				Rotation={bgGradient.rotation}
			/>,
		);
	}
	const contentPadding = padding(pad[0], pad[1], pad[2], pad[3]);
	// TextBox wrappers and pure textOnly elements keep UIPadding directly on host; containers (including <button> with children like .combobox-trigger) use flowFrame so AbsoluteLayer/ShadowLayer are not laid out in UIListLayout.
	const flowFrame = internalLayer && !textOnly && !isTextBox;
	// Inherit an overflow:hidden parent's corner radius when this element has a painted background and no own radius (fixes .collapsible-trigger:hover corners without CanvasGroup).
	const effectiveCorner =
		cornerRadius ?? (parent.clipRadius !== undefined && background !== undefined && background[1] > 0 ? parent.clipRadius : undefined);
	// When an element has BOTH a visible border (e.g. .input:focus { border-color: var(--ring) }) AND a soft focus ring,
	// keep the crisp border UIStroke on host (and thicken slightly on focus instead of replacing it with a faint transparent ring).
	const hasBorderStroke = stroke > 0 && strokeColor !== undefined && strokeColor[1] > 0;
	const animateStroke = transitionsStroke(transitions);
	const strokeNode =
		focusRing !== undefined && !hasBorderStroke ? (
			animateStroke ? (
				<AnimatedPart
					className="UIStroke"
					transitions={transitions}
					values={{
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						BorderStrokePosition: Enum.BorderStrokePosition.Outer,
						Thickness: focusRing.width,
						Color: focusRing.color[0],
						Transparency: math.clamp(1 - focusRing.color[1] * (kind.group ? 1 : opacity), 0, 1),
					}}
				/>
			) : (
				<uistroke
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					BorderStrokePosition={Enum.BorderStrokePosition.Outer}
					Thickness={focusRing.width}
					Color={focusRing.color[0]}
					Transparency={math.clamp(1 - focusRing.color[1] * (kind.group ? 1 : opacity), 0, 1)}
				/>
			)
		) : hasBorderStroke ? (
			animateStroke ? (
				<AnimatedPart
					className="UIStroke"
					transitions={transitions}
					values={{
						ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
						BorderStrokePosition: Enum.BorderStrokePosition.Inner,
						Thickness: focusRing !== undefined ? math.max(stroke, 1.5) : stroke,
						Color: strokeColor![0],
						Transparency: 1 - strokeColor![1] * (kind.group ? 1 : opacity),
					}}
				/>
			) : (
				<uistroke
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
					BorderStrokePosition={Enum.BorderStrokePosition.Inner}
					Thickness={focusRing !== undefined ? math.max(stroke, 1.5) : stroke}
					Color={strokeColor![0]}
					Transparency={1 - strokeColor![1] * (kind.group ? 1 : opacity)}
				/>
			)
		) : undefined;
	const extraMinW = stretchedInAutoWidth && parent.minInnerWidth !== undefined && parent.minInnerWidth > 0 ? parent.minInnerWidth : 0;
	for (const d of [
		flowFrame ? undefined : contentPadding,
		effectiveCorner !== undefined ? <NativeCorner effectiveCorner={effectiveCorner} cornerRadii={cornerRadii} /> : undefined,
		strokeNode,
		(absolute && transitions !== undefined) || readTransform(c, ctx).scale !== 1 ? (
			<AnimatedPart className="UIScale" transitions={transitions} values={{ Scale: readTransform(c, ctx).scale }} />
		) : undefined,
		sizeConstraint(c, ctx, extraMinW),
		hasMargin || externalLayer || modal || absolute ? undefined : flexItem(c, parent, slot.index),
	])
		if (d !== undefined) decorations.push(d);

	// Inner TextBox inside the padded Frame shell: eliminates Roblox's TextBox+UIPadding caret offset bug
	// and allows crisp border + outer focus ring simultaneously.
	if (isTextBox) {
		const [textColor, textAlpha] = colorOf(c, "color") ?? [new Color3(), 1];
		const phColor = doc.engine.mayHavePlaceholder(el)
			? colorOf(doc.engine.compute({ ...el, pseudo: "placeholder" }, c), "color")?.[0]
			: undefined;
		const numeric = inputType === "number";
		decorations.push(
			<textbox
				key="textbox"
				ref={textBoxRef}
				Size={new UDim2(autoX ? 0 : 1, 0, autoY ? 0 : 1, 0)}
				AutomaticSize={automatic(autoX, autoY)}
				BackgroundTransparency={1}
				BorderSizePixel={0}
				ClipsDescendants={true}
				Text={value ?? ""}
				PlaceholderText={props.placeholder ?? ""}
				PlaceholderColor3={phColor ?? textColor.Lerp(background?.[0] ?? new Color3(1, 1, 1), 0.45)}
				TextColor3={textColor}
				TextTransparency={1 - textAlpha * opacity}
				TextSize={c.fontSize}
				FontFace={fontOf(c, doc)}
				TextXAlignment={textAlignment(c, display)}
				TextYAlignment={tag === "textarea" ? Enum.TextYAlignment.Top : Enum.TextYAlignment.Center}
				TextWrapped={tag === "textarea"}
				MultiLine={tag === "textarea"}
				ClearTextOnFocus={false}
				TextEditable={!disabled && props.readonly !== true && props.readOnly !== true}
				Event={{
					Focused: () => {
						if (tracksFocus) set({ focus: true, focusVisible: true });
						props.onFocus?.(makeEvent(value ?? ""));
					},
					FocusLost: (rbx: TextBox) => {
						if (tracksFocus || ui.focus) set({ focus: false, focusVisible: false });
						if (numeric && rbx.Text !== "") {
							const spec = readRange(props.min ?? -math.huge, props.max ?? math.huge, props.step);
							const n = tonumber(rbx.Text);
							if (n !== undefined) rbx.Text = tostring(math.clamp(n, spec.min, spec.max));
						}
						props.onBlur?.(makeEvent(rbx.Text));
					},
				}}
				Change={{
					Text: (rbx: TextBox) => {
						if (numeric) {
							if (rbx.Text.match("^%-?%d*%.?%d*$")[0] === undefined) {
								rbx.Text = lastValidNumber.current;
								return;
							}
							lastValidNumber.current = rbx.Text;
						}
						if (props.value === undefined) setOwnValue(rbx.Text);
						props.onChange?.(makeEvent(rbx.Text));
					},
				}}
			/>,
		);
	}

	// Native parts drawn inside the box.
	if (native && isRange) {
		const spec = readRange(props.min, props.max, props.step);
		const current = snap(tonumber(value) ?? (spec.min + spec.max) / 2, spec);
		// appearance: none with a ::-webkit-slider-thumb rule: the element paints the track, the rule the thumb.
		let look: RangeLook | undefined;
		if (appearanceNone) {
			const thumb = doc.engine.compute({ ...el, pseudo: "-webkit-slider-thumb" }, c);
			const tw = length(thumb, "width");
			if (tw !== undefined) {
				const th = length(thumb, "height") ?? tw;
				const borderWidth = px(thumb, "border-top-width");
				const borderColor = colorOf(thumb, "border-top-color");
				look = {
					thumbSize: new Vector2(tw.px, th.px),
					thumbColor: colorOf(thumb, "background-color")?.[0] ?? accent,
					thumbBorder: borderWidth > 0 && borderColor !== undefined ? [borderColor[0], borderWidth] : undefined,
					thumbRadius: (() => {
						const r = length(thumb, "border-radius");
						return r !== undefined ? new UDim(math.min(r.pct, 0.5), r.px) : new UDim(0.5, 0);
					})(),
				};
			}
		}
		decorations.push(
			<RangeParts
				host={host}
				value={current}
				spec={spec}
				accent={accent}
				disabled={disabled}
				look={look}
				unit={attr("data-unit")}
				onValue={(upcoming) => {
					if (upcoming === current) return;
					if (props.value === undefined) setOwnValue(tostring(upcoming));
					props.onChange?.(makeEvent(tostring(upcoming)));
				}}
			/>,
		);
	} else if (native && (tag === "progress" || tag === "meter")) {
		const max = tonumber(props.max) ?? 1;
		const min = tag === "meter" ? (tonumber(props.min) ?? 0) : 0;
		const v = tonumber(props.value);
		// shortcut: an indeterminate <progress> (no value) shows empty instead of animating.
		const fraction = v !== undefined && max > min ? (v - min) / (max - min) : 0;
		// The bar is the ::-webkit-progress-value pseudo-element when a sheet styles it, else accent-color.
		const bar = doc.engine.compute({ ...el, pseudo: "-webkit-progress-value" }, c);
		const barColor = colorOf(bar, "background-color");
		const barRadius = length(bar, "border-radius");
		decorations.push(
			<AnimatedPart
				key="fill"
				className="Frame"
				transitions={readTransitions(bar)}
				values={{
					Size: new UDim2(math.clamp(fraction, 0, 1), 0, 1, 0),
					BackgroundColor3: barColor?.[0] ?? accent,
					BackgroundTransparency: barColor !== undefined ? 1 - barColor[1] : 0,
					BorderSizePixel: 0,
				}}
			>
				{barRadius !== undefined || cornerRadius !== undefined ? (
					<uicorner CornerRadius={barRadius !== undefined ? new UDim(math.min(barRadius.pct, 0.5), barRadius.px) : cornerRadius} />
				) : undefined}
			</AnimatedPart>,
		);
	}

	let content: React.Element[] = [];
	if (!textOnly) {
		content = renderChildren(shownChildren, (text, order) => <TextRun key={`text-${order}`} text={text} order={order} />);
		if (marker !== undefined) content.unshift(<TextRun key="marker" text={marker} order={-1} />);
		if (flowPseudo.before !== undefined)
			content.unshift(
				<SlotContext.Provider key="::before" value={{ index: 0, count: slot.count, order: -2 }}>
					{flowPseudo.before}
				</SlotContext.Provider>,
			);
		if (flowPseudo.after !== undefined)
			content.push(
				<SlotContext.Provider key="::after" value={{ index: 0, count: slot.count, order: 1e6 }}>
					{flowPseudo.after}
				</SlotContext.Provider>,
			);
	}
	for (const node of pseudoNodes) content.push(node);
	const toggle = () => changeOpen(!open);
	const flowCount = content.size() - pseudoNodes.size();
	const listLayoutNode =
		!textOnly && flowCount > 0 ? <uilistlayout SortOrder={Enum.SortOrder.LayoutOrder} {...listLayout(layout, c, ctx, grid, fillCrossMenu)} /> : undefined;
	// Leaf elements with no children skip all Context.Providers (~50-60% fewer React Fibers across the tree).
	let tree: React.Element | undefined;
	if (content.size() > 0) {
		let inner: React.ReactNode = content;
		if (sinkGroups !== groups) inner = <GroupsContext.Provider value={sinkGroups}>{inner}</GroupsContext.Provider>;
		if (native && isPopover) inner = <PopoverContext.Provider value={closeSelfRef.current}>{inner}</PopoverContext.Provider>;
		if (native && tag === "dialog") inner = <DialogContext.Provider value={closeSelfRef.current}>{inner}</DialogContext.Provider>;
		if (native && tag === "details") inner = <DetailsContext.Provider value={toggleSelfRef.current}>{inner}</DetailsContext.Provider>;
		else if (toggleDetails !== undefined) inner = <DetailsContext.Provider value={undefined}>{inner}</DetailsContext.Provider>;
		tree = <ParentContext.Provider value={info}>{inner}</ParentContext.Provider>;
		if (positioned || hasAbsPseudo) {
			const prevAbs = absCtxRef.current;
			const absCtx = prevAbs !== undefined && prevAbs.layer === layer ? prevAbs : (absCtxRef.current = { layer });
			tree = <AbsoluteContext.Provider value={absCtx}>{tree}</AbsoluteContext.Provider>;
		}
	}

	if (flowFrame) {
		// Inside a ScrollingFrame (e.g. .scroll-area with position: relative), the flow frame must auto-size Y
		// so AutomaticCanvasSize measures the full scrollable content instead of clamping to viewport height.
		const flowAutoY = autoY || className === "ScrollingFrame";
		decorations.push(
			<frame
				key="flow"
				BackgroundTransparency={1}
				Size={new UDim2(autoX ? 0 : 1, 0, flowAutoY ? 0 : 1, 0)}
				AutomaticSize={automatic(autoX, flowAutoY)}
			>
				{contentPadding}
				{listLayoutNode}
				{tree}
			</frame>,
		);
	} else {
		if (listLayoutNode !== undefined) decorations.push(listLayoutNode);
		if (tree !== undefined) decorations.push(tree);
	}
	const layerNode = layered ? (
		<AbsoluteLayer
			key="visual-layer"
			host={host}
			autoX={autoX}
			autoY={autoY}
			scale={doc.scale}
			inset={flowFrame ? [0, 0, 0, 0] : pad}
			uniform={uniform}
			sideWidths={sideWidths}
			sideColors={sideColors}
			opacity={kind.group ? 1 : opacity}
			setLayer={setLayer}
			drops={hasDrops ? drops : undefined}
			insets={hasInsets ? insets : undefined}
			shadowAsset={shadowAsset}
			cornerRadius={cornerRadius}
			cornerRadii={hasMixedCorners ? cornerRadii : undefined}
			fillColor={background}
			zIndex={externalLayer && !sideLines && (el.classes.has("step") || el.classes.has("timeline-item")) ? 0 : 2}
		/>
	) : undefined;
	if (internalLayer && layerNode !== undefined) decorations.push(layerNode);

	if (native && tag === "select") {
		const [textColor, textAlpha] = colorOf(c, "color") ?? [new Color3(), 1];
		const chevron = doc.icons.resolve("chevron-down");
		const iconAlpha = 1 - textAlpha * opacity;
		decorations.push(
			<frame
				key="select-content"
				Size={new UDim2(autoX ? 0 : 1, 0, autoY ? 0 : 1, 0)}
				AutomaticSize={automatic(autoX, autoY)}
				BackgroundTransparency={1}
				BorderSizePixel={0}
			>
				<uilistlayout
					key="select-layout"
					FillDirection={Enum.FillDirection.Horizontal}
					VerticalAlignment={Enum.VerticalAlignment.Center}
					HorizontalFlex={Enum.UIFlexAlignment.SpaceBetween}
					Padding={new UDim(0, 8)}
					SortOrder={Enum.SortOrder.LayoutOrder}
				/>
				<textlabel
					key="select-label"
					LayoutOrder={1}
					Size={new UDim2(autoX ? 0 : 1, autoX ? 0 : -22, autoY ? 0 : 1, 0)}
					AutomaticSize={automatic(autoX, autoY)}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Text={selectedOption?.label ?? ""}
					TextXAlignment={Enum.TextXAlignment.Left}
					TextYAlignment={Enum.TextYAlignment.Center}
					TextTruncate={Enum.TextTruncate.AtEnd}
					{...textProps(c, doc, opacity)}
				/>
				{chevron?.kind === "image" ? (
					<imagelabel
						key="select-icon"
						LayoutOrder={2}
						Size={UDim2.fromOffset(14, 14)}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						Image={chevron.value}
						ImageColor3={textColor}
						ImageTransparency={iconAlpha}
						ScaleType={Enum.ScaleType.Fit}
					/>
				) : (
					<textlabel
						key="select-icon"
						LayoutOrder={2}
						Size={UDim2.fromOffset(14, 14)}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						Text={chevron?.value ?? "▼"}
						FontFace={fontOf(c, doc)}
						TextSize={math.max(c.fontSize - 2, 10)}
						TextColor3={textColor}
						TextTransparency={iconAlpha}
						TextXAlignment={Enum.TextXAlignment.Right}
						TextYAlignment={Enum.TextYAlignment.Center}
					/>
				)}
			</frame>,
		);
	}

	if (native && tag === "select" && popupOpen && overlay !== undefined && host !== undefined) {
		const [textColor] = colorOf(c, "color") ?? [new Color3()];
		decorations.push(
			<SelectPopup
				overlay={overlay}
				anchor={host}
				scale={doc.scale}
				options={options}
				value={selectedOption?.value ?? ""}
				style={{
					font: fontOf(c, doc),
					textSize: c.fontSize,
					text: textColor,
					background: background !== undefined && background[1] > 0 ? background[0] : new Color3(1, 1, 1),
					border: strokeColor?.[0] ?? Color3.fromRGB(118, 118, 118),
					accent,
					radius: cornerRadii.maxPx > 0 ? cornerRadii.maxPx : 8,
					checkIcon: doc.icons.resolve("check"),
				}}
				onPick={(picked) => {
					setPopupOpen(false);
					if (props.value === undefined) setOwnValue(picked);
					props.onChange?.(makeEvent(picked));
				}}
				onClose={() => setPopupOpen(false)}
			/>,
		);
	}

	const create = React.createElement as unknown as (...args: unknown[]) => React.Element;
	const element = create(className, instanceProps, ...decorations);
	if (modal) {
		const backdrop = doc.engine.compute({ ...el, pseudo: "backdrop" }, c);
		const [shade, alpha] = colorOf(backdrop, "background-color") ?? [new Color3(), 0.1];
		// shadcn-html's dialog.js and sheet.js close on a backdrop click; natively, closedby="any" does.
		const alertDialog = el.classes.has("alert-dialog");
		const backdropCloses = attr("closedby") === "any" || (!alertDialog && (el.classes.has("dialog") || el.classes.has("sheet")));
		return (
			<ModalLayer overlay={overlay!} shade={shade} transparency={1 - alpha} onBackdrop={backdropCloses ? () => changeOpen(false) : undefined}>
				{element}
			</ModalLayer>
		);
	}
	if (absolute) return createPortal(element, target!);
	if (!hasMargin && !externalLayer && !externalGrad) return element;

	// Wrapper for CSS margins, auto-sized AbsoluteLayer, and/or text-box BgGradientLayer (mounted as sibling so AutomaticSize never feeds back & UIGradient never tints TextColor3).
	// shortcut: vertical margins do not collapse as they do in browsers.
	const wrapW = autoX ? new UDim(0, 0) : width.Scale === 0 && width.Offset > 0 ? new UDim(0, width.Offset + margins[1] + margins[3]) : width;
	const wrapH = autoY ? new UDim(0, 0) : height.Scale === 0 && height.Offset > 0 ? new UDim(0, height.Offset + margins[0] + margins[2]) : height;
	return (
		<frame
			BackgroundTransparency={1}
			Size={new UDim2(wrapW, wrapH)}
			AutomaticSize={automatic(autoX, autoY)}
			LayoutOrder={effectiveOrder}
		>
			{hasMargin ? padding(margins[0], margins[1], margins[2], margins[3]) : undefined}
			{flexItem(c, parent, slot.index)}
			{externalGrad && bgGradient !== undefined && !exiting ? (
				<BgGradientLayer
					host={host}
					autoAny={autoAny}
					scale={doc.scale}
					gradient={bgGradient}
					cornerRadius={effectiveCorner}
					cornerRadii={cornerRadii}
				/>
			) : undefined}
			{element}
			{externalLayer ? layerNode : undefined}
		</frame>
	);
}
