// Studio-free Roblox GUI Layout Solver & Invariant Auditor.
// Faithfully computes AbsoluteSize, AbsolutePosition, CanvasSize, and TextBounds across multiple
// frames (firing GetPropertyChangedSignal("AbsoluteSize") like real Roblox), and audits the tree
// against all Hula Roblox GUI invariants.
import { Enum, Vector2, UDim2 } from "./datatypes";
import {
	Instance, ScreenGui, GuiObject, CanvasGroup, ScrollingFrame, TextLabel, TextBox,
	UIListLayout, UIFlexItem, UIPadding, UISizeConstraint, UIScale, UIAspectRatioConstraint,
} from "./instances";
import { Workspace } from "./services";

// Stores per-frame [w, h] history for each GuiObject from the most recent solveRobloxTree run.
const layoutHistory = new WeakMap<GuiObject, Array<[number, number]>>();

export interface AuditReport {
	totalGuiObjects: number;
	visibleGuiObjects: number;
	canvasGroups: number;
	errors: string[];
	warnings: string[];
}

// ---- Helpers ----

function findChildOfClass<T extends Instance>(parent: Instance, cls: new (...args: never[]) => T): T | undefined {
	for (const ch of parent.Children) {
		if (ch instanceof cls) return ch;
	}
	return undefined;
}

function getVisibleGuiChildren(parent: Instance): GuiObject[] {
	const out: GuiObject[] = [];
	for (const ch of parent.Children) {
		if (ch instanceof GuiObject && ch.Visible) out.push(ch);
	}
	return out;
}

function isAutoX(node: GuiObject): boolean {
	return node.AutomaticSize === Enum.AutomaticSize.X || node.AutomaticSize === Enum.AutomaticSize.XY;
}

function isAutoY(node: GuiObject): boolean {
	return node.AutomaticSize === Enum.AutomaticSize.Y || node.AutomaticSize === Enum.AutomaticSize.XY;
}

function stripRichText(text: string): string {
	return text.replace(/<[^>]+>/g, "");
}

interface TextMeasureCtx {
	font: string;
	measureText(text: string): { readonly width: number };
}

let browserMeasureCtx: TextMeasureCtx | null | undefined;

function getBrowserMeasureCtx(): TextMeasureCtx | null {
	if (browserMeasureCtx !== undefined) return browserMeasureCtx;
	const doc = (globalThis as { document?: { createElement?: (tag: string) => { getContext?: (kind: string) => TextMeasureCtx | null } } })
		.document;
	if (!doc || typeof doc.createElement !== "function") {
		browserMeasureCtx = null;
		return null;
	}
	try {
		browserMeasureCtx = doc.createElement("canvas").getContext?.("2d") ?? null;
	} catch {
		browserMeasureCtx = null;
	}
	return browserMeasureCtx;
}

function browserCssFont(node: TextLabel, fontSize: number): string {
	const face = node.FontFace;
	const fam = (face?.Family ?? "").toLowerCase();
	const family =
		fam.includes("mono") || fam.includes("code") || fam.includes("inconsolata") || fam.includes("roboto mono")
			? "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace"
			: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
	const weight = face?.Weight?.Value || 400;
	const italic = face?.Style?.Name === "Italic" ? "italic " : "";
	return `${italic}${weight} ${fontSize}px ${family}`;
}

const TEXT_MEASURE_CACHE_MAX = 2048;

interface TextMeasureCache {
	entries: Map<string, Vector2>;
	// The Luau shim replaces Map.size with a function.
	count: number;
}

