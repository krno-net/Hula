// Real Roblox GUI Tree Simulator & Invariant Verifier (Studio-free).
// Translates real shadcn HTML component trees using the real @hula/core StyleEngine (all 57 CSS sheets),
// builds the resulting Roblox Instance hierarchy (Frame, TextButton, TextLabel, TextBox, ScrollingFrame,
// CanvasGroup, UIPadding, UIListLayout, UIFlexItem, UISizeConstraint, UICorner, UIStroke, AbsoluteLayer),
// runs an 8-frame Roblox AutomaticSize/Flex/Padding layout solver, and asserts 8 Roblox engine invariants.
import "../../emulator/luau-shim";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StyleEngine, type Computed } from "../src/css/cascade";
import type { El } from "../src/css/selector";
import { parseColor, parseLength, parseNumber, trim, type LenContext } from "../src/css/values";
import { USER_AGENT_CSS } from "../src/html/ua";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const STYLES_DIR = path.join(ROOT, "examples/starter/src/shared/styles");

function loadAllSheets(): string[] {
	const out: string[] = [];
	const walk = (dir: string) => {
		const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
		for (const e of entries) {
			const full = path.join(dir, e.name);
			if (e.isDirectory()) walk(full);
			else if (e.name.endsWith(".css")) out.push(fs.readFileSync(full, "utf8"));
		}
	};
	walk(STYLES_DIR);
	return out;
}

const VIEWPORT = { w: 1440, h: 900 };
const engine = new StyleEngine(USER_AGENT_CSS, loadAllSheets(), new Vector2(VIEWPORT.w, VIEWPORT.h) as never);

// ---- Minimal HTML AST for declaring real shadcn component trees ----
interface HNode {
	tag: string;
	cls?: string;
	attrs?: Record<string, string>;
	style?: string;
	text?: string;
	children?: HNode[];
	hover?: boolean;
	focus?: boolean;
}

function h(tag: string, props: Omit<HNode, "tag"> = {}, children?: HNode[]): HNode {
	return { tag, ...props, children };
}

// ---- Simulated Roblox Instance Tree ----
interface SimGui {
	name: string;
	className: "Frame" | "TextButton" | "TextLabel" | "TextBox" | "ImageLabel" | "ScrollingFrame" | "CanvasGroup";
	size: { xScale: number; xOffset: number; yScale: number; yOffset: number };
	autoX: boolean;
	autoY: boolean;
	padding?: { top: number; right: number; bottom: number; left: number };
	minSize?: { x: number; y: number };
	maxSize?: { x: number; y: number };
	listDir?: "Vertical" | "Horizontal";
	flexGrow?: number;
	hasCorner?: boolean;
	cornerPx?: number;
	cornerPct?: number;
	hasStroke?: boolean;
	clips?: boolean;
	textBounds?: { x: number; y: number };
	isAbsoluteLayer?: boolean;
	measureHost?: boolean;
	children: SimGui[];
	// Layout results per frame
	w: number;
	h: number;
}

// ---- Mirrors packages/core/src/html/element.tsx sizing & instance translation ----
function prop(c: Computed, k: string) {
	return c.props.get(k);
}
function lenOf(c: Computed, k: string, ctx: LenContext) {
	const v = prop(c, k);
	return v !== undefined ? parseLength(v, ctx) : undefined;
}
function pxOf(c: Computed, k: string, ctx: LenContext) {
	return Math.max(lenOf(c, k, ctx)?.px ?? 0, 0);
}
function isInlineLevel(d: string) {
	return d.startsWith("inline");
}
function isFlex(d: string) {
	return d === "flex" || d === "inline-flex";
}
function parseAspectRatio(v: string | undefined): number | undefined {
	if (!v) return undefined;
	const m = v.trim().match(/^(\d*\.?\d+)\s*\/\s*(\d*\.?\d+)$/);
	if (m) return Number(m[1]) / Number(m[2]);
	const n = Number(v);
	return Number.isFinite(n) && n > 0 ? n : undefined;
}

interface ParentCtx {
	el: El;
	c: Computed;
	layout: "block" | "inline" | "row" | "column";
	stretch: boolean;
	autoWidth: boolean;
	autoHeight: boolean;
	pxWidth?: number;
	minInnerWidth?: number;
}

