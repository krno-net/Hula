// Visual HTML/SVG Snapshot Exporter for solved headless Roblox GUI trees.
// Walks a Roblox Instance hierarchy using solved AbsolutePosition/AbsoluteSize and visual properties
// (BackgroundColor3, BackgroundTransparency, UICorner, UIStroke, Text*, ClipsDescendants, ZIndex, Visible, CanvasGroup)
// and emits a self-contained HTML file for pixel-exact inspection in any browser without Roblox Studio.

import fs from "node:fs";
import path from "node:path";

export interface SnapshotVec2 {
	X: number;
	Y: number;
}

export interface SnapshotColor3 {
	R: number;
	G: number;
	B: number;
}

export interface SnapshotUDim {
	Scale: number;
	Offset: number;
}

export interface SnapshotEnumItem {
	Name?: string;
	Value?: number;
}

export interface SnapshotInstance {
	ClassName: string;
	Name: string;
	Children?: SnapshotInstance[];
	GetChildren?: () => SnapshotInstance[];
	AbsolutePosition?: SnapshotVec2;
	AbsoluteSize?: SnapshotVec2;
	BackgroundColor3?: SnapshotColor3;
	BackgroundTransparency?: number;
	GroupTransparency?: number;
	Visible?: boolean;
	ClipsDescendants?: boolean;
	ZIndex?: number;
	Rotation?: number;
	Text?: string;
	PlaceholderText?: string;
	TextColor3?: SnapshotColor3;
	PlaceholderColor3?: SnapshotColor3;
	TextTransparency?: number;
	TextSize?: number;
	TextXAlignment?: SnapshotEnumItem | string;
	TextYAlignment?: SnapshotEnumItem | string;
	TextWrapped?: boolean;
	RichText?: boolean;
	FontFace?: { Family?: string; Weight?: SnapshotEnumItem | number; Style?: SnapshotEnumItem | string };
	Image?: string;
	ImageColor3?: SnapshotColor3;
	ImageTransparency?: number;
	ScaleType?: SnapshotEnumItem | string;
	// Decoration child properties (UICorner / UIStroke / UIPadding)
	CornerRadius?: SnapshotUDim;
	Color?: SnapshotColor3;
	Thickness?: number;
	Transparency?: number;
	BorderStrokePosition?: SnapshotEnumItem | string;
	PaddingTop?: SnapshotUDim;
	PaddingRight?: SnapshotUDim;
	PaddingBottom?: SnapshotUDim;
	PaddingLeft?: SnapshotUDim;
	[key: string]: unknown;
}

const GUI_CLASSES = new Set([
	"Frame",
	"TextLabel",
	"TextButton",
	"TextBox",
	"ImageLabel",
	"ImageButton",
	"ScrollingFrame",
	"CanvasGroup",
]);