function measureText(cache: TextMeasureCache, node: TextLabel, availWidth: number): Vector2 {
	const raw = node.Text || (node instanceof TextBox ? node.PlaceholderText : "");
	const text = node.RichText ? stripRichText(raw) : raw;
	const fontSize = Math.max(node.TextSize || 14, 1);
	const charW = fontSize * 0.56;
	const lineH = Math.ceil(fontSize * 1.25 * (node.LineHeight || 1));

	if (text.length === 0) {
		return new Vector2(0, lineH);
	}

	const ctx = getBrowserMeasureCtx();
	const cssFont = ctx ? browserCssFont(node, fontSize) : "";
	const wrapWidth = node.TextWrapped && availWidth > 0 ? availWidth : 0;
	const cacheKey = `${ctx ? cssFont : fontSize}\0${text}\0${wrapWidth}\0${lineH}`;
	const cached = cache.entries.get(cacheKey);
	if (cached) {
		return cached;
	}
	if (ctx) {
		ctx.font = cssFont;
	}

	const paragraphs = text.split("\n");
	let result: Vector2;
	if (wrapWidth === 0) {
		let maxW = 0;
		for (const p of paragraphs) {
			maxW = Math.max(maxW, ctx ? ctx.measureText(p).width : p.length * charW);
		}
		result = new Vector2(ctx ? maxW : Math.ceil(maxW), paragraphs.length * lineH);
	} else {
		const maxCharsPerLine = Math.max(Math.floor(availWidth / charW), 1);
		let totalLines = 0;
		let maxLineW = 0;

		for (const para of paragraphs) {
			if (para.length === 0) {
				totalLines++;
				continue;
			}
			const words = para.split(" ");
			let curLen = 0;
			for (const word of words) {
				if (curLen === 0) {
					if (word.length > maxCharsPerLine) {
						const chunks = Math.ceil(word.length / maxCharsPerLine);
						totalLines += chunks - 1;
						maxLineW = Math.max(maxLineW, availWidth);
						curLen = word.length % maxCharsPerLine || maxCharsPerLine;
					} else {
						curLen = word.length;
					}
				} else if (curLen + 1 + word.length <= maxCharsPerLine) {
					curLen += 1 + word.length;
				} else {
					maxLineW = Math.max(maxLineW, curLen * charW);
					totalLines++;
					if (word.length > maxCharsPerLine) {
						const chunks = Math.ceil(word.length / maxCharsPerLine);
						totalLines += chunks - 1;
						maxLineW = Math.max(maxLineW, availWidth);
						curLen = word.length % maxCharsPerLine || maxCharsPerLine;
					} else {
						curLen = word.length;
					}
				}
			}
			maxLineW = Math.max(maxLineW, curLen * charW);
			totalLines++;
		}

		result = new Vector2(Math.min(Math.ceil(maxLineW), Math.ceil(availWidth)), Math.max(totalLines, 1) * lineH);
	}

	if (cache.count >= TEXT_MEASURE_CACHE_MAX) {
		cache.entries.clear();
		cache.count = 0;
	}
	cache.entries.set(cacheKey, result);
	cache.count++;
	return result;
}

// Flex can measure a node twice. Only its last box belongs to the frame.
class LayoutFrame {
	readonly boxes = new Map<GuiObject, { x: number; y: number; size: Vector2; dx: number; dy: number }>();

	constructor(readonly text: TextMeasureCache) {}

	translate(node: GuiObject, dx: number, dy: number) {
		const box = this.boxes.get(node)!;
		box.dx += dx;
		box.dy += dy;
	}

	commit(root: Instance) {
		const pending: (() => void)[] = [];
		const visit = (node: Instance, dx: number, dy: number) => {
			if (node instanceof GuiObject) {
				const box = this.boxes.get(node);
				if (!box) return;
				dx += box.dx;
				dy += box.dy;
				node.applyLayout(new Vector2(box.x + dx, box.y + dy), box.size, pending);
			}
			for (const child of node.Children) visit(child, dx, dy);
		};
		visit(root, 0, 0);
		for (const notify of pending) notify();
	}
}

function resolvePadding(pad: UIPadding | undefined, refW: number, refH: number) {
	if (!pad) return { top: 0, right: 0, bottom: 0, left: 0 };
	return {
		top: pad.PaddingTop.Scale * refH + pad.PaddingTop.Offset,
		right: pad.PaddingRight.Scale * refW + pad.PaddingRight.Offset,
		bottom: pad.PaddingBottom.Scale * refH + pad.PaddingBottom.Offset,
		left: pad.PaddingLeft.Scale * refW + pad.PaddingLeft.Offset,
	};
}

