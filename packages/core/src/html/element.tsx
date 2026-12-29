// Renders HTML elements as Roblox UI objects, styled by the CSS engine.
// Delegates pure layout/sizing/paint to ../layout/layout.ts, lifecycle hooks to ./elements/hooks.ts, and control parts to ./elements/parts.tsx.
import React, { Children, createContext, memo, useContext, useEffect, useMemo, useRef, useState } from "@rbxts/react";
import type { Computed } from "../css/cascade";
import type { El } from "../css/selector";
import { parseNumber, trim, type LenContext } from "../css/values";
import { parseCornerRadii } from "../layout/corners";
import {
	allowsTextWrap,
	assignProps,
	automatic,
	colorOf,
	computeBorderStyle,
	computeBoxSize,
	contentText,
	halfLeading,
	isReversed,
	labelProps,
	length,
	listLayout,
	modalPlacement,
	isHidden,
	opacityOf,
	paintOf,
	placement,
	prop,
	px,
	resolveChildLayout,
	resolveHostClassName,
	shrinksText,
	textPaint,
	towardCenter,
	tracksWidth,
	transformText,
	type Layout,
	type PaintKind,
	type ParentInfo,
} from "../layout/layout";
import { readTransform, STILL } from "../layout/transform";
import {
	accordionChange,
	activate as runBehavior,
	contextMenu,
	highlights,
	isInteractive,
	tooltipHover,
	type Groups,
	type Handle,
} from "./behaviors";
import { parseBackdropBlur } from "./blur";
import {
	AnimatedPart,
	decorateText,
	DetailsContext,
	makeEvent,
	markerText,
	OverlayContext,
	type HulaEvent,
	type OptionData,
} from "./controls";
import { DocumentRegistry } from "./document";
import { DrawnIcon } from "./drawnIcons";
import { iconImageProps } from "./icons";
import {
	buildKeyframePlan,
	computeStartingInitial,
	pointerEvent,
	useBehaviorRegistrations,
	useExitTransition,
	useHostSubscriptions,
	usePopoverAndExitLifecycle,
} from "./elements/hooks";
import {
	ShiftPart,
	buildProgressDecoration,
	buildRangeDecoration,
	buildSelectContent,
	buildSelectPopup,
	buildStrokes,
	buildTextBoxInner,
	flexItem,
	padding,
	shiftPadding,
	sizeConstraint,
	wrapElementOutput,
} from "./elements/parts";
import { firstLook, readAnimation, readTransitions, useAnimated, useKeyframes, type Recentred } from "./motion";
import { anchorPlacement, closesDialog, invocation, pointPlacement } from "./popover";
import {
	AbsoluteLayer,
	GradientFill,
	UnderLayer,
	NativeCorner,
	parseBoxShadow,
	parseLinearGradient,
	parseOutline,
	parseTextShadow,
	supportsNativeIndividualCorners,
	supportsNativeUIShadow,
	useNativeShadows,
	useSticky,
	type OutlineSpec,
	type ShadowSpec,
} from "./visuals";

export type { Layout, ParentInfo };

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
interface Containing {
	layer?: Frame;
	/** Behind the content. Missing while it mounts, or when nothing `belongs` there. */
	under?: Frame;
	belongs: boolean;
	/** The highest z-index of the positioned boxes in the flow. Absolute siblings below it go behind the content. */
	raise: number;
	owner: ParentInfo;
	/** Tells the owner that a box belongs behind its content. A box inside a component is not found any other way. */
	sink: (found: boolean) => void;
}
/**
 * Where position: absolute boxes go: the layer of the nearest positioned ancestor.
 * Undefined means there is none (they use the page overlay); { layer: undefined } means it is still mounting.
 */
const AbsoluteContext = createContext<Containing | undefined>(undefined);
/** Closes the <dialog> an element sits in (shadcn-html's data-dialog-close buttons). */
const DialogContext = createContext<(() => void) | undefined>(undefined);
/** Closes the popover an element sits in (a menu item that was picked). */
const PopoverContext = createContext<(() => void) | undefined>(undefined);
/** The groups an element sits in (tab list, toggle group, accordion...), by kind. */
const GroupsContext = createContext<Groups>(new Map());

/** Render counters for HulaProvider's debug output. */
export interface RenderStats {
	renders: number;
	seconds: number;
}
export const StatsContext = createContext<RenderStats | undefined>(undefined);

type Overrides = ReadonlyMap<string, [string | undefined, unknown]>;
type Props = HtmlProps & { __tag: string; __pseudo?: string };
type Child = defined;

interface UiState {
	hover: boolean;
	focus: boolean;
	focusVisible: boolean;
	active: boolean;
}
const IDLE: UiState = { hover: false, focus: false, focusVisible: false, active: false };

const NOT_ATTRIBUTES = new Set([
	"children", "__tag", "style", "class", "className", "key", "ref", "defaultValue", "defaultChecked", "modal",
	"onClick", "onChange", "onFocus", "onBlur", "onToggle", "onMouseEnter", "onMouseLeave", "onMouseMove", "__pseudo",
]);
const ATTRIBUTE_NAMES: Record<string, string> = { htmlFor: "for", readOnly: "readonly", tabIndex: "tabindex" };
const OPAQUE_PROPS = { __tag: "#component" } as Props;

/** Props with the attributes a behavior set. An override counts only while the prop still has the value it replaced. */
function withOverrides(given: Props, overrides: Overrides): Props {
	if (overrides.size() === 0) return given;
	const raw = given as unknown as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	for (const [k, v] of pairs(raw)) out[k as string] = v;
	for (const [name, [value, base]] of overrides) if (raw[name] === base) out[name] = value;
	return out as unknown as Props;
}

/** aria-selected={true} means "true", unlike a plain attribute such as disabled. */
const isAria = (name: string) => name.sub(1, 5) === "aria-";

/** data-on={true} is "true" as in React. A plain attribute such as disabled is only present. */
const truth = (name: string) => (isAria(name) || name.sub(1, 5) === "data-" ? "true" : "");