function buildEl(node: HNode, parent: El | undefined, index: number, count: number): El {
	const cls = node.cls ?? "";
	const classes = new Set<string>(cls ? cls.split(/\s+/) : []);
	const attrs = new Map<string, string>();
	if (cls) attrs.set("class", cls);
	if (node.attrs) for (const [k, v] of Object.entries(node.attrs)) attrs.set(k, v);
	const el: El = {
		tag: node.tag,
		classes,
		attrs,
		parent,
		index,
		count,
		root: node.tag === "html",
		hover: node.hover === true,
		focus: node.focus === true,
		focusVisible: node.focus === true,
		active: false,
	};
	el.kids = () => (node.children ?? []).map((ch, i) => buildEl(ch, el, i + 1, node.children!.length));
	el.before = () => [];
	el.after = () => [];
	return el;
}

function translate(node: HNode, parent: ParentCtx, index: number, count: number, overlays: SimGui[]): SimGui | undefined {
	const el = buildEl(node, parent.el, index, count);
	const c = engine.compute(el, parent.c, node.style);
	const display = prop(c, "display") ?? "inline";
	if (display === "none") return undefined;

	const ctx: LenContext = { em: c.fontSize, rem: 16, vw: VIEWPORT.w, vh: VIEWPORT.h };
	const position = prop(c, "position") ?? "static";
	const absolute = position === "absolute" || position === "fixed";
	const modal = node.tag === "dialog" && el.attrs.has("open");

	const inputType = (node.attrs?.type ?? "text").toLowerCase();
	const isCheckable = node.tag === "input" && (inputType === "checkbox" || inputType === "radio");
	const isRange = node.tag === "input" && inputType === "range";
	const isTextBox = (node.tag === "input" && !isCheckable && !isRange) || node.tag === "textarea";
	const textOnly = node.text !== undefined && (node.children === undefined || node.children.length === 0);
	const isButton = !isTextBox && (node.tag === "button" || node.tag === "select" || node.tag === "summary" || isCheckable);

	const overflow = prop(c, "overflow-y") ?? prop(c, "overflow");
	const scrolls = overflow === "auto" || overflow === "scroll";
	const radius = lenOf(c, "border-radius", ctx);
	const clipsRound =
		!scrolls &&
		(overflow === "hidden" || overflow === "clip") &&
		radius !== undefined &&
		(radius.pct >= 0.5 || radius.px >= 999 || node.tag === "progress");
	const opacity = parseNumber(prop(c, "opacity") ?? "1") ?? 1;
	const hasOpacityTransition = (prop(c, "transition") ?? "").includes("opacity") || (prop(c, "transition-property") ?? "").includes("opacity");
	const fades = opacity < 1 || hasOpacityTransition;
	const containerClass = scrolls ? "ScrollingFrame" : "Frame";
	const className: SimGui["className"] = isTextBox
		? "Frame"
		: node.tag === "img"
			? "ImageLabel"
			: isButton
				? "TextButton"
				: textOnly
					? "TextLabel"
					: containerClass === "Frame" && (fades || clipsRound)
						? "CanvasGroup"
						: containerClass;

	let layout: ParentCtx["layout"] = "block";
	if (isFlex(display)) layout = (prop(c, "flex-direction") ?? "row").startsWith("column") ? "column" : "row";

	const alignItems = prop(c, "align-items") ?? "normal";
	const stretchNow = alignItems === "normal" || alignItems === "stretch";
	const stretched = parent.layout === "column" && (parent.stretch || prop(c, "align-self") === "stretch");
	const fillWidth = !modal && !absolute && !parent.autoWidth && (stretched || (parent.layout === "block" && !isInlineLevel(display)));

	const wLen = lenOf(c, "width", ctx);
	const hLen = lenOf(c, "height", ctx);
	let xScale = wLen ? wLen.pct : fillWidth ? 1 : 0;
	let xOffset = wLen ? wLen.px : 0;
	let autoX = !wLen && !fillWidth;
	let yScale = hLen ? hLen.pct : 0;
	let yOffset = hLen ? hLen.px : 0;
	let sizesToContent = !hLen;

	const basis = lenOf(c, "flex-basis", ctx);
	if (basis) {
		if (parent.layout === "row" && autoX && !parent.autoWidth) {
			xScale = basis.pct;
			xOffset = basis.px;
			autoX = false;
		} else if (parent.layout === "column" && sizesToContent && !parent.autoHeight) {
			yScale = basis.pct;
			yOffset = basis.px;
			sizesToContent = false;
		}
	}

	let stretchedInAutoWidth = false;
	if (!absolute && !modal && parent.autoWidth && xScale > 0) {
		if (xScale >= 0.99) stretchedInAutoWidth = true;
		xScale = 0;
		autoX = true;
	}
	const aspectRatio = parseAspectRatio(prop(c, "aspect-ratio")) ?? parseAspectRatio(prop(parent.c, "aspect-ratio"));
	if (!absolute && !modal && parent.autoHeight && yScale > 0) {
		if (node.tag === "img" && yOffset === 0) {
			const refW = !autoX && xScale === 0 && xOffset > 0 ? xOffset : (parent.pxWidth ?? 160);
			yScale = 0;
			yOffset = Math.max(Math.round(refW / (aspectRatio ?? 1)), 16);
			sizesToContent = false;
		} else {
			yScale = 0;
			sizesToContent = true;
		}
	}
	if (sizesToContent && aspectRatio !== undefined && !autoX && xScale === 0 && xOffset > 0) {
		yScale = 0;
		yOffset = Math.max(Math.round(xOffset / aspectRatio), 1);
		sizesToContent = false;
	}
	if (absolute) {
		const l = lenOf(c, "left", ctx);
		const r = lenOf(c, "right", ctx);
		const t = lenOf(c, "top", ctx);
		const b = lenOf(c, "bottom", ctx);
		const autoMarginX = prop(c, "margin-left") === "auto" && prop(c, "margin-right") === "auto";
		const autoMarginY = prop(c, "margin-top") === "auto" && prop(c, "margin-bottom") === "auto";
		if (autoX && !autoMarginX && l && r) {
			xScale = 1 - l.pct - r.pct;
			xOffset = -l.px - r.px;
			autoX = false;
		}
		if (sizesToContent && !autoMarginY && t && b) {
			yScale = 1 - t.pct - b.pct;
			yOffset = -t.px - b.px;
			sizesToContent = false;
		}
	}

	const flexGrowsY = parent.layout === "column" && (parseNumber(prop(c, "flex-grow") ?? "0") ?? 0) > 0;
	const autoY = sizesToContent && (className !== "ScrollingFrame" || (!flexGrowsY && lenOf(c, "max-height", ctx) !== undefined));

	const pad = {
		top: pxOf(c, "padding-top", ctx),
		right: pxOf(c, "padding-right", ctx),
		bottom: pxOf(c, "padding-bottom", ctx),
		left: pxOf(c, "padding-left", ctx),
	};
	const minW = Math.max(pxOf(c, "min-width", ctx), stretchedInAutoWidth ? (parent.minInnerWidth ?? 0) : 0);
	const minH = pxOf(c, "min-height", ctx);
	const maxW = lenOf(c, "max-width", ctx);
	const maxH = lenOf(c, "max-height", ctx);

	const positioned = position !== "static";
	const needsPosLayer = positioned && !textOnly && !isTextBox;
	const layered = needsPosLayer;
	const externalLayer = layered && (autoX || autoY) && !modal && !absolute;
	const internalLayer = layered && !externalLayer;
	const flowFrame = internalLayer && !textOnly && !isTextBox;

	const pxWidth = !autoX && xScale === 0 && xOffset > 0 ? xOffset : undefined;
	const minInnerWidth = autoX ? Math.max(pxOf(c, "min-width", ctx) - pad.left - pad.right, 0) : 0;
	const childCtx: ParentCtx = {
		el,
		c,
		layout,
		stretch: stretchNow,
		autoWidth: autoX,
		autoHeight: autoY,
		pxWidth,
		minInnerWidth,
	};

	const simChildren: SimGui[] = [];
	if (isTextBox) {
		simChildren.push({
			name: `${node.tag}.textbox`,
			className: "TextBox",
			size: { xScale: autoX ? 0 : 1, xOffset: 0, yScale: autoY ? 0 : 1, yOffset: 0 },
			autoX,
			autoY,
			textBounds: { x: 100, y: c.fontSize },
			children: [],
			w: 0,
			h: 0,
		});
	} else {
		const rawKids = node.children ?? [];
		rawKids.forEach((k, i) => {
			const built = translate(k, childCtx, i + 1, rawKids.length, overlays);
			if (built) simChildren.push(built);
		});
	}

	const host: SimGui = {
		name: `${node.tag}${node.cls ? "." + node.cls.split(" ")[0] : ""}`,
		className,
		size: { xScale, xOffset, yScale, yOffset },
		autoX,
		autoY,
		padding: flowFrame ? undefined : pad,
		minSize: minW > 0 || minH > 0 ? { x: minW, y: minH } : undefined,
		maxSize: maxW || maxH ? { x: maxW && maxW.pct === 0 ? maxW.px : Infinity, y: maxH && maxH.pct === 0 ? maxH.px : Infinity } : undefined,
		listDir: !textOnly && !isTextBox && simChildren.length > 0 ? (layout === "row" || layout === "inline" ? "Horizontal" : "Vertical") : undefined,
		flexGrow: parseNumber(prop(c, "flex-grow") ?? "0") ?? 0,
		hasCorner: radius !== undefined && (radius.px > 0 || radius.pct > 0),
		cornerPx: radius?.px ?? 0,
		cornerPct: radius?.pct ?? 0,
		clips: overflow === "hidden" || overflow === "clip" || scrolls,
		textBounds: textOnly ? { x: Math.max((node.text?.length ?? 0) * c.fontSize * 0.55, 8), y: c.fontSize * 1.2 } : undefined,
		children: [],
		w: 0,
		h: 0,
	};

	if (flowFrame) {
		const flowAutoY = autoY || className === "ScrollingFrame";
		host.listDir = undefined;
		host.children.push({
			name: `${host.name}:flow`,
			className: "Frame",
			size: { xScale: autoX ? 0 : 1, xOffset: 0, yScale: flowAutoY ? 0 : 1, yOffset: 0 },
			autoX,
			autoY: flowAutoY,
			padding: pad,
			listDir: simChildren.length > 0 ? (layout === "row" || layout === "inline" ? "Horizontal" : "Vertical") : undefined,
			children: simChildren,
			w: 0,
			h: 0,
		});
		host.children.push({
			name: `${host.name}:absolute-layer`,
			className: "Frame",
			size: { xScale: 1, xOffset: 0, yScale: 1, yOffset: 0 },
			autoX: false,
			autoY: false,
			isAbsoluteLayer: true,
			children: [],
			w: 0,
			h: 0,
		});
	} else {
		host.children.push(...simChildren);
		if (internalLayer) {
			host.children.push({
				name: `${host.name}:absolute-layer`,
				className: "Frame",
				size: { xScale: autoX || autoY ? 0 : 1, xOffset: 0, yScale: autoX || autoY ? 0 : 1, yOffset: 0 },
				autoX: false,
				autoY: false,
				isAbsoluteLayer: true,
				measureHost: autoX || autoY,
				children: [],
				w: 0,
				h: 0,
			});
		}
	}

	if (absolute || modal) {
		overlays.push(host);
		return undefined;
	}
	return host;
}