function clampSize(w: number, h: number, constraint: UISizeConstraint | undefined, autoX: boolean, autoY: boolean): [number, number] {
	if (!constraint) return [Math.max(w, 0), Math.max(h, 0)];
	let rw = w;
	let rh = h;
	if (!autoX || w > 0) {
		rw = Math.max(rw, constraint.MinSize.X);
		if (Number.isFinite(constraint.MaxSize.X)) rw = Math.min(rw, constraint.MaxSize.X);
	}
	if (!autoY || h > 0) {
		rh = Math.max(rh, constraint.MinSize.Y);
		if (Number.isFinite(constraint.MaxSize.Y)) rh = Math.min(rh, constraint.MaxSize.Y);
	}
	return [Math.max(rw, 0), Math.max(rh, 0)];
}

function applyAspectRatio(w: number, h: number, ar: UIAspectRatioConstraint | undefined): [number, number] {
	if (!ar || ar.AspectRatio <= 0) return [w, h];
	if (ar.DominantAxis === Enum.DominantAxis.Height) {
		return [h * ar.AspectRatio, h];
	}
	return [w, w / ar.AspectRatio];
}

function sortListChildren(children: GuiObject[], list: UIListLayout): GuiObject[] {
	const indexed = children.map((child, idx) => ({ child, idx }));
	if (list.SortOrder === Enum.SortOrder.LayoutOrder) {
		indexed.sort((a, b) => a.child.LayoutOrder - b.child.LayoutOrder || a.idx - b.idx);
	} else if (list.SortOrder === Enum.SortOrder.Name) {
		indexed.sort((a, b) => a.child.Name.localeCompare(b.child.Name) || a.idx - b.idx);
	}
	return indexed.map((entry) => entry.child);
}

// ---- Recursive Layout Pass ----

interface LayoutBox {
	w: number;
	h: number;
}