function readAttr(props: Props, name: string): string | undefined {
	const v = (props as unknown as Record<string, unknown>)[name];
	if (v === undefined || (v === false && !isAria(name))) return undefined;
	return v === true ? truth(name) : tostring(v);
}

function classSet(props: Props): Set<string> {
	const out = new Set<string>();
	for (const [cls] of `${props.class ?? ""} ${props.className ?? ""}`.gmatch("%S+")) out.add(cls as string);
	return out;
}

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
		if (value === true) attrs.set(name, truth(name));
		else if (value === false && isAria(name)) attrs.set(name, "false");
		else if (typeIs(value, "string")) attrs.set(name, value);
		else if (typeIs(value, "number")) attrs.set(name, tostring(value));
	}
	return attrs;
}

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

function htmlKids(children: unknown): defined[] {
	const out: defined[] = [];
	for (const child of flattenChildren(children)) if (!isText(child)) out.push(child);
	return out;
}

// shortcut: a child that is a component (not an HTML tag) is opaque, a box selectors cannot see into.
function elsOf(list: defined[], parent: El | undefined): El[] {
	const getSiblings = () => list;
	return list.map((child, i) => {
		const props = isHtmlChild(child) ? child.props : OPAQUE_PROPS;
		return makeEl(props.__tag, props, parent, { index: i + 1, count: list.size(), order: i, getSiblings }, IDLE);
	});
}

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
	const fill = !parent.autoWidth && (parent.layout === "block" || (parent.layout === "column" && parent.stretch));
	// A horizontal run shares the row with siblings. Let it shrink without claiming the entire width.
	const canShrink = !parent.autoWidth && !parent.grid && (parent.layout === "inline" || parent.layout === "row") && !allowsTextWrap(c);
	const label = labelProps(c, doc, fill || canShrink);
	const [shown, rich] = decorateText(transformText(c, text), prop(c, "text-decoration-line"));
	return (
		<textlabel
			{...label}
			{...textPaint(c, 1)}
			Text={shown}
			RichText={rich}
			BackgroundTransparency={1}
			Size={new UDim2(fill ? 1 : 0, 0, 0, 0)}
			AutomaticSize={fill ? Enum.AutomaticSize.Y : Enum.AutomaticSize.XY}
			LayoutOrder={parent.reverse === true ? -order : order}
		>
			{canShrink && label.TextTruncate === Enum.TextTruncate.AtEnd ? <uiflexitem FlexMode={Enum.UIFlexMode.Shrink} /> : undefined}
		</textlabel>
	);
}

/** Lays out the root of a Hula document: children flow as blocks. */
export function renderRootChildren(children: HtmlNode) {
	return renderChildren(children, (text, order) => <TextRun key={`text-${order}`} text={text} order={order} />);
}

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