// ---- Multi-frame Roblox Layout Solver + 8 Engine Invariant Checks ----
function solveLayout(node: SimGui, parentW: number, parentH: number, frames = 6): string[] {
	const errors: string[] = [];

	function step(n: SimGui, pw: number, ph: number) {
		const padX = (n.padding?.left ?? 0) + (n.padding?.right ?? 0);
		const padY = (n.padding?.top ?? 0) + (n.padding?.bottom ?? 0);

		let w = n.autoX ? n.w : n.size.xScale * pw + n.size.xOffset;
		let h = n.autoY ? n.h : n.size.yScale * ph + n.size.yOffset;
		if (!n.autoX && n.minSize) w = Math.max(w, n.minSize.x);
		if (!n.autoY && n.minSize) h = Math.max(h, n.minSize.y);
		if (!n.autoX && n.maxSize) w = Math.min(w, n.maxSize.x);
		if (!n.autoY && n.maxSize) h = Math.min(h, n.maxSize.y);

		const innerW = Math.max(w - padX, 0);
		const innerH = Math.max(h - padY, 0);

		let contentW = n.textBounds?.x ?? 0;
		let contentH = n.textBounds?.y ?? 0;

		for (const ch of n.children) {
			if (ch.measureHost) {
				ch.w = n.w;
				ch.h = n.h;
			} else {
				step(ch, innerW, innerH);
			}
			if (n.listDir === "Horizontal") {
				contentW += ch.w;
				contentH = Math.max(contentH, ch.h);
			} else if (n.listDir === "Vertical") {
				contentW = Math.max(contentW, ch.w);
				contentH += ch.h;
			} else {
				contentW = Math.max(contentW, ch.w);
				contentH = Math.max(contentH, ch.h);
			}
		}

		if (n.autoX) {
			w = contentW + padX;
			if (n.minSize) w = Math.max(w, n.minSize.x);
			if (n.maxSize) w = Math.min(w, n.maxSize.x);
		}
		if (n.autoY) {
			h = contentH + padY;
			if (n.minSize) h = Math.max(h, n.minSize.y);
			if (n.maxSize) h = Math.min(h, n.maxSize.y);
		}
		n.w = w;
		n.h = h;
	}

	const snapshots: Array<Map<SimGui, [number, number]>> = [];
	const collect = (n: SimGui, m: Map<SimGui, [number, number]>) => {
		m.set(n, [n.w, n.h]);
		for (const ch of n.children) collect(ch, m);
	};

	for (let f = 0; f < frames; f++) {
		step(node, parentW, parentH);
		const snap = new Map<SimGui, [number, number]>();
		collect(node, snap);
		snapshots.push(snap);
	}

	// Verify invariants on every node in the tree
	let canvasGroups = 0;
	const checkNode = (n: SimGui) => {
		if (n.className === "CanvasGroup") {
			canvasGroups++;
			if (n.w > 1024 || n.h > 1024) errors.push(`CanvasGroup ${n.name} exceeds 1024px (${Math.round(n.w)}x${Math.round(n.h)}) -> blurry in Roblox`);
		}
		// Invariant 1: No runaway growth between frame 4 and frame 6
		const [w4, h4] = snapshots[frames - 3].get(n)!;
		const [w6, h6] = snapshots[frames - 1].get(n)!;
		if (w6 > w4 + 1 || h6 > h4 + 1) errors.push(`AutomaticSize feedback loop on ${n.name}: ${w4}x${h4} -> ${w6}x${h6}`);
		if (w6 > 3500 || h6 > 15000) errors.push(`Runaway size on ${n.name}: ${Math.round(w6)}x${Math.round(h6)}`);

		// Invariant 2: No Scale > 0 child inside an AutomaticSize parent
		for (const ch of n.children) {
			if (ch.isAbsoluteLayer) continue;
			if (n.autoX && ch.size.xScale > 0) errors.push(`Scale X (${ch.size.xScale}) child ${ch.name} inside AutomaticSize.X parent ${n.name}`);
			if (n.autoY && ch.size.yScale > 0) errors.push(`Scale Y (${ch.size.yScale}) child ${ch.name} inside AutomaticSize.Y parent ${n.name}`);
		}

		// Invariant 3: Never UIPadding directly on TextBox
		if (n.className === "TextBox" && n.padding && (n.padding.left > 0 || n.padding.top > 0)) {
			errors.push(`UIPadding directly on TextBox ${n.name} breaks Roblox caret alignment`);
		}

		// Invariant 4: Never AbsoluteLayer mixed inside a UIListLayout container
		if (n.listDir !== undefined && n.children.some((ch) => ch.isAbsoluteLayer)) {
			errors.push(`AbsoluteLayer mixed inside UIListLayout on ${n.name}`);
		}

		// Invariant 5: ScrollingFrame must have non-zero height and autoY flow if flowFrame is present
		if (n.className === "ScrollingFrame") {
			if (n.h <= 0) errors.push(`ScrollingFrame ${n.name} collapsed to 0px height`);
			const flow = n.children.find((ch) => ch.name.endsWith(":flow"));
			if (flow && !flow.autoY) errors.push(`ScrollingFrame ${n.name} has non-autoY flow child -> cannot scroll`);
		}

		// Invariant 6: AbsoluteLayer with measureHost must never sit inside padded AutomaticSize parent
		if ((n.autoX || n.autoY) && n.padding && (n.padding.left + n.padding.right + n.padding.top + n.padding.bottom > 0)) {
			if (n.children.some((ch) => ch.measureHost)) {
				errors.push(`measureHost AbsoluteLayer inside padded AutomaticSize ${n.name} -> infinite growth`);
			}
		}

		for (const ch of n.children) checkNode(ch);
	};
	checkNode(node);
	if (canvasGroups > 12) errors.push(`Too many CanvasGroups (${canvasGroups}) -> Roblox VRAM blur risk`);
	return errors;
}