function layoutGuiObject(
	frame: LayoutFrame,
	node: GuiObject,
	parentInnerW: number,
	parentInnerH: number,
	originX: number,
	originY: number,
	parentScale: number,
	forcedW?: number,
	forcedH?: number,
): LayoutBox {
	const uiScale = findChildOfClass(node, UIScale);
	const ownScale = uiScale ? uiScale.Scale : 1;
	const scale = parentScale * ownScale;
	const padInst = findChildOfClass(node, UIPadding);
	const sizeConstraint = findChildOfClass(node, UISizeConstraint);
	const aspectConstraint = findChildOfClass(node, UIAspectRatioConstraint);
	const list = findChildOfClass(node, UIListLayout);

	const autoX = forcedW === undefined && isAutoX(node);
	const autoY = forcedH === undefined && isAutoY(node);

	// Previous unscaled size (used when AutomaticSize resolves children on this frame)
	const prevW = scale > 0 ? node.AbsoluteSize.X / scale : 0;
	const prevH = scale > 0 ? node.AbsoluteSize.Y / scale : 0;

	let w = forcedW !== undefined ? forcedW : autoX ? prevW : node.Size.X.Scale * parentInnerW + node.Size.X.Offset;
	let h = forcedH !== undefined ? forcedH : autoY ? prevH : node.Size.Y.Scale * parentInnerH + node.Size.Y.Offset;

	if (!autoX && !autoY) {
		[w, h] = applyAspectRatio(w, h, aspectConstraint);
	}
	if (!autoX || !autoY) {
		const [cw, ch] = clampSize(w, h, sizeConstraint, autoX, autoY);
		if (!autoX) w = cw;
		if (!autoY) h = ch;
	}

	const pad = resolvePadding(padInst, w, h);
	const padX = pad.left + pad.right;
	const padY = pad.top + pad.bottom;
	const innerW = Math.max(w - padX, 0);
	const innerH = Math.max(h - padY, 0);

	// TextBounds measurement for TextLabel / TextButton / TextBox
	let contentW = 0;
	let contentH = 0;
	if (node instanceof TextLabel) {
		const wrapAvailW = !autoX ? innerW : sizeConstraint && Number.isFinite(sizeConstraint.MaxSize.X) ? Math.max(sizeConstraint.MaxSize.X - padX, 0) : 0;
		const bounds = measureText(frame.text, node, wrapAvailW);
		node.TextBounds = new Vector2(bounds.X * scale, bounds.Y * scale);
		contentW = Math.max(contentW, bounds.X);
		contentH = Math.max(contentH, bounds.Y);
	}

	const visibleKids = getVisibleGuiChildren(node);

	// Position of this node's top-left corner: UIScale scales size & descendants around AnchorPoint,
	// never multiplying this node's own parent-space originX/originY.
	const initialAbsX = originX * parentScale + w * parentScale * (1 - ownScale) * node.AnchorPoint.X;
	const initialAbsY = originY * parentScale + h * parentScale * (1 - ownScale) * node.AnchorPoint.Y;
	const baseOriginX = scale > 0 ? initialAbsX / scale : originX;
	const baseOriginY = scale > 0 ? initialAbsY / scale : originY;
	const contentOriginX = baseOriginX + pad.left;
	const contentOriginY = baseOriginY + pad.top;

	if (list && visibleKids.length > 0) {
		const ordered = sortListChildren(visibleKids, list);
		const isHoriz = list.FillDirection === Enum.FillDirection.Horizontal;
		const mainAvail = isHoriz ? innerW : innerH;
		const crossAvail = isHoriz ? innerH : innerW;
		const gap = list.Padding.Scale * mainAvail + list.Padding.Offset;
		const mainFlex = isHoriz ? list.HorizontalFlex : list.VerticalFlex;
		const crossFlex = isHoriz ? list.VerticalFlex : list.HorizontalFlex;
		const minCrossAvail =
			sizeConstraint !== undefined
				? Math.max((isHoriz ? sizeConstraint.MinSize.Y - padY : sizeConstraint.MinSize.X - padX), 0)
				: 0;

		// Pass 1: Measure natural size of each child
		const measured: Array<{
			child: GuiObject;
			w: number;
			h: number;
			flexGrow: number;
			flexShrink: number;
			lineAlign: typeof Enum.ItemLineAlignment.Automatic;
		}> = [];

		for (const ch of ordered) {
			const flex = findChildOfClass(ch, UIFlexItem);
			const grow =
				flex && (flex.FlexMode === Enum.UIFlexMode.Grow || flex.FlexMode === Enum.UIFlexMode.Fill)
					? 1
					: flex && flex.FlexMode === Enum.UIFlexMode.Custom
						? Math.max(flex.GrowRatio, 0)
						: mainFlex === Enum.UIFlexAlignment.Fill
							? 1
							: 0;
			const shrink =
				flex && (flex.FlexMode === Enum.UIFlexMode.Shrink || flex.FlexMode === Enum.UIFlexMode.Fill)
					? 1
					: flex && flex.FlexMode === Enum.UIFlexMode.Custom
						? Math.max(flex.ShrinkRatio, 0)
						: 0;
			const lineAlign =
				flex && flex.ItemLineAlignment !== Enum.ItemLineAlignment.Automatic
					? flex.ItemLineAlignment
					: list.ItemLineAlignment;

			const box = layoutGuiObject(frame, ch, innerW, innerH, contentOriginX, contentOriginY, scale);
			measured.push({ child: ch, w: box.w, h: box.h, flexGrow: grow, flexShrink: shrink, lineAlign });
		}

		// Group into lines (wrapping if list.Wraps && mainAvail > 0)
		const lines: Array<typeof measured> = [];
		if (list.Wraps && mainAvail > 0) {
			let curLine: typeof measured = [];
			let curMain = 0;
			for (const item of measured) {
				const itemMain = isHoriz ? item.w : item.h;
				if (curLine.length > 0 && curMain + gap + itemMain > mainAvail + 0.5) {
					lines.push(curLine);
					curLine = [item];
					curMain = itemMain;
				} else {
					curMain += (curLine.length > 0 ? gap : 0) + itemMain;
					curLine.push(item);
				}
			}
			if (curLine.length > 0) lines.push(curLine);
		} else {
			lines.push(measured);
		}

		// Pass 2: Distribute flex space & position children per line
		let totalMain = 0;
		let totalCross = 0;
		let crossCursor = 0;

		for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
			const line = lines[lineIdx];
			const totalGaps = Math.max(line.length - 1, 0) * gap;
			const sumMain = line.reduce((acc, it) => acc + (isHoriz ? it.w : it.h), 0);
			const totalGrow = line.reduce((acc, it) => acc + it.flexGrow, 0);
			const totalShrink = line.reduce((acc, it) => acc + it.flexShrink, 0);
			const freeSpace = mainAvail - sumMain - totalGaps;

			const finalMainSizes = line.map((it) => {
				let m = isHoriz ? it.w : it.h;
				if (freeSpace > 0 && totalGrow > 0 && it.flexGrow > 0 && !(isHoriz ? autoX : autoY)) {
					m += (freeSpace * it.flexGrow) / totalGrow;
				} else if (freeSpace < 0 && totalShrink > 0 && it.flexShrink > 0 && !(isHoriz ? autoX : autoY)) {
					m = Math.max(0, m + (freeSpace * it.flexShrink) / totalShrink);
				}
				return m;
			});

			// Determine line cross size
			const lineCross = Math.max(
				...line.map((it) => (isHoriz ? it.h : it.w)),
				lines.length === 1 && !(isHoriz ? autoY : autoX) ? crossAvail : 0,
				crossFlex === Enum.UIFlexAlignment.Fill ? minCrossAvail : 0,
			);

			// Main-axis spacing & start offset
			const usedMain = finalMainSizes.reduce((a, b) => a + b, 0);
			let effGap = gap;
			let mainCursor = 0;
			const leftover = Math.max(mainAvail - usedMain - totalGaps, 0);

			if (mainFlex === Enum.UIFlexAlignment.SpaceBetween && line.length > 1 && !(isHoriz ? autoX : autoY)) {
				effGap = (mainAvail - usedMain) / (line.length - 1);
			} else if (mainFlex === Enum.UIFlexAlignment.SpaceAround && line.length > 0 && !(isHoriz ? autoX : autoY)) {
				const slot = (mainAvail - usedMain) / line.length;
				effGap = slot;
				mainCursor = slot / 2;
			} else if (mainFlex === Enum.UIFlexAlignment.SpaceEvenly && line.length > 0 && !(isHoriz ? autoX : autoY)) {
				const slot = (mainAvail - usedMain) / (line.length + 1);
				effGap = slot;
				mainCursor = slot;
			} else if (!(isHoriz ? autoX : autoY)) {
				if (isHoriz) {
					if (list.HorizontalAlignment === Enum.HorizontalAlignment.Center) mainCursor = leftover / 2;
					else if (list.HorizontalAlignment === Enum.HorizontalAlignment.Right) mainCursor = leftover;
				} else {
					if (list.VerticalAlignment === Enum.VerticalAlignment.Center) mainCursor = leftover / 2;
					else if (list.VerticalAlignment === Enum.VerticalAlignment.Bottom) mainCursor = leftover;
				}
			}

			let lineMaxCross = 0;
			for (let i = 0; i < line.length; i++) {
				const it = line[i];
				const mSize = finalMainSizes[i];
				const stretchCross =
					crossFlex === Enum.UIFlexAlignment.Fill ||
					(it.lineAlign === Enum.ItemLineAlignment.Stretch && !(isHoriz ? autoY : autoX));
				const cSize = stretchCross ? lineCross : isHoriz ? it.h : it.w;

				let crossOffset = 0;
				if (!stretchCross) {
					if (it.lineAlign === Enum.ItemLineAlignment.Center) crossOffset = (lineCross - cSize) / 2;
					else if (it.lineAlign === Enum.ItemLineAlignment.End) crossOffset = lineCross - cSize;
					else if (it.lineAlign === Enum.ItemLineAlignment.Automatic) {
						if (isHoriz) {
							if (list.VerticalAlignment === Enum.VerticalAlignment.Center) crossOffset = (lineCross - cSize) / 2;
							else if (list.VerticalAlignment === Enum.VerticalAlignment.Bottom) crossOffset = lineCross - cSize;
						} else {
							if (list.HorizontalAlignment === Enum.HorizontalAlignment.Center) crossOffset = (lineCross - cSize) / 2;
							else if (list.HorizontalAlignment === Enum.HorizontalAlignment.Right) crossOffset = lineCross - cSize;
						}
					}
				}

				const childX = contentOriginX + (isHoriz ? mainCursor : crossCursor + crossOffset);
				const childY = contentOriginY + (isHoriz ? crossCursor + crossOffset : mainCursor);
				const targetW = isHoriz ? mSize : cSize;
				const targetH = isHoriz ? cSize : mSize;

				const sizeChanged = Math.abs(targetW - it.w) > 0.25 || Math.abs(targetH - it.h) > 0.25;
				if (sizeChanged) {
					const rebox = layoutGuiObject(
						frame,
						it.child,
						innerW,
						innerH,
						childX,
						childY,
						scale,
						Math.abs(targetW - it.w) > 0.25 ? targetW : undefined,
						Math.abs(targetH - it.h) > 0.25 ? targetH : undefined,
					);
					lineMaxCross = Math.max(lineMaxCross, isHoriz ? rebox.h : rebox.w);
				} else {
					const dx = (childX - contentOriginX) * scale;
					const dy = (childY - contentOriginY) * scale;
					if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
						frame.translate(it.child, dx, dy);
					}
					lineMaxCross = Math.max(lineMaxCross, isHoriz ? it.h : it.w);
				}

				mainCursor += mSize + effGap;
			}

			const lineUsedMain = usedMain + totalGaps;
			totalMain = Math.max(totalMain, lineUsedMain);
			crossCursor += lineMaxCross + (lineIdx < lines.length - 1 ? gap : 0);
			totalCross = crossCursor;
		}

		const listContentW = isHoriz ? totalMain : totalCross;
		const listContentH = isHoriz ? totalCross : totalMain;
		list.AbsoluteContentSize = new Vector2(listContentW * scale, listContentH * scale);
		contentW = Math.max(contentW, listContentW);
		contentH = Math.max(contentH, listContentH);
	} else {
		// Free-positioned children (no UIListLayout)
		for (const ch of visibleKids) {
			const childBox = layoutGuiObject(frame, ch, innerW, innerH, contentOriginX, contentOriginY, scale);
			const px = ch.Position.X.Scale * innerW + ch.Position.X.Offset - ch.AnchorPoint.X * childBox.w;
			const py = ch.Position.Y.Scale * innerH + ch.Position.Y.Offset - ch.AnchorPoint.Y * childBox.h;
			const dx = px * scale;
			const dy = py * scale;
			if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
				frame.translate(ch, dx, dy);
			}
			contentW = Math.max(contentW, childBox.w);
			contentH = Math.max(contentH, childBox.h);
		}
	}

	// Apply AutomaticSize
	if (autoX) {
		w = contentW + padX;
	}
	if (autoY) {
		h = contentH + padY;
	}
	if (autoX || autoY) {
		[w, h] = applyAspectRatio(w, h, aspectConstraint);
		const [cw, ch] = clampSize(w, h, sizeConstraint, false, false);
		if (autoX) w = cw;
		if (autoY) h = ch;
	}

	// Update ScrollingFrame canvas metrics
	if (node instanceof ScrollingFrame) {
		const autoCanvasX =
			node.AutomaticCanvasSize === Enum.AutomaticSize.X || node.AutomaticCanvasSize === Enum.AutomaticSize.XY;
		const autoCanvasY =
			node.AutomaticCanvasSize === Enum.AutomaticSize.Y || node.AutomaticCanvasSize === Enum.AutomaticSize.XY;
		const canvasW = autoCanvasX ? contentW + padX : node.CanvasSize.X.Scale * w + node.CanvasSize.X.Offset;
		const canvasH = autoCanvasY ? contentH + padY : node.CanvasSize.Y.Scale * h + node.CanvasSize.Y.Offset;
		node.AbsoluteWindowSize = new Vector2(w * scale, h * scale);
		node.AbsoluteCanvasSize = new Vector2(canvasW * scale, canvasH * scale);
		if (autoCanvasX || autoCanvasY) {
			node.CanvasSize = UDim2.fromOffset(
				autoCanvasX ? Math.ceil(canvasW) : node.CanvasSize.X.Offset,
				autoCanvasY ? Math.ceil(canvasH) : node.CanvasSize.Y.Offset,
			);
		}
	}

	// Parent placement may still translate this entire branch.
	const finalAbsX = originX * parentScale + w * parentScale * (1 - ownScale) * node.AnchorPoint.X;
	const finalAbsY = originY * parentScale + h * parentScale * (1 - ownScale) * node.AnchorPoint.Y;
	frame.boxes.set(node, { x: finalAbsX, y: finalAbsY, size: new Vector2(w * scale, h * scale), dx: 0, dy: 0 });

	return { w, h };
}