function renderElement(given: Props) {
	// 1. Overrides, refs, contexts, and core element state (fixed hook order across renders).
	const [overrides, setOverrides] = useState<Overrides>(new Map());
	const props = withOverrides(given, overrides);
	const propsRef = useRef(props);
	propsRef.current = props;
	const givenRef = useRef(given);
	givenRef.current = given;
	const classesNow = classSet(props);
	const classesRef = useRef(classesNow);
	classesRef.current = classesNow;
	const parentInfoRef = useRef<ParentInfo>();
	const absCtxRef = useRef<Containing>();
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
	const closeDialog = useContext(DialogContext);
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
	const [under, setUnder] = useState<Frame>();
	const lastValidNumber = useRef("");
	const wasGroup = useRef(false);
	// Decided once and kept, because adding a wrapper later would rebuild the element.
	const [sunk, setSunk] = useState(false);
	const shifts = useRef(false);
	const wasButton = useRef(false);
	// Whether a box of unknown size turned out too large to fade as a group.
	const measuredLarge = useRef<boolean>();
	/** What was measured before, applied while the element is away. Its class never changes on screen. */
	const large = useRef<boolean>();
	const scales = useRef(false);
	const shownDisplay = useRef("inline");
	const cursorIdRef = useRef<number>();
	const randomNameRef = useRef<string>();
	const set = (patch: Partial<UiState>) => setUi((s) => ({ ...s, ...patch }));

	useEffect(() => {
		return () => {
			if (cursorIdRef.current !== undefined) doc.cursor.leave(cursorIdRef.current);
		};
	}, [doc]);
	useEffect(() => {
		if (host === undefined || !doc.randomizeNames) return;
		if (randomNameRef.current === undefined) randomNameRef.current = doc.nextRandomName();
		host.Name = randomNameRef.current;
	}, [host, doc]);

	// 2. Interactive behavior state, registrations, and popover/dialog lifecycle.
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

	const changeOpen = (upcoming: boolean, asModal = false) => {
		if (upcoming === openRef.current) {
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

	const activateRef = useRef(activate);
	activateRef.current = activate;
	const changeOpenRef = useRef(changeOpen);
	changeOpenRef.current = changeOpen;
	const closeSelfRef = useRef<() => void>();
	if (closeSelfRef.current === undefined) closeSelfRef.current = () => changeOpenRef.current(false);
	const toggleSelfRef = useRef<() => void>();
	if (toggleSelfRef.current === undefined) toggleSelfRef.current = () => changeOpenRef.current(!openRef.current);

	if (tag === "details") handle.setOpen = (upcoming) => changeOpen(upcoming);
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

	const autoPopover = isPopover && popoverMode === "auto";
	const sinkGroups = useBehaviorRegistrations({
		doc,
		id: props.id,
		name: props.name,
		tag,
		inputType,
		pseudo,
		opens,
		autoPopover,
		handle,
		groups,
		activateRef,
		changeOpenRef,
		openRef,
		hostRef,
		propValue,
		propsChecked: props.checked,
		onChange: props.onChange,
		setChecked,
		setOwnChecked,
	});

	const modalNow = tag === "dialog" && (props.modal === true || ownModal);
	usePopoverAndExitLifecycle({
		doc,
		id: props.id,
		classAttr: props.class,
		closedby: attr("closedby"),
		open,
		opens,
		isPopover,
		popoverMode,
		modalNow,
		hostRef,
		changeOpen,
		bumpMoved: () => setMoved((n) => n + 1),
	});

	const invoke = (from: GuiObject | undefined) => {
		const ask = invocation(attr);
		if (ask === undefined) return;
		const target = doc.openers.get(ask.target);
		if (target === undefined) return;
		if (from !== undefined) doc.invokers.set(ask.target, from);
		doc.points.delete(ask.target);
		const upcoming = ask.action === "toggle" ? !target.isOpen() : ask.action !== "hide";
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
	const closes = pseudo === undefined && closeDialog !== undefined && closesDialog(attr);

	// 3. CSS cascade, visibility/exit transition, and host subscriptions.
	const live = new Map<string, boolean>();
	if (isCheckable) live.set("checked", checked);
	if (opens) live.set("open", open);
	const el: El =
		pseudo !== undefined
			? { ...parent.el, pseudo }
			: makeEl(tag, props, parent.el, slot, disabled ? { ...ui, hover: false, active: false } : ui, live, classesNow);
	const c = doc.engine.compute(el, parent.computed, pseudo !== undefined ? undefined : props.style);
	const renderCount = useRef(0);
	const decorative = attr("aria-hidden") === "true";
	if (doc.previewSources !== undefined) renderCount.current++;
	useEffect(() => {
		if (doc.previewSources === undefined || host === undefined) return;
		doc.previewElements.set(host, { tag, id: props.id, classes: rawClass, computed: c, renders: renderCount, hidden: decorative });
		return () => { doc.previewElements.delete(host); };
	}, [host, doc, tag, props.id, rawClass, c, decorative]);
	const styledDisplay = prop(c, "display") ?? "inline";
	const tracksHover = pseudo === undefined && doc.engine.tracksState(el, "hover");
	const tracksActive = pseudo === undefined && doc.engine.tracksState(el, "active");
	const tracksFocus = pseudo === undefined && doc.engine.tracksState(el, "focus");
	const pseudoText = pseudo !== undefined ? contentText(c, el) : undefined;
	const position = prop(c, "position") ?? "static";
	const absolute = position === "absolute" || position === "fixed";
	const depth = parseNumber(prop(c, "z-index") ?? "") ?? 0;
	const behind = containing?.belongs === true && (depth < 0 || (containing.owner === parent && depth < containing.raise));
	const sinksIn = absolute && position !== "fixed" && depth < 0 && containing?.belongs === false ? containing.sink : undefined;
	useEffect(() => sinksIn?.(true), [sinksIn]);
	const target = position === "fixed" || containing === undefined ? overlay : behind ? containing.under : containing.layer;
	const ctx: LenContext = { em: c.fontSize, rem: 16, vw: doc.viewport.X, vh: doc.viewport.Y };
	const transitions = readTransitions(c);

	const wantsHide = styledDisplay === "none" || (pseudo !== undefined && pseudoText === undefined) || (absolute && target === undefined);
	const allowDiscrete =
		prop(c, "transition-behavior") === "allow-discrete" || transitions?.has("display") === true || (opens && transitions !== undefined && transitions.has("opacity"));
	let exitDuration = 0;
	if (allowDiscrete && transitions !== undefined) {
		for (const [, tw] of transitions) exitDuration = math.max(exitDuration, tw.Time);
		exitDuration = math.min(exitDuration, 0.35);
	}
	const { exiting, shown } = useExitTransition(wantsHide, exitDuration, absolute && target === undefined);
	// An element on its way out keeps the layout it had.
	if (!wantsHide) shownDisplay.current = styledDisplay;
	const display = exiting ? shownDisplay.current : styledDisplay;
	const fadesOut = exiting && (transitions?.has("opacity") === true || transitions?.has("all") === true);
	useSticky(host, !wantsHide && position === "sticky", px(c, "top", ctx), doc.scale);

	const svgIconName = pseudo === undefined && tag === "svg" ? (readAttr(props, "data-icon") ?? readAttr(props, "aria-label")) : undefined;
	const inlineSvgMarkup = pseudo === undefined && tag === "svg" ? readAttr(props, "data-svg") : undefined;
	const imgSrc = pseudo === undefined && tag === "img" ? props.src : undefined;
	const rawCursor = prop(c, "cursor");
	const backdropBlurPx =
		!wantsHide && pseudo === undefined ? parseBackdropBlur(prop(c, "backdrop-filter") ?? prop(c, "-webkit-backdrop-filter"), ctx) : 0;
	const blurCornerPx = backdropBlurPx > 0 ? parseCornerRadii(c, ctx).maxPx : 0;

	useHostSubscriptions({
		doc,
		host,
		pseudo,
		svgIconName,
		inlineSvgMarkup,
		imgSrc,
		isNativeSelect: pseudo === undefined && tag === "select",
		presenceId: props.id,
		presenceComp: props["data-component"] as string | undefined,
		presenceHulaId: props["data-hula-id"] as string | undefined,
		rawCursor,
		cursorIdRef,
		backdropBlurPx,
		blurCornerPx,
	});

	if (wantsHide && !exiting) {
		// The same hooks in the same order as an element that shows.
		useEffect(() => undefined, [undefined, undefined]);
		large.current = measuredLarge.current;
		useKeyframes(undefined, undefined);
		useAnimated(undefined, {}, undefined, "none");
		useNativeShadows(undefined, undefined, undefined, 1);
		return undefined;
	}

	// 4. Children, pseudo-elements, host class, layout, sizing, and paint resolution.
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

	const marker =
		native && (display === "list-item" || tag === "summary")
			? markerText(prop(c, "list-style-type") ?? (tag === "summary" ? (open ? "disclosure-open" : "disclosure-closed") : undefined), slot.index)
			: undefined;
	const appearanceNone = prop(c, "appearance") === "none";
	if (native && tag === "select") {
		ownText = "";
		textOnly = true;
	} else if (native && isCheckable) {
		const glyph = isSwitch || inputType === "checkbox" || (appearanceNone && inputType === "radio") ? "" : "●";
		ownText = checked ? glyph : "";
		textOnly = true;
	}

	const pseudoNodes: React.Element[] = [];
	let sinks = sunk;
	const flowPseudo: Partial<Record<"before" | "after", React.Element>> = {};
	if (native && doc.engine.mayHavePseudo(el) && !(isCheckable && inputType === "checkbox" && !isSwitch)) {
		for (const which of ["before", "after"] as const) {
			const pc = doc.engine.compute({ ...el, pseudo: which }, c);
			const text = contentText(pc, el);
			if (text === undefined || prop(pc, "display") === "none") continue;
			const node = <HtmlElement key={`::${which}`} __tag={tag} __pseudo={which} />;
			const ppos = prop(pc, "position");
			if ((parseNumber(prop(pc, "z-index") ?? "") ?? 0) < 0) sinks = true;
			if (ppos === "absolute" || ppos === "fixed") pseudoNodes.push(node);
			else if (textOnly) ownText = which === "before" ? text + ownText : ownText + text;
			else flowPseudo[which] = node;
		}
	}
	if (marker !== undefined && textOnly) ownText = `${marker} ${ownText}`;

	const inlineSvgAsset = native && tag === "svg" && inlineSvgMarkup !== undefined ? doc.icons.resolveInlineSvg(inlineSvgMarkup, 128) : undefined;
	const svgIcon =
		inlineSvgAsset !== undefined
			? { kind: "image" as const, value: inlineSvgAsset, keepColor: true }
			: native && tag === "svg"
				? (() => {
						const r = doc.icons.resolve(attr("data-icon") ?? attr("aria-label"));
						return r !== undefined ? { ...r, keepColor: r.keepColor === true } : undefined;
					})()
				: undefined;
	const drawing = svgIcon?.kind === "glyph" ? doc.icons.drawing(attr("data-icon") ?? attr("aria-label")) : undefined;
	if (svgIcon?.kind === "glyph" && drawing === undefined) {
		ownText = svgIcon.value;
		textOnly = true;
	}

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
			scripted ||
			wasButton.current);
	if (isButton) wasButton.current = true;

	const hidden = isHidden(c);
	const inert = disabled || hidden;
	const opacity = fadesOut || hidden ? 0 : opacityOf(c);
	const startC = !shown && doc.engine.hasStartingStyles ? doc.engine.compute(el, parent.computed, props.style, true) : undefined;
	const animation = readAnimation(c);
	const stops = animation !== undefined ? doc.engine.keyframes(animation.name) : undefined;
	const changed = new Set<string>();
	if (stops !== undefined) for (const stop of stops) for (const d of stop.decls) changed.add(d.prop);

	const { cornerRadii, cornerRadius, clipsRound, className, hasText, overflow, fades } = resolveHostClassName({
		c,
		el,
		ctx,
		tag,
		native,
		isTextBox,
		isButton,
		textOnly,
		svgImage: svgIcon?.kind === "image",
		// Hidden is inherited, so every part clears itself and no group is needed.
		opacity: fadesOut ? 0 : opacityOf(c),
		transitions,
		startC,
		hasOpacityKeyframe: changed.has("opacity"),
		host,
		within: absolute ? target : undefined,
		wasGroupRef: wasGroup,
		large: large.current,
		parentWidth: parent.pxWidth,
	});
	useEffect(() => {
		if (!fades || host === undefined) return;
		const read = () => {
			const { X: x, Y: y } = host.AbsoluteSize;
			if (x > 0 && y > 0) measuredLarge.current = math.max(x, y) > 900;
		};
		read();
		const connection = host.GetPropertyChangedSignal("AbsoluteSize").Connect(read);
		return () => connection.Disconnect();
	}, [fades, host]);

	const onScreen = open || exiting;
	const anchor = isPopover && onScreen && props.id !== undefined ? doc.invokers.get(props.id) : undefined;
	const point = isPopover && onScreen && props.id !== undefined ? doc.points.get(props.id) : undefined;
	const modal = native && modalNow && onScreen && overlay !== undefined;
	const place = modal
		? modalPlacement(c, readTransform(c, ctx))
		: point !== undefined && overlay !== undefined && absolute
			? pointPlacement(point, overlay, doc.scale)
			: anchor !== undefined && overlay !== undefined && absolute
				? anchorPlacement(c, readTransform(c, ctx), anchor, overlay, host?.AbsoluteSize, doc.scale)
				: undefined;
	const kind: PaintKind = {
		hasText,
		image: className === "ImageLabel",
		group: className === "CanvasGroup",
		absolute: absolute || modal,
		ctx,
		place,
	};

	const { grid, layout, stretchNow, gridGapNow } = resolveChildLayout({
		display,
		c,
		ctx,
		textOnly,
		children,
		el,
		engine: doc.engine,
		isTextChild: isText,
		getHtmlChildProps: (child) => {
			if (!isHtmlChild(child)) return undefined;
			return {
				tag: child.props.__tag,
				style: child.props.style,
				buildEl: () => makeEl(child.props.__tag, child.props, el, { index: 1, count: 1, order: 0 }, IDLE),
			};
		},
	});

	let { width, height, autoX, autoY, stretchedInAutoWidth, aspect } = computeBoxSize({
		c,
		parent,
		ctx,
		tag,
		display,
		className,
		absolute,
		modal,
		anchor,
		docScale: doc.scale,
		index: slot.index,
	});
	// An icon without a size is as large as the text around it.
	const iconBox = svgIcon?.kind === "glyph" || (isCheckable && inputType === "checkbox");
	const iconSize = iconBox ? math.min(width.Offset > 0 ? width.Offset : math.huge, height.Offset > 0 ? height.Offset : math.huge) : 0;
	const iconPx = iconSize < math.huge ? iconSize : c.fontSize;
	if (drawing !== undefined) {
		if (autoX) [width, autoX] = [new UDim(0, iconPx), false];
		if (autoY) [height, autoY] = [new UDim(0, iconPx), false];
	}

	const background = colorOf(c, "background-color");
	const currentColor = colorOf(c, "color");
	const { sideWidths, sideColors, uniform, stroke, strokeColor, sideLines } = computeBorderStyle(c, currentColor);
	const shadows = parseBoxShadow(prop(c, "box-shadow"), ctx, currentColor);
	const outline = parseOutline(c, ctx, currentColor);
	const focusRing: OutlineSpec | undefined =
		outline ?? (shadows?.ring !== undefined ? { width: shadows.ring.spread, color: shadows.ring.color, offset: 0 } : undefined);
	const drops = shadows !== undefined && shadows.drops.size() > 0 ? shadows.drops : undefined;
	const insets = shadows !== undefined && shadows.insets.size() > 0 ? shadows.insets : undefined;
	const textShadows = hasText ? parseTextShadow(prop(c, "text-shadow"), ctx, currentColor) : undefined;
	const bgGradient = parseLinearGradient(prop(c, "background-image"), currentColor, kind.group ? 1 : opacity, ctx);
	const accent = colorOf(c, "accent-color")?.[0] ?? Color3.fromRGB(0, 117, 255);
	const leading = hasText && ownText !== "" && !isCheckable && svgIcon === undefined ? halfLeading(c) : 0;
	const margins =
		modal || absolute ? [0, 0, 0, 0] : [px(c, "margin-top", ctx), px(c, "margin-right", ctx), px(c, "margin-bottom", ctx), px(c, "margin-left", ctx)];
	const hasMargin = margins[0] + margins[1] + margins[2] + margins[3] > 0;
	const pad = [px(c, "padding-top", ctx) + leading, px(c, "padding-right", ctx), px(c, "padding-bottom", ctx) + leading, px(c, "padding-left", ctx)];
	const zIndex = parseNumber(prop(c, "z-index") ?? "");
	const positioned = position !== "static";
	const cursorName = rawCursor ?? (disabled ? "not-allowed" : isButton ? "pointer" : isTextBox ? "text" : "auto");
	const pointerNone = hidden || prop(c, "pointer-events") === "none";
	const overflowX = prop(c, "overflow-x") ?? prop(c, "overflow");
	const clipsAny =
		prop(c, "overflow") === "hidden" ||
		prop(c, "overflow") === "clip" ||
		overflowX === "hidden" ||
		overflowX === "clip" ||
		overflowX === "auto" ||
		prop(c, "overflow-y") === "hidden" ||
		prop(c, "overflow-y") === "clip";

	// Equal fixed columns wrap where the container ends, so it has to end after the last of them.
	const tracks = tracksWidth(c, grid, gridGapNow ?? 0);
	if (tracks !== undefined && autoX) [width, autoX] = [new UDim(0, tracks + pad[1] + pad[3]), false];
	const pxWidthNow = !autoX && width.Scale === 0 && width.Offset > 0 ? width.Offset : undefined;
	const ownMinW = px(c, "min-width", ctx);
	const effectiveMinW = ownMinW > 0 ? ownMinW : (parent.minInnerWidth ?? 0);
	const minInnerWNow = autoX ? math.max(effectiveMinW - pad[1] - pad[3], 0) : 0;
	const fillCrossMenu = autoX && effectiveMinW > 0;
	const clipRadiusNow =
		!clipsRound && (overflow === "hidden" || overflow === "clip") && cornerRadius !== undefined ? cornerRadius : undefined;
	const reverse = isReversed(c);
	const prevInfo = parentInfoRef.current;
	const info: ParentInfo =
		prevInfo !== undefined &&
		prevInfo.computed === c &&
		prevInfo.layout === layout &&
		prevInfo.reverse === reverse &&
		prevInfo.stretch === stretchNow &&
		prevInfo.autoWidth === autoX &&
		prevInfo.autoHeight === autoY &&
		prevInfo.pxWidth === pxWidthNow &&
		prevInfo.minInnerWidth === minInnerWNow &&
		prevInfo.clipRadius === clipRadiusNow &&
		prevInfo.gridGap === gridGapNow &&
		prevInfo.grid?.columns === grid?.columns &&
		prevInfo.grid?.uniform === grid?.uniform &&
		prevInfo.grid?.px?.join() === grid?.px?.join()
			? prevInfo
			: (parentInfoRef.current = {
					el,
					computed: c,
					layout,
					reverse,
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
	const hasAbsPseudo = pseudoNodes.size() > 0;
	const needsPosLayer = (positioned && !textOnly && !isTextBox) || hasAbsPseudo;
	const layered = needsPosLayer || sideLines || hasDrops || hasInsets || hasMixedCorners;
	const externalLayer = layered && autoAny && !modal && !absolute && !(textOnly && !sideLines);
	const internalLayer = layered && !externalLayer;
	const hasFlowFrame = internalLayer && !textOnly && !isTextBox;
	// Absolute boxes with a lower z-index than the content go behind it.
	let raise = 0;
	if (positioned && !textOnly)
		for (const child of children) {
			if (!isHtmlChild(child)) continue;
			const style = doc.engine.compute(makeEl(child.props.__tag, child.props, el, { index: 1, count: 1, order: 0 }, IDLE), c, child.props.style);
			const where = prop(style, "position");
			const level = parseNumber(prop(style, "z-index") ?? "") ?? 0;
			if (where === "relative" || where === "sticky") raise = math.max(raise, level);
			else if (where === "absolute" && level < 0) sinks = true;
		}
	const besideContent = externalLayer && !textOnly && bgGradient === undefined;
	const belongs = (raise > 0 || sinks) && (hasFlowFrame || besideContent);
	if (belongs && !hasFlowFrame) kind.backless = true;
	const stackOrder = zIndex !== undefined ? math.clamp(math.floor(zIndex) + 1, 1, 1000) : 1;
	const externalGrad = bgGradient !== undefined && hasText && !modal && !absolute;
	const transform = readTransform(c, ctx);
	// A list places its children, so an element in it moves through the padding of a wrapper instead.
	const moves =
		transitions?.has("transform") === true || transitions?.has("translate") === true || changed.has("transform") || changed.has("translate");
	const offCentre = transform.x.px !== 0 || transform.y.px !== 0 || transform.x.pct !== 0 || transform.y.pct !== 0;
	// A press or a new class may not rebuild the element, so a rule that could move it counts before it applies.
	if (!modal && !absolute && position !== "sticky" && tag !== "svg" && (moves || offCentre || doc.engine.mayMove(el, position === "relative"))) shifts.current = true;
	const shifted = shifts.current && !modal && !absolute;
	const wrapped = !modal && !absolute && (hasMargin || externalLayer || externalGrad || shifted);
	const shrinks = hasText && autoX && !wrapped && shrinksText(c, parent);
	// A height that follows the width comes from a constraint, so what is around the element sizes to it.
	const hugsY = autoY || aspect !== undefined;

	const cssOrderRaw = prop(c, "order");
	const cssOrder = cssOrderRaw !== undefined ? parseNumber(cssOrderRaw) : undefined;
	const effectiveOrder = (cssOrder !== undefined ? math.floor(cssOrder) : slot.order) * (parent.reverse === true ? -1 : 1);

	const scalesNow = transform.scale !== 1 || changed.has("transform") || changed.has("scale");
	const canScale = transitions?.has("transform") === true || transitions?.has("scale") === true || transitions?.has("all") === true;
	const resizes = transitions?.has("width") === true || transitions?.has("height") === true || changed.has("width") || changed.has("height");
	if (absolute && !modal && place === undefined && !resizes && (scalesNow || canScale || (startC !== undefined && readTransform(startC, ctx).scale !== 1)))
		kind.grows = { x: autoX ? undefined : width, y: autoY ? undefined : height };

	// 5. Build Roblox instance props, motion hooks, decorations, children, and wrapper.
	const instanceProps: Record<string, unknown> = {
		Size: wrapped ? new UDim2(new UDim(autoX ? 0 : 1, 0), aspect !== undefined ? height : new UDim(autoY ? 0 : 1, 0)) : new UDim2(width, height),
		AutomaticSize: automatic(autoX, autoY),
		BorderSizePixel: 0,
		ClipsDescendants: clipsAny,
		// A list drops an invisible child, but a hidden element keeps its place.
		Visible: !(hidden && (absolute || modal)),
		LayoutOrder: wrapped ? 0 : effectiveOrder,
		ZIndex: wrapped ? 1 : stackOrder,
		ref: setHost,
		Event: {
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
					const openTarget = ask !== undefined ? doc.openers.get(ask.target) : undefined;
					if (openTarget !== undefined && !openTarget.isOpen()) invoke(rbx);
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
	if (pointerNone) assignProps(instanceProps, { Active: false, Selectable: false });
	if (className === "ScrollingFrame") {
		assignProps(instanceProps, {
			ClipsDescendants: true,
			CanvasSize: new UDim2(),
			AutomaticCanvasSize: Enum.AutomaticSize.Y,
			ScrollingDirection: Enum.ScrollingDirection.Y,
			ScrollBarThickness: 4,
			ScrollBarImageColor3: colorOf(c, "color")?.[0] ?? new Color3(0.5, 0.5, 0.5),
			ScrollBarImageTransparency: hidden ? 1 : 0.72,
			VerticalScrollBarInset: Enum.ScrollBarInset.ScrollBar,
		});
	}
	if (modal || isRange) assignProps(instanceProps, { Active: true });
	if (hasText) {
		const constrained = !autoX || shrinks || length(c, "max-width", ctx)?.pct === 0;
		const pushRight = parent.layout === "row" && prop(c, "margin-left") === "auto";
		const align = isCheckable || svgIcon !== undefined ? Enum.TextXAlignment.Center : pushRight ? Enum.TextXAlignment.Right : undefined;
		assignProps(instanceProps, labelProps(c, doc, constrained, display, align));
		if (svgIcon?.kind === "glyph") instanceProps.TextSize = iconPx;
	}
	assignProps(instanceProps, paintOf(c, kind));
	if (bgGradient !== undefined && !exiting) {
		if (externalGrad) {
			instanceProps.BackgroundTransparency = 1;
		} else if (!hasText) {
			instanceProps.BackgroundColor3 = new Color3(1, 1, 1);
			instanceProps.BackgroundTransparency = 0;
		}
	}
	if (fadesOut) {
		if (kind.group) instanceProps.GroupTransparency = 1;
		else {
			instanceProps.BackgroundTransparency = 1;
			if (hasText) instanceProps.TextTransparency = 1;
		}
	}
	if (className === "TextButton" || className === "TextLabel") {
		const [shown, rich] = decorateText(ownText, prop(c, "text-decoration-line"));
		assignProps(instanceProps, { Text: shown, RichText: rich });
	}
	if (className === "TextButton") {
		assignProps(instanceProps, { AutoButtonColor: false, Active: !disabled && !pointerNone, Selectable: !disabled && !pointerNone });
		assignProps(instanceProps.Event as Record<string, unknown>, {
			Activated: () => {
				if (disabled || pointerNone) return;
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
		assignProps(instanceProps, { ClipsDescendants: true });
		assignProps(instanceProps.Event as Record<string, unknown>, {
			InputBegan: (_: GuiObject, input: InputObject) => {
				const t = input.UserInputType;
				if (!inert && (t === Enum.UserInputType.MouseButton1 || t === Enum.UserInputType.Touch)) {
					const box = textBoxRef.current;
					if (box && !box.IsFocused()) box.CaptureFocus();
				}
				rightClick(input);
			},
		});
	} else if (className === "ImageLabel") {
		const fit = prop(c, "object-fit");
		assignProps(instanceProps, {
			...(svgIcon?.kind === "image" ? iconImageProps(svgIcon) : { Image: doc.icons.resolveUrl(props.src) }),
			ImageColor3: svgIcon?.kind === "image" && !svgIcon.keepColor ? (currentColor?.[0] ?? new Color3(1, 1, 1)) : new Color3(1, 1, 1),
			ScaleType:
				fit === "cover"
					? Enum.ScaleType.Crop
					: fit === "contain" || svgIcon?.kind === "image"
						? Enum.ScaleType.Fit
						: Enum.ScaleType.Stretch,
		});
	}

	// The size animates too, except where a wrapper or the content decides it.
	const read = (style: Computed) => {
		const values = paintOf(style, kind);
		const w = !autoX && !wrapped ? length(style, "width", ctx) : undefined;
		const h = !autoY && !wrapped ? length(style, "height", ctx) : undefined;
		if (w !== undefined || h !== undefined)
			values.Size = new UDim2(w !== undefined && !parent.autoWidth ? new UDim(w.pct, w.px) : width, h !== undefined && !parent.autoHeight ? new UDim(h.pct, h.px) : height);
		return values;
	};
	const { run, owned } = buildKeyframePlan({
		animation,
		stops,
		c,
		el,
		parentComputed: parent.computed,
		style: props.style,
		read,
		engine: doc.engine,
	});
	const initial = computeStartingInitial(startC, read, instanceProps);
	const animIdentity = `${className}|${tag}|${wrapped ? "w" : "u"}|${autoX ? "ax" : "fx"}|${autoY ? "ay" : "fy"}`;
	let still: UDim2 | undefined;
	let recentred: Recentred | undefined;
	if (kind.absolute && place === undefined) {
		const [position, anchorPoint] = placement(c, STILL);
		still = position;
		const [by, anchor] = towardCenter(anchorPoint, kind.grows);
		recentred = { position: by, anchor };
	}
	const released = useKeyframes(host, run);
	useAnimated(host, instanceProps, transitions, animIdentity, firstLook(run, initial), released ? undefined : owned, still, recentred);
	const nativeBoxShadows: ShadowSpec[] | undefined =
		nativeShadowOk && (drops !== undefined || insets !== undefined) ? [...(drops ?? []), ...(insets ?? [])] : undefined;
	useNativeShadows(host, nativeBoxShadows, nativeShadowOk ? textShadows : undefined, kind.group ? 1 : opacity);

	// The scale and the shift play the same transitions and keyframes as the element, on instances of their own.
	const partMotion = (read: (style: Computed) => Record<string, unknown>) => ({
		transitions,
		values: read(c),
		initial: startC !== undefined ? read(startC) : undefined,
		run: stops !== undefined ? buildKeyframePlan({ animation, stops, c, el, parentComputed: parent.computed, style: props.style, read, engine: doc.engine }).run : undefined,
	});
	const groupFade = () => partMotion((style) => ({ GroupTransparency: 1 - (fadesOut || isHidden(style) ? 0 : opacityOf(style)) }));
	const scaleOf = (style: Computed) => ({ Scale: readTransform(style, ctx).scale });
	const scale = partMotion(scaleOf);
	// A scale that first appears on hover or press grows from the normal size.
	if (shown && !scales.current) scale.initial = { Scale: 1 };
	const scaleNode =
		(absolute && transitions !== undefined) || scalesNow || scales.current || (startC !== undefined && scaleOf(startC).Scale !== 1) ? (
			<AnimatedPart key="scale" className="UIScale" {...scale} />
		) : undefined;
	if (scaleNode !== undefined) scales.current = true;
	const shiftNode = shifted ? (
		<ShiftPart
			key="shift"
			host={host}
			measured={(autoX && transform.x.pct !== 0) || (hugsY && transform.y.pct !== 0)}
			motion={() => partMotion((style) => shiftPadding(readTransform(style, ctx), host, doc.scale, autoX, hugsY))}
		/>
	) : undefined;

	const decorations: React.Element[] = [];
	if (bgGradient !== undefined && !hasText) {
		decorations.push(
			<GradientFill key="bg-gradient" host={host} scale={doc.scale} gradient={bgGradient} />,
		);
	}
	const contentPadding = padding(pad[0], tracks !== undefined ? new UDim(1, -tracks - pad[3]) : pad[1], pad[2], pad[3]);
	// A button cannot fade as a group, so its content does.
	const fadesContent = className === "TextButton" && !textOnly && wasGroup.current && children.size() > 0;
	const flowFrame = hasFlowFrame || fadesContent;
	const effectiveCorner =
		cornerRadius ?? (parent.clipRadius !== undefined && prop(c, "border-radius") === undefined && background !== undefined && background[1] > 0 ? parent.clipRadius : undefined);
	const strokes = buildStrokes({ focusRing, stroke, strokeColor, transitions, opacity, isGroup: kind.group });
	const extraMinW = stretchedInAutoWidth && parent.minInnerWidth !== undefined && parent.minInnerWidth > 0 ? parent.minInnerWidth : 0;
	for (const d of [
		flowFrame ? undefined : contentPadding,
		effectiveCorner !== undefined ? <NativeCorner effectiveCorner={effectiveCorner} cornerRadii={cornerRadii} /> : undefined,
		...strokes,
		scaleNode,
		aspect !== undefined ? <uiaspectratioconstraint key="aspect" AspectRatio={aspect} /> : undefined,
		sizeConstraint(c, ctx, extraMinW),
		hasMargin || externalLayer || modal || absolute ? undefined : flexItem(c, parent, slot.index, shrinks),
	])
		if (d !== undefined) decorations.push(d);

	if (isTextBox) {
		decorations.push(
			buildTextBoxInner({
				c,
				el,
				doc,
				tag,
				display,
				inputType,
				autoX,
				autoY,
				opacity,
				background,
				value,
				placeholder: props.placeholder,
				disabled: inert,
				readonly: props.readonly === true || props.readOnly === true,
				min: props.min,
				max: props.max,
				step: props.step,
				isControlled: props.value !== undefined,
				tracksFocus,
				uiFocus: ui.focus,
				textBoxRef,
				lastValidNumber,
				setFocus: (focus) => set({ focus, focusVisible: focus }),
				setOwnValue,
				onFocus: props.onFocus,
				onBlur: props.onBlur,
				onChange: props.onChange,
			}),
		);
	}

	if (native && isRange) {
		decorations.push(
			buildRangeDecoration({
				c,
				el,
				doc,
				host,
				appearanceNone,
				accent,
				disabled: inert,
				min: props.min,
				max: props.max,
				step: props.step,
				value,
				unit: attr("data-unit"),
				isControlled: props.value !== undefined,
				setOwnValue,
				onChange: props.onChange,
			}),
		);
	} else if (native && (tag === "progress" || tag === "meter")) {
		decorations.push(
			buildProgressDecoration({
				c,
				el,
				doc,
				tag,
				min: props.min,
				max: props.max,
				value: props.value,
				accent,
				cornerRadius,
			}),
		);
	}

	const drawn = drawing ?? (native && isCheckable && inputType === "checkbox" && !isSwitch && checked ? "check" : undefined);
	if (drawn !== undefined) {
		const [tint, alpha] = currentColor ?? [new Color3(), 1];
		decorations.push(<DrawnIcon key="icon" name={drawn} size={iconPx} scale={doc.scale} color={[tint, alpha * (kind.group ? 1 : opacity)]} />);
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
	const flowCount = content.size() - pseudoNodes.size();
	const listLayoutNode =
		!textOnly && flowCount > 0 ? <uilistlayout key="layout" SortOrder={Enum.SortOrder.LayoutOrder} {...listLayout(layout, c, ctx, grid, fillCrossMenu)} /> : undefined;

	let tree: React.Element | undefined;
	if (content.size() > 0) {
		let inner: React.ReactNode = content;
		if (sinkGroups !== groups) inner = <GroupsContext.Provider value={sinkGroups}>{inner}</GroupsContext.Provider>;
		if (native && isPopover) inner = <PopoverContext.Provider value={closeSelfRef.current}>{inner}</PopoverContext.Provider>;
		if (native && tag === "dialog") inner = <DialogContext.Provider value={closeSelfRef.current}>{inner}</DialogContext.Provider>;
		if (native && tag === "details") inner = <DetailsContext.Provider value={toggleSelfRef.current}>{inner}</DetailsContext.Provider>;
		else if (toggleDetails !== undefined) inner = <DetailsContext.Provider value={undefined}>{inner}</DetailsContext.Provider>;
		tree = <ParentContext.Provider key="tree" value={info}>{inner}</ParentContext.Provider>;
		if (positioned || hasAbsPseudo) {
			const prevAbs = absCtxRef.current;
			const same =
				prevAbs !== undefined &&
				prevAbs.layer === layer &&
				prevAbs.under === under &&
				prevAbs.belongs === belongs &&
				prevAbs.raise === raise &&
				prevAbs.owner === info;
			const absCtx = same ? prevAbs : (absCtxRef.current = { layer, under, belongs, raise, owner: info, sink: setSunk });
			tree = <AbsoluteContext.Provider key="tree" value={absCtx}>{tree}</AbsoluteContext.Provider>;
		}
	}

	if (flowFrame) {
		const flowAutoY = autoY || className === "ScrollingFrame";
		const flow = {
			BackgroundTransparency: 1,
			Size: new UDim2(autoX ? 0 : 1, 0, flowAutoY ? 0 : 1, 0),
			AutomaticSize: automatic(autoX, flowAutoY),
		};
		decorations.push(
			fadesContent ? (
				<AnimatedPart
					key="flow"
					className="CanvasGroup"
					{...groupFade()}
					values={{ ...flow, GroupTransparency: 1 - opacity }}
				>
					{contentPadding}
					{listLayoutNode}
					{tree}
				</AnimatedPart>
			) : (
				<frame key="flow" {...flow}>
					{contentPadding}
					{listLayoutNode}
					{tree}
				</frame>
			),
		);
	} else {
		if (listLayoutNode !== undefined) decorations.push(listLayoutNode);
		if (tree !== undefined) decorations.push(tree);
	}

	const layerNode = layered ? (
		<AbsoluteLayer
			key="visual-layer"
			host={host}
			inside={internalLayer}
			autoX={autoX}
			autoY={autoY}
			scale={doc.scale}
			inset={flowFrame || externalLayer ? [0, 0, 0, 0] : pad}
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
			fade={kind.group && externalLayer ? groupFade() : undefined}
			zIndex={externalLayer && !sideLines && (el.classes.has("step") || el.classes.has("timeline-item")) ? 0 : 2}
		/>
	) : undefined;
	const underNode = belongs ? (
		<UnderLayer
			key="under"
			host={host}
			auto={autoX || autoY}
			inside={hasFlowFrame}
			scale={doc.scale}
			setLayer={setUnder}
			clips={!hasFlowFrame && clipsAny}
			motion={hasFlowFrame ? undefined : partMotion((style) => paintOf(style, { ...kind, backless: false }))}
			radius={hasFlowFrame ? undefined : cornerRadius}
		/>
	) : undefined;
	if (hasFlowFrame && underNode !== undefined) decorations.push(underNode);
	if (internalLayer && layerNode !== undefined) decorations.push(layerNode);

	if (native && tag === "select") {
		decorations.push(buildSelectContent({ c, doc, autoX, autoY, opacity, label: selectedOption?.label ?? "" }));
	}
	if (native && tag === "select" && popupOpen && overlay !== undefined && host !== undefined) {
		decorations.push(
			buildSelectPopup({
				c,
				doc,
				overlay,
				host,
				options,
				selectedValue: selectedOption?.value ?? "",
				background,
				strokeColor,
				accent,
				cornerRadii,
				isControlled: props.value !== undefined,
				setPopupOpen,
				setOwnValue,
				onChange: props.onChange,
			}),
		);
	}

	const create = React.createElement as unknown as (...args: unknown[]) => React.Element;
	const element = create(className, instanceProps, ...decorations);
	return wrapElementOutput({
		element,
		c,
		el,
		doc,
		parent,
		slotIndex: slot.index,
		modal,
		absolute,
		overlay,
		target,
		closedby: attr("closedby"),
		onCloseModal: () => changeOpen(false),
		hasMargin,
		margins,
		externalLayer,
		externalGrad,
		bgGradient,
		exiting,
		entering: !shown,
		host,
		autoX,
		autoY: hugsY,
		width,
		height,
		effectiveOrder,
		effectiveCorner,
		cornerRadii,
		layerNode,
		underNode: hasFlowFrame ? undefined : underNode,
		shift: shiftNode,
		zIndex: stackOrder,
		limits: sizeConstraint(c, ctx, extraMinW, [margins[1] + margins[3], margins[0] + margins[2]]),
	});
}