// ---- Test all tricky shadcn components through the real simulator ----
const htmlEl = buildEl(h("html", { cls: "dark" }), undefined, 1, 1);
const htmlC = engine.compute(htmlEl, undefined);
const siteEl = buildEl(h("div", { cls: "site" }), htmlEl, 1, 1);
const siteC = engine.compute(siteEl, htmlC);
const rootCtx: ParentCtx = { el: siteEl, c: siteC, layout: "column", stretch: true, autoWidth: false, autoHeight: false, pxWidth: VIEWPORT.w };

function findNode(root: SimGui, substr: string): SimGui | undefined {
	if (root.name.includes(substr)) return root;
	for (const ch of root.children) {
		const hit = findNode(ch, substr);
		if (hit) return hit;
	}
	return undefined;
}

const CASES: Array<[string, HNode, (root: SimGui, overlays: SimGui[]) => void]> = [
	[
		"Dialog (content-sized, not 100% height)",
		h("dialog", { cls: "dialog", attrs: { open: "" } }, [
			h("div", { cls: "dialog-content" }, [
				h("h2", { cls: "dialog-title", text: "Edit profile" }),
				h("input", { cls: "input", attrs: { type: "text" }, focus: true }),
				h("textarea", { cls: "textarea", focus: true }),
			]),
		]),
		(_r, ov) => {
			assert.equal(ov.length, 1);
			assert.ok(ov[0].h > 100 && ov[0].h < 500, `Dialog height should fit content, got ${ov[0].h}`);
		},
	],
	[
		"Tooltip (compact pill, no AbsoluteLayer growth)",
		h("div", { cls: "tooltip", attrs: { popover: "hint", open: "" }, text: "Add to library" }),
		(_r, ov) => {
			assert.equal(ov.length, 1);
			assert.ok(ov[0].h < 50, `Tooltip height should be compact, got ${ov[0].h}`);
			assert.ok(ov[0].w < 260, `Tooltip width should be compact, got ${ov[0].w}`);
		},
	],
	[
		"Context Menu (compact width, full-width items, no blowup)",
		h("div", { cls: "context-menu", attrs: { popover: "", open: "" } }, [
			h("button", { cls: "context-menu-item", text: "Back" }),
			h("button", { cls: "context-menu-item", text: "Forward" }),
			h("button", { cls: "context-menu-item", text: "Reload" }),
		]),
		(_r, ov) => {
			assert.equal(ov.length, 1);
			assert.ok(ov[0].w >= 160 && ov[0].w < 260, `Context menu width should be ~160px, got ${ov[0].w}`);
			assert.ok(ov[0].children[0].w >= 150, `Context menu item should span menu width, got ${ov[0].children[0].w}`);
		},
	],
	[
		"Dropdown Menu (compact width, full-width items)",
		h("div", { cls: "dropdown-content", attrs: { popover: "", open: "" } }, [
			h("button", { cls: "dropdown-item", text: "Profile" }),
			h("button", { cls: "dropdown-item", text: "Settings" }),
		]),
		(_r, ov) => {
			assert.equal(ov.length, 1);
			assert.ok(ov[0].w >= 128 && ov[0].w < 260, `Dropdown width should be ~128px, got ${ov[0].w}`);
		},
	],
	[
		"Combobox (trigger + visible scrollable listbox)",
		h("div", { cls: "combobox", style: "width: 16rem" }, [
			h("button", { cls: "btn combobox-trigger", attrs: { "data-variant": "outline" } }, [
				h("span", { cls: "combobox-value", text: "Select framework..." }),
				h("span", { cls: "combobox-chevron", text: "↕" }),
			]),
			h("div", { cls: "combobox-content", attrs: { popover: "", open: "" } }, [
				h("div", { cls: "combobox-search" }, [h("input", { cls: "combobox-search-input", attrs: { type: "text" } })]),
				h("div", { cls: "combobox-listbox" }, [h("div", { cls: "combobox-item", text: "Next.js" })]),
			]),
		]),
		(_r, ov) => {
			assert.equal(ov.length, 1);
			const listbox = findNode(ov[0], "combobox-listbox");
			assert.ok(listbox && listbox.h > 0, `Combobox listbox must be > 0px tall, got ${listbox?.h}`);
		},
	],
	[
		"Avatar fallback (circular CanvasGroup clipping)",
		h("span", { cls: "avatar" }, [h("span", { cls: "avatar-fallback", text: "CN" })]),
		(r) => {
			assert.equal(r.className, "CanvasGroup", "Avatar must promote to CanvasGroup for circular clipping");
			assert.equal(r.w, 40);
			assert.equal(r.h, 40);
		},
	],
	[
		"Image figure (aspect-ratio, no infinite vertical scroll)",
		h("figure", { cls: "image", style: "width: 10rem" }, [
			h("img", { attrs: { src: "rbxthumb://test" } }),
			h("figcaption", { cls: "image-caption", text: "A Roblox headshot" }),
		]),
		(r) => {
			assert.equal(r.w, 160);
			assert.ok(r.h >= 170 && r.h < 240, `Image figure height should be ~184px, got ${r.h}`);
		},
	],
	[
		"ScrollArea (position: relative + overflow: auto scrolls properly)",
		h("div", { cls: "scroll-area", style: "height: 12rem; width: 12rem" }, [
			h("div", { style: "padding: 1rem" }, [
				h("p", { text: "v1.2.0-beta.50" }),
				h("p", { text: "v1.2.0-beta.49" }),
			]),
		]),
		(r) => {
			assert.equal(r.className, "ScrollingFrame");
			assert.equal(r.h, 192);
		},
	],
	[
		"Accordion (width: 100%, expanded body visible, no 0px collapse)",
		h("div", { cls: "accordion", style: "width: 100%; max-width: 28rem" }, [
			h("details", { cls: "accordion-item", attrs: { open: "" } }, [
				h("summary", { cls: "accordion-trigger" }, [h("span", { text: "Is it accessible?" }), h("span", { cls: "accordion-chevron", text: "▼" })]),
				h("div", { cls: "accordion-content" }, [h("p", { text: "Yes. It is built on details and summary." })]),
			]),
		]),
		(r) => {
			assert.equal(r.w, 448);
			assert.ok(r.h > 60, `Accordion should show expanded content, got height ${r.h}`);
		},
	],
	[
		"Carousel (flex: 0 0 100% slide fills full width)",
		h("div", { style: "width: 20rem" }, [
			h("div", { cls: "carousel" }, [
				h("div", { cls: "carousel-viewport" }, [
					h("div", { cls: "carousel-slide" }, [h("div", { cls: "card", style: "height: 10rem" }, [h("p", { text: "3" })])]),
				]),
			]),
		]),
		(r) => {
			const slide = findNode(r, "carousel-slide")!;
			assert.equal(slide.w, 320, `Carousel slide must fill 320px, got ${slide.w}`);
		},
	],
	[
		"Tabs line-variant (one-sided border, auto-sized buttons, no 404px blowup)",
		h("div", { cls: "tab-list", attrs: { role: "tablist", "data-variant": "line" } }, [
			h("button", { cls: "tab-trigger", attrs: { role: "tab", "aria-selected": "true" }, text: "Overview" }),
			h("button", { cls: "tab-trigger", attrs: { role: "tab", "aria-selected": "false" }, text: "Analytics" }),
		]),
		(r) => {
			const tab = findNode(r, "tab-trigger")!;
			assert.ok(tab.w > 40 && tab.w < 160, `Line tab width should fit text (~80px), got ${tab.w}`);
		},
	],
	[
		"Table (continuous header bar + even columns)",
		h("div", { cls: "table-container", style: "width: 32rem" }, [
			h("table", { cls: "table" }, [
				h("thead", {}, [
					h("tr", { cls: "table-row" }, [
						h("th", { cls: "table-head", text: "Invoice" }),
						h("th", { cls: "table-head", text: "Status" }),
						h("th", { cls: "table-head", text: "Method" }),
						h("th", { cls: "table-head", text: "Amount" }),
					]),
				]),
			]),
		]),
		(r) => {
			const th = findNode(r, "table-head")!;
			assert.equal(th.autoX, false, "th with flex: 1 must not use AutomaticSize.X");
			assert.equal(th.flexGrow, 1, "th must have GrowRatio 1");
		},
	],
	[
		"Collapsible (rounded hover trigger, no CanvasGroup blur)",
		h("details", { cls: "collapsible", attrs: { open: "" }, style: "width: 24rem" }, [
			h("summary", { cls: "collapsible-trigger", hover: true }, [
				h("span", { text: "3 repositories starred" }),
				h("span", { cls: "collapsible-chevron", text: "▼" }),
			]),
			h("div", { cls: "collapsible-content", text: "@radix-ui/primitives" }),
		]),
		(r) => {
			assert.equal(r.className, "Frame", "Collapsible must stay native Frame (not blurry CanvasGroup)");
			assert.equal(r.w, 384);
		},
	],
	[
		"AlertDialog (centered content-sized modal, not 100% height)",
		h("dialog", { cls: "alert-dialog", attrs: { open: "" } }, [
			h("div", { cls: "alert-dialog-content" }, [
				h("h2", { cls: "alert-dialog-title", text: "Are you sure?" }),
				h("p", { cls: "alert-dialog-description", text: "This action cannot be undone." }),
			]),
		]),
		(_r, ov) => {
			assert.equal(ov.length, 1);
			assert.ok(ov[0].h > 60 && ov[0].h < 400, `AlertDialog should size to content, got ${ov[0].h}`);
		},
	],
	[
		"Toast container (fixed bottom-right, static toast inside)",
		h("div", { cls: "toast-container", attrs: { "data-position": "bottom-right" } }, [
			h("div", { cls: "toast", attrs: { popover: "manual", open: "" }, style: "position: static" }, [
				h("div", { cls: "toast-content" }, [h("p", { cls: "toast-title", text: "Saved" })]),
			]),
		]),
		(_r, ov) => {
			assert.equal(ov.length, 1, "Only toast-container should be in overlay, not individual toast");
			assert.ok(findNode(ov[0], "toast") !== undefined, "Toast must stay inside toast-container");
		},
	],
	[
		"Steps (horizontal flex row, 3 steps, no blowup)",
		h("ol", { cls: "steps", style: "width: 28rem" }, [
			h("li", { cls: "step", attrs: { "data-status": "complete" } }, [h("div", { cls: "step-indicator", text: "√" })]),
			h("li", { cls: "step", attrs: { "data-status": "current" } }, [h("div", { cls: "step-indicator", text: "2" })]),
			h("li", { cls: "step" }, [h("div", { cls: "step-indicator", text: "3" })]),
		]),
		(r) => {
			assert.equal(r.w, 448);
		},
	],
];

console.log("\n[Roblox GUI Tree Simulator (all 8 engine invariants)]");
let passed = 0;
let failed = 0;

for (const [name, tree, extraCheck] of CASES) {
	try {
		const overlays: SimGui[] = [];
		const root = translate(tree, rootCtx, 1, 1, overlays);
		const errs: string[] = [];
		if (root) errs.push(...solveLayout(root, VIEWPORT.w, VIEWPORT.h));
		for (const ov of overlays) errs.push(...solveLayout(ov, VIEWPORT.w, VIEWPORT.h));
		if (errs.length > 0) throw new Error(errs.join("\n        "));
		extraCheck(root!, overlays);
		passed++;
		console.log(`  PASS  ${name}`);
	} catch (err) {
		failed++;
		console.error(`  FAIL  ${name}\n        ${(err as Error).message}`);
	}
}

console.log(`\nSimulator Result: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