function recordHistory(root: Instance): void {
	const walk = (node: Instance) => {
		if (node instanceof GuiObject) {
			let hist = layoutHistory.get(node);
			if (!hist) {
				hist = [];
				layoutHistory.set(node, hist);
			}
			hist.push([node.AbsoluteSize.X, node.AbsoluteSize.Y]);
		}
		for (const ch of node.Children) walk(ch);
	};
	walk(root);
}

function clearHistory(root: Instance): void {
	const walk = (node: Instance) => {
		if (node instanceof GuiObject) layoutHistory.delete(node);
		for (const ch of node.Children) walk(ch);
	};
	walk(root);
}

/**
 * Runs a multi-frame Roblox layout pass over `root`, computing `AbsoluteSize`, `AbsolutePosition`,
 * `CanvasSize`, and `TextBounds`, and firing `GetPropertyChangedSignal("AbsoluteSize")` on changes.
 */
export function solveRobloxTree(root: Instance, viewportW: number, viewportH: number, frames = 6): void {
	Workspace.CurrentCamera.ViewportSize = new Vector2(viewportW, viewportH);
	const cache: TextMeasureCache = { entries: new Map(), count: 0 };
	const trackHistory = frames > 1;
	clearHistory(root);

	for (let f = 0; f < Math.max(frames, 1); f++) {
		const frame = new LayoutFrame(cache);
		if (root instanceof GuiObject) {
			if (root.Visible) {
				layoutGuiObject(frame, root, viewportW, viewportH, 0, 0, 1);
			}
		} else {
			if (root instanceof ScreenGui) {
				root.AbsolutePosition = new Vector2(0, 0);
				root.AbsoluteSize = new Vector2(viewportW, viewportH);
			}
			for (const ch of root.Children) {
				if (ch instanceof GuiObject && ch.Visible) {
					const box = layoutGuiObject(frame, ch, viewportW, viewportH, 0, 0, 1);
					const px = ch.Position.X.Scale * viewportW + ch.Position.X.Offset - ch.AnchorPoint.X * box.w;
					const py = ch.Position.Y.Scale * viewportH + ch.Position.Y.Offset - ch.AnchorPoint.Y * box.h;
					if (Math.abs(px) > 0.25 || Math.abs(py) > 0.25) {
						frame.translate(ch, px, py);
					}
				} else if (ch instanceof ScreenGui) {
					ch.AbsolutePosition = new Vector2(0, 0);
					ch.AbsoluteSize = new Vector2(viewportW, viewportH);
					for (const sub of ch.Children) {
						if (sub instanceof GuiObject && sub.Visible) {
							layoutGuiObject(frame, sub, viewportW, viewportH, 0, 0, 1);
						}
					}
				}
			}
		}
		frame.commit(root);
		if (trackHistory) {
			recordHistory(root);
		}
	}
}