function getChildren(node: SnapshotInstance): SnapshotInstance[] {
	if (typeof node.GetChildren === "function") return node.GetChildren();
	return Array.isArray(node.Children) ? node.Children : [];
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function clamp(n: number, min: number, max: number): number {
	return n < min ? min : n > max ? max : n;
}

function rgbaCss(color: SnapshotColor3 | undefined, transparency: number | undefined): string {
	const alpha = clamp(1 - (transparency ?? 0), 0, 1);
	if (alpha <= 0) return "transparent";
	const r = Math.round(clamp(color?.R ?? 0, 0, 1) * 255);
	const g = Math.round(clamp(color?.G ?? 0, 0, 1) * 255);
	const b = Math.round(clamp(color?.B ?? 0, 0, 1) * 255);
	return alpha >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function enumName(val: SnapshotEnumItem | string | undefined): string {
	if (typeof val === "string") return val;
	return val?.Name ?? "";
}

function fontWeightCss(fontFace: SnapshotInstance["FontFace"]): number {
	const w = fontFace?.Weight;
	if (typeof w === "number") return w;
	switch (enumName(w)) {
		case "Thin":
			return 100;
		case "ExtraLight":
			return 200;
		case "Light":
			return 300;
		case "Medium":
			return 500;
		case "SemiBold":
			return 600;
		case "Bold":
			return 700;
		case "ExtraBold":
			return 800;
		case "Heavy":
			return 900;
		default:
			return 400;
	}
}

function fontFamilyCss(fontFace: SnapshotInstance["FontFace"]): string {
	const fam = (fontFace?.Family ?? "").toLowerCase();
	if (fam.includes("mono") || fam.includes("code") || fam.includes("inconsolata") || fam.includes("roboto mono")) {
		return "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";
	}
	return "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
}

function resolvePaddingPx(u: SnapshotUDim | undefined, axisSize: number): number {
	if (!u) return 0;
	return u.Scale * axisSize + u.Offset;
}

function computeRootBounds(node: SnapshotInstance): { width: number; height: number } {
	let maxW = node.AbsoluteSize?.X ?? 0;
	let maxH = node.AbsoluteSize?.Y ?? 0;

	const walk = (n: SnapshotInstance) => {
		if (n.Visible === false) return;
		if (n.AbsolutePosition && n.AbsoluteSize) {
			const right = n.AbsolutePosition.X + n.AbsoluteSize.X;
			const bottom = n.AbsolutePosition.Y + n.AbsoluteSize.Y;
			if (right > maxW) maxW = right;
			if (bottom > maxH) maxH = bottom;
		}
		for (const c of getChildren(n)) walk(c);
	};
	walk(node);

	return {
		width: Math.max(Math.ceil(maxW), 320),
		height: Math.max(Math.ceil(maxH), 240),
	};
}

interface SnapshotStats {
	guiNodes: number;
	canvasGroups: number;
	textNodes: number;
}

function renderNodeHtml(
	node: SnapshotInstance,
	parentAbsX: number,
	parentAbsY: number,
	stats: SnapshotStats,
	idMap?: Map<SnapshotInstance, number>,
): string {
	if (node.Visible === false) return "";

	const children = getChildren(node);

	// Non-GUI container (ScreenGui, Folder, etc.) — pass through to children
	if (!GUI_CLASSES.has(node.ClassName)) {
		return children.map((c) => renderNodeHtml(c, parentAbsX, parentAbsY, stats, idMap)).join("");
	}

	stats.guiNodes++;
	const isCanvasGroup = node.ClassName === "CanvasGroup";
	if (isCanvasGroup) stats.canvasGroups++;

	const absX = node.AbsolutePosition?.X ?? 0;
	const absY = node.AbsolutePosition?.Y ?? 0;
	const w = node.AbsoluteSize?.X ?? 0;
	const h = node.AbsoluteSize?.Y ?? 0;
	const left = absX - parentAbsX;
	const top = absY - parentAbsY;

	// Inspect direct UI modifier children (UICorner, UIStroke, UIPadding, UIGradient)
	let corner: SnapshotInstance | undefined;
	let stroke: SnapshotInstance | undefined;
	let pad: SnapshotInstance | undefined;
	let grad: SnapshotInstance | undefined;
	const guiChildren: SnapshotInstance[] = [];

	for (const c of children) {
		if (c.ClassName === "UICorner" && !corner) corner = c;
		else if (c.ClassName === "UIStroke" && !stroke) stroke = c;
		else if (c.ClassName === "UIPadding" && !pad) pad = c;
		else if (c.ClassName === "UIGradient" && !grad) grad = c;
		else guiChildren.push(c);
	}

	const styles: string[] = [
		"position:absolute",
		`left:${left.toFixed(1)}px`,
		`top:${top.toFixed(1)}px`,
		`width:${w.toFixed(1)}px`,
		`height:${h.toFixed(1)}px`,
		"box-sizing:border-box",
	];

	if (node.ZIndex !== undefined) {
		styles.push(`z-index:${node.ZIndex}`);
	}

	const bg = rgbaCss(node.BackgroundColor3, node.BackgroundTransparency ?? 0);
	const gradAny = grad as unknown as
		| { Color?: { Keypoints?: Array<{ Time: number; Value: SnapshotColor3 }> }; Transparency?: { Keypoints?: Array<{ Time: number; Value: number }> }; Rotation?: number }
		| undefined;
	if (gradAny?.Color?.Keypoints && gradAny.Color.Keypoints.length >= 2) {
		const rot = ((gradAny.Rotation ?? 0) + 90) % 360;
		const tPts = gradAny.Transparency?.Keypoints ?? [];
		const stops = gradAny.Color.Keypoints.map((kp, i) => {
			const trans = tPts[i]?.Value ?? tPts[0]?.Value ?? 0;
			return `${rgbaCss(kp.Value, trans)} ${(kp.Time * 100).toFixed(1)}%`;
		}).join(", ");
		styles.push(`background:linear-gradient(${rot}deg, ${stops})`);
	} else if (bg !== "transparent") {
		styles.push(`background:${bg}`);
	}

	if (idMap !== undefined) {
		// Match Roblox hit-testing: transparent non-Active containers (like ZIndex=10 overlay) are click-through.
		const passThrough =
			(node.ClassName === "Frame" || node.ClassName === "CanvasGroup") &&
			bg === "transparent" &&
			node.Active !== true &&
			stroke === undefined;
		styles.push(passThrough ? "pointer-events:none" : "pointer-events:auto");
	}

	if (corner?.CornerRadius) {
		const cr = corner.CornerRadius;
		const px = Math.min(w, h) * cr.Scale + cr.Offset;
		if (px > 0) styles.push(`border-radius:${px.toFixed(1)}px`);
	}

	if (stroke && (stroke.Thickness ?? 0) > 0) {
		const thickness = stroke.Thickness ?? 1;
		const strokeColor = rgbaCss(stroke.Color, stroke.Transparency ?? 0);
		if (strokeColor !== "transparent") {
			const pos = enumName(stroke.BorderStrokePosition);
			if (pos === "Outer") {
				styles.push(`box-shadow:0 0 0 ${thickness.toFixed(1)}px ${strokeColor}`);
			} else {
				styles.push(`box-shadow:inset 0 0 0 ${thickness.toFixed(1)}px ${strokeColor}`);
			}
		}
	}

	if (node.ClipsDescendants || isCanvasGroup || node.ClassName === "ScrollingFrame") {
		styles.push("overflow:hidden");
	}

	if (isCanvasGroup && node.GroupTransparency !== undefined && node.GroupTransparency > 0) {
		styles.push(`opacity:${clamp(1 - node.GroupTransparency, 0, 1).toFixed(3)}`);
	}

	if (node.Rotation !== undefined && node.Rotation !== 0) {
		styles.push(`transform:rotate(${node.Rotation}deg)`);
	}

	// Image rendering for ImageLabel / ImageButton (supports http/https/relative/data URLs)
	let textHtml = "";
	if (node.ClassName === "ImageLabel" || node.ClassName === "ImageButton") {
		const imgSrc = typeof node.Image === "string" ? node.Image : "";
		if (
			imgSrc.startsWith("http://") ||
			imgSrc.startsWith("https://") ||
			imgSrc.startsWith("/") ||
			imgSrc.startsWith("data:")
		) {
			const scaleType = enumName(node.ScaleType);
			const fit = scaleType === "Crop" ? "cover" : scaleType === "Fit" ? "contain" : "fill";
			const imgAlpha = clamp(1 - (node.ImageTransparency ?? 0), 0, 1);
			textHtml = `<img src="${escapeHtml(imgSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${fit};pointer-events:none;opacity:${imgAlpha.toFixed(3)};" />`;
		}
	}

	// Text rendering for TextLabel / TextButton / TextBox
	const isTextClass = node.ClassName === "TextLabel" || node.ClassName === "TextButton" || node.ClassName === "TextBox";
	if (isTextClass) {
		const rawText = node.Text ?? "";
		const showingPlaceholder = node.ClassName === "TextBox" && rawText === "" && Boolean(node.PlaceholderText);
		const displayText = showingPlaceholder ? (node.PlaceholderText ?? "") : rawText;

		if (displayText !== "") {
			stats.textNodes++;
			const textColor = showingPlaceholder
				? rgbaCss(node.PlaceholderColor3 ?? node.TextColor3, node.TextTransparency ?? 0.45)
				: rgbaCss(node.TextColor3, node.TextTransparency ?? 0);
			const fontSize = node.TextSize ?? 14;
			const alignX = enumName(node.TextXAlignment);
			const alignY = enumName(node.TextYAlignment);
			const justifyContent = alignX === "Center" ? "center" : alignX === "Right" ? "flex-end" : "flex-start";
			const alignItems = alignY === "Top" ? "flex-start" : alignY === "Bottom" ? "flex-end" : "center";
			const textAlign = alignX === "Center" ? "center" : alignX === "Right" ? "right" : "left";

			const pt = resolvePaddingPx(pad?.PaddingTop, h);
			const pr = resolvePaddingPx(pad?.PaddingRight, w);
			const pb = resolvePaddingPx(pad?.PaddingBottom, h);
			const pl = resolvePaddingPx(pad?.PaddingLeft, w);

			const textStyles = [
				"position:absolute",
				"inset:0",
				"display:flex",
				`justify-content:${justifyContent}`,
				`align-items:${alignItems}`,
				`text-align:${textAlign}`,
				`padding:${pt.toFixed(1)}px ${pr.toFixed(1)}px ${pb.toFixed(1)}px ${pl.toFixed(1)}px`,
				`color:${textColor}`,
				`font-size:${fontSize}px`,
				`font-weight:${fontWeightCss(node.FontFace)}`,
				`font-family:${fontFamilyCss(node.FontFace)}`,
				enumName(node.FontFace?.Style) === "Italic" ? "font-style:italic" : "",
				node.TextWrapped ? "white-space:pre-wrap;word-break:break-word" : "white-space:pre",
				"line-height:1.2",
				"pointer-events:none",
			].filter(Boolean);

			// Allow safe basic RichText tags (<u>, <s>, <b>, <i>) if RichText is enabled, else escape
			const body = node.RichText
				? escapeHtml(displayText).replace(/&lt;(\/?)(u|s|b|i)&gt;/gi, "<$1$2>")
				: escapeHtml(displayText);

			textHtml = `<span style="${textStyles.join(";")}">${body}</span>`;
		}
	}

	const canvasBadge = isCanvasGroup
		? `<span class="cg-badge" title="CanvasGroup (rounded clipping / group opacity)">CG</span>`
		: "";

	const tooltip = `${node.ClassName} "${node.Name}" | pos(${Math.round(absX)}, ${Math.round(absY)}) size(${Math.round(w)}x${Math.round(h)}) z=${node.ZIndex ?? 1}${isCanvasGroup ? " [CanvasGroup]" : ""}`;

	const innerChildren = guiChildren.map((c) => renderNodeHtml(c, absX, absY, stats, idMap)).join("");
	const classes = ["rbx-node", `rbx-${node.ClassName.toLowerCase()}`];
	if (isCanvasGroup) classes.push("rbx-canvasgroup");

	let idAttr = "";
	if (idMap !== undefined) {
		let id = idMap.get(node);
		if (id === undefined) {
			const sz = typeof idMap.size === "function" ? (idMap.size as unknown as () => number)() : idMap.size;
			id = sz + 1;
			idMap.set(node, id);
		}
		idAttr = ` data-rbx-id="${id}"`;
	}

	return `<div class="${classes.join(" ")}"${idAttr} data-class="${escapeHtml(node.ClassName)}" data-name="${escapeHtml(node.Name)}" title="${escapeHtml(tooltip)}" style="${styles.join(";")}">${canvasBadge}${textHtml}${innerChildren}</div>`;
}

/** Renders just the inner Roblox GUI tree with stable `data-rbx-id` attributes for live interactive emulation. */
export function renderLiveTreeHtml(
	root: SnapshotInstance,
	idMap: Map<SnapshotInstance, number>,
): { html: string; stats: SnapshotStats } {
	const stats: SnapshotStats = { guiNodes: 0, canvasGroups: 0, textNodes: 0 };
	const html = renderNodeHtml(root, 0, 0, stats, idMap);
	return { html, stats };
}

export function renderSnapshotHtml(root: SnapshotInstance, title = "Hula Roblox GUI Snapshot"): string {
	const bounds = computeRootBounds(root);
	const stats: SnapshotStats = { guiNodes: 0, canvasGroups: 0, textNodes: 0 };
	const bodyHtml = renderNodeHtml(root, 0, 0, stats);

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #0f1115;
    color: #e5e7eb;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    padding: 16px;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    padding: 8px 12px;
    background: #181b22;
    border: 1px solid #2b303c;
    border-radius: 8px;
    font-size: 12px;
  }
  .toolbar strong { font-size: 13px; color: #fff; }
  .toolbar .meta { color: #9ca3af; }
  .toolbar label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; user-select: none; }
  .stage-wrap {
    display: inline-block;
    border: 1px solid #2b303c;
    background: #0a0a0a;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }
  .stage {
    position: relative;
    width: ${bounds.width}px;
    height: ${bounds.height}px;
    overflow: hidden;
  }
  body.show-outlines .rbx-node {
    outline: 1px dashed rgba(59, 130, 246, 0.45);
  }
  body.show-outlines .rbx-canvasgroup {
    outline: 2px solid rgba(245, 158, 11, 0.85);
  }
  .cg-badge {
    display: none;
    position: absolute;
    top: 2px;
    right: 2px;
    padding: 1px 4px;
    font-size: 9px;
    font-weight: 700;
    line-height: 1.2;
    border-radius: 3px;
    background: #f59e0b;
    color: #111827;
    z-index: 9999;
    pointer-events: none;
  }
  body.show-badges .cg-badge {
    display: inline-block;
  }
</style>
</head>
<body class="show-badges">
  <div class="toolbar">
    <strong>${escapeHtml(title)}</strong>
    <span class="meta">${bounds.width}&times;${bounds.height}px &middot; ${stats.guiNodes} GUI nodes &middot; ${stats.textNodes} text nodes &middot; ${stats.canvasGroups} CanvasGroups</span>
    <label><input type="checkbox" onchange="document.body.classList.toggle('show-outlines', this.checked)" /> Outlines</label>
    <label><input type="checkbox" checked onchange="document.body.classList.toggle('show-badges', this.checked)" /> CanvasGroup badges</label>
  </div>
  <div class="stage-wrap">
    <div class="stage">${bodyHtml}</div>
  </div>
</body>
</html>
`;
}

export function exportSnapshotHtml(root: SnapshotInstance, outPath: string, title?: string): string {
	const html = renderSnapshotHtml(root, title);
	const dir = path.dirname(outPath);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(outPath, html, "utf8");
	return outPath;
}