// ---- Tree Invariant Auditor ----

function isOverlayLayerName(name: string): boolean {
	const low = name.toLowerCase();
	return (
		low === "absolute-layer" ||
		low === "shadow-layer" ||
		low === "absolutelayer" ||
		low === "shadowlayer" ||
		low.endsWith(":absolute-layer") ||
		low.endsWith(":shadow-layer")
	);
}

/**
 * Audits a laid-out Roblox Instance tree against all Hula Roblox GUI invariants.
 */
export function auditRobloxTree(root: Instance): AuditReport {
	const report: AuditReport = {
		totalGuiObjects: 0,
		visibleGuiObjects: 0,
		canvasGroups: 0,
		errors: [],
		warnings: [],
	};

	const walk = (node: Instance, ancestorVisible: boolean) => {
		// Invariant 7: ScreenGui must use ZIndexBehavior.Sibling
		if (node instanceof ScreenGui && node.ZIndexBehavior !== Enum.ZIndexBehavior.Sibling) {
			report.errors.push(
				`ScreenGui ${node.GetFullName()} uses ZIndexBehavior.${node.ZIndexBehavior.Name}; Sibling is mandatory`,
			);
		}

		let currentlyVisible = ancestorVisible;
		if (node instanceof GuiObject) {
			report.totalGuiObjects++;
			currentlyVisible = ancestorVisible && node.Visible;
			if (currentlyVisible) report.visibleGuiObjects++;

			const w = node.AbsoluteSize.X;
			const h = node.AbsoluteSize.Y;
			const fullName = node.GetFullName();

			// Invariant 1: Runaway AutomaticSize feedback growth or extreme sizes
			const hist = layoutHistory.get(node);
			if (currentlyVisible && hist && hist.length >= 4) {
				const [wPrev, hPrev] = hist[hist.length - 3];
				const [wLast, hLast] = hist[hist.length - 1];
				if (wLast > wPrev + 1 || hLast > hPrev + 1) {
					report.errors.push(
						`AutomaticSize feedback loop on ${fullName}: ${Math.round(wPrev)}x${Math.round(hPrev)} -> ${Math.round(wLast)}x${Math.round(hLast)}`,
					);
				}
			}
			if (currentlyVisible && (w > 3500 || h > 20000)) {
				report.errors.push(`Runaway size on ${fullName}: ${Math.round(w)}x${Math.round(h)}`);
			}

			// Invariant 2: Scale > 0 child inside an AutomaticSize parent
			const parentAutoX = isAutoX(node);
			const parentAutoY = isAutoY(node);
			if (currentlyVisible && (parentAutoX || parentAutoY)) {
				for (const ch of node.Children) {
					if (!(ch instanceof GuiObject) || !ch.Visible) continue;
					if (parentAutoX && ch.Size.X.Scale > 0) {
						report.errors.push(
							`Scale X (${ch.Size.X.Scale}) child ${ch.GetFullName()} inside AutomaticSize.${node.AutomaticSize.Name} parent ${fullName}`,
						);
					}
					if (parentAutoY && ch.Size.Y.Scale > 0) {
						report.errors.push(
							`Scale Y (${ch.Size.Y.Scale}) child ${ch.GetFullName()} inside AutomaticSize.${node.AutomaticSize.Name} parent ${fullName}`,
						);
					}
				}
			}

			// Invariant 3: UIPadding directly on TextBox
			if (node instanceof TextBox) {
				const pad = findChildOfClass(node, UIPadding);
				if (
					pad &&
					(pad.PaddingLeft.Offset > 0 ||
						pad.PaddingLeft.Scale > 0 ||
						pad.PaddingRight.Offset > 0 ||
						pad.PaddingRight.Scale > 0 ||
						pad.PaddingTop.Offset > 0 ||
						pad.PaddingTop.Scale > 0 ||
						pad.PaddingBottom.Offset > 0 ||
						pad.PaddingBottom.Scale > 0)
				) {
					report.errors.push(`UIPadding directly on TextBox ${fullName} breaks Roblox caret alignment`);
				}
			}

			// Invariant 4: AbsoluteLayer / ShadowLayer mixed with UIListLayout siblings
			const list = findChildOfClass(node, UIListLayout);
			if (list) {
				for (const ch of node.Children) {
					if (ch instanceof GuiObject && isOverlayLayerName(ch.Name)) {
						report.errors.push(`Overlay layer ${ch.GetFullName()} mixed inside UIListLayout on ${fullName}`);
					}
				}
			}

			// Invariant 5: ScrollingFrame with 0px visible height or non-autoY flow child
			if (node instanceof ScrollingFrame && currentlyVisible) {
				if (h <= 0) {
					report.errors.push(`ScrollingFrame ${fullName} collapsed to 0px visible height`);
				}
				const flow = node.Children.find(
					(ch) => ch instanceof GuiObject && (ch.Name === "flow" || ch.Name.endsWith(":flow")),
				) as GuiObject | undefined;
				if (flow && !isAutoY(flow)) {
					report.errors.push(
						`ScrollingFrame ${fullName} has non-autoY flow child ${flow.Name} (AutomaticSize.${flow.AutomaticSize.Name})`,
					);
				}
			}

			// Invariant 6: CanvasGroup > 1024px or excessive simultaneous CanvasGroups
			if (node instanceof CanvasGroup && currentlyVisible) {
				report.canvasGroups++;
				if (w > 1024 || h > 1024) {
					report.errors.push(
						`CanvasGroup ${fullName} exceeds 1024px (${Math.round(w)}x${Math.round(h)}) -> blurry in Roblox`,
					);
				}
			}
		}

		for (const ch of node.Children) {
			walk(ch, currentlyVisible);
		}
	};

	walk(root, true);

	if (report.canvasGroups > 16) {
		report.errors.push(`Too many simultaneous visible CanvasGroups (${report.canvasGroups} > 16) -> Roblox VRAM blur risk`);
	}

	return report;
}
