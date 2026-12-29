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
	BorderOffset?: SnapshotUDim;
	PaddingTop?: SnapshotUDim;
	PaddingRight?: SnapshotUDim;
	PaddingBottom?: SnapshotUDim;
	PaddingLeft?: SnapshotUDim;
	[key: string]: unknown;
}

export interface PaintOptions {
	/** CSS family list for a Roblox font family, and how much of TextSize its letters take. */
	font?: (family: string) => { css: string; em: number };
	/** A drawable URL for a Roblox image, with its pixel size. */
	image?: (source: string) => { url: string; width: number; height: number } | undefined;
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

const px = (value: number) => `${+value.toFixed(3)}px`;

function shadowCss(shadow: SnapshotInstance, scale: number, isText: boolean): string {
	const offset = shadow.Offset as { X: SnapshotUDim; Y: SnapshotUDim };
	const spread = (shadow.Spread as { X: SnapshotUDim }).X.Offset;
	const blur = (shadow.BlurRadius as SnapshotUDim).Offset;
	const parts = [px(offset.X.Offset * scale), px(offset.Y.Offset * scale), px(blur)];
	if (!isText) parts.push(px(spread * scale));
	return `${shadow.Inset ? "inset " : ""}${parts.join(" ")} ${rgbaCss(shadow.Color, shadow.Transparency ?? 0)}`;
}

function gradientCss(gradient: SnapshotInstance, base: SnapshotColor3 | undefined, alpha: number, w: number, h: number): string | undefined {
	const colors = (gradient.Color as { Keypoints?: { Time: number; Value: SnapshotColor3 }[] } | undefined)?.Keypoints;
	const fades = (gradient.Transparency as unknown as { Keypoints?: { Time: number; Value: number }[] } | undefined)?.Keypoints;
	if (!colors || colors.length < 2) return undefined;
	const at = <T>(points: { Time: number; Value: T }[], time: number, mix: (a: T, b: T, t: number) => T): T => {
		const next = points.findIndex((point) => point.Time >= time);
		if (next <= 0) return points[next === 0 ? 0 : points.length - 1].Value;
		const a = points[next - 1], b = points[next];
		return mix(a.Value, b.Value, (time - a.Time) / Math.max(b.Time - a.Time, 1e-6));
	};
	const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
	// Color and transparency keep separate stops. Roblox multiplies the color with the background.
	const times = [...new Set([...colors, ...(fades ?? [])].map((point) => point.Time))].sort((a, b) => a - b);
	// Roblox ends a turned gradient where its line leaves the box. CSS goes on until the corners.
	const turn = (((gradient.Rotation as number | undefined) ?? 0) * Math.PI) / 180;
	const across = Math.abs(Math.cos(turn)), down = Math.abs(Math.sin(turn));
	const line = Math.min(across > 1e-6 ? w / across : Infinity, down > 1e-6 ? h / down : Infinity) * ((gradient.Scale as number | undefined) ?? 1);
	const reach = w > 0 && h > 0 ? line / (w * across + h * down) : 1;
	const stops = times.map((time) => {
		const c = at(colors, time, (a, b, t) => ({ R: lerp(a.R, b.R, t), G: lerp(a.G, b.G, t), B: lerp(a.B, b.B, t) }));
		const fade = fades?.length ? at(fades, time, lerp) : 0;
		const tint = { R: c.R * (base?.R ?? 1), G: c.G * (base?.G ?? 1), B: c.B * (base?.B ?? 1) };
		return `${rgbaCss(tint, 1 - alpha * (1 - fade))} ${((0.5 + (time - 0.5) * reach) * 100).toFixed(3)}%`;
	});
	return `linear-gradient(${((gradient.Rotation ?? 0) + 90) % 360}deg, ${stops.join(", ")})`;
}

function imageHtml(node: SnapshotInstance, picture: { url: string; width: number; height: number }, w: number, h: number): string {
	const region = node.ImageRectSize as SnapshotVec2 | undefined;
	const offset = node.ImageRectOffset as SnapshotVec2 | undefined;
	const cut = region && region.X > 0 && region.Y > 0;
	const [sw, sh] = cut ? [region.X, region.Y] : [picture.width, picture.height];
	const scaleType = enumName(node.ScaleType);
	const pick = scaleType === "Fit" ? Math.min : scaleType === "Crop" ? Math.max : undefined;
	const [kx, ky] = pick ? [pick(w / sw, h / sh), pick(w / sw, h / sh)] : [w / sw, h / sh];
	const size = `${px(picture.width * kx)} ${px(picture.height * ky)}`;
	const place = `${px((w - sw * kx) / 2 - (cut ? offset?.X ?? 0 : 0) * kx)} ${px((h - sh * ky) / 2 - (cut ? offset?.Y ?? 0 : 0) * ky)}`;
	const url = `url("${picture.url}")`;
	const tint = node.ImageColor3;
	const white = !tint || tint.R + tint.G + tint.B > 2.99;
	const paint = white
		? [`background:${url} ${place}/${size} no-repeat`]
		: [
			`background:${url} ${place}/${size} no-repeat, ${rgbaCss(tint, 0)}`, "background-blend-mode:multiply",
			`-webkit-mask:${url} ${place}/${size} no-repeat`, `mask:${url} ${place}/${size} no-repeat`,
		];
	const styles = ["position:absolute", "inset:0", "border-radius:inherit", "pointer-events:none", `opacity:${clamp(1 - (node.ImageTransparency ?? 0), 0, 1).toFixed(3)}`, ...paint];
	return `<div style="${escapeHtml(styles.join(";"))}"></div>`;
}

function resolvePaddingPx(u: SnapshotUDim | undefined, axisSize: number, scale: number): number {
	if (!u) return 0;
	return u.Scale * axisSize + u.Offset * scale;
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

/** How much larger a rotated box is painted before it is shrunk to its size. */
const FINE = 8;

function renderNodeHtml(
	node: SnapshotInstance,
	parentAbsX: number,
	parentAbsY: number,
	stats: SnapshotStats,
	idMap?: Map<SnapshotInstance, number>,
	options: PaintOptions = {},
	parentScale = 1,
	/** Inside a rotated box, which is painted enlarged. */
	turned = false,
): string {
	if (node.Visible === false) return "";

	const children = getChildren(node);

	// Non-GUI container (ScreenGui, Folder, etc.) — pass through to children
	if (!GUI_CLASSES.has(node.ClassName)) {
		return children.map((c) => renderNodeHtml(c, parentAbsX, parentAbsY, stats, idMap, options, parentScale, turned)).join("");
	}

	stats.guiNodes++;
	const isCanvasGroup = node.ClassName === "CanvasGroup";
	if (isCanvasGroup) stats.canvasGroups++;

	// Roblox keeps fractional geometry but draws straight edges on whole pixels. Rotated ones are smoothed.
	const inTurn = turned || Boolean(node.Rotation);
	const snap = inTurn ? (value: number) => value : Math.round;
	const position = node.AbsolutePosition ?? { X: 0, Y: 0 };
	const extent = node.AbsoluteSize ?? { X: 0, Y: 0 };
	const absX = snap(position.X);
	const absY = snap(position.Y);
	const w = snap(position.X + extent.X) - absX;
	const h = snap(position.Y + extent.Y) - absY;
	const left = absX - parentAbsX;
	const top = absY - parentAbsY;

	// Inspect direct UI modifier children (UICorner, UIStroke, UIPadding, UIGradient)
	let corner: SnapshotInstance | undefined;
	const strokes: SnapshotInstance[] = [];
	let pad: SnapshotInstance | undefined;
	let grad: SnapshotInstance | undefined;
	let scale = parentScale;
	const shadows: SnapshotInstance[] = [];
	const guiChildren: SnapshotInstance[] = [];

	for (const c of children) {
		if (c.ClassName === "UICorner" && !corner) corner = c;
		else if (c.ClassName === "UIStroke") strokes.push(c);
		else if (c.ClassName === "UIPadding" && !pad) pad = c;
		else if (c.ClassName === "UIGradient" && !grad) grad = c;
		else if (c.ClassName === "UIScale") scale *= c.Scale as number;
		else if (c.ClassName === "UIShadow") shadows.push(c);
		else guiChildren.push(c);
	}

	const styles: string[] = [
		"position:absolute",
		`left:${px(left)}`,
		`top:${px(top)}`,
		`width:${px(w)}`,
		`height:${px(h)}`,
		"box-sizing:border-box",
	];

	if (node.ZIndex !== undefined) {
		styles.push(`z-index:${node.ZIndex}`);
	}

	const bg = rgbaCss(node.BackgroundColor3, node.BackgroundTransparency ?? 0);
	const gradient = grad && gradientCss(grad, node.BackgroundColor3, 1 - (node.BackgroundTransparency ?? 0), w, h);
	if (gradient) styles.push(`background:${gradient}`);
	else if (bg !== "transparent") styles.push(`background:${bg}`);

	if (idMap !== undefined) {
		// Match Roblox hit-testing: transparent non-Active containers (like ZIndex=10 overlay) are click-through.
		const passThrough =
			(node.ClassName === "Frame" || node.ClassName === "CanvasGroup") &&
			bg === "transparent" &&
			node.Active !== true &&
			strokes.length === 0;
		styles.push(passThrough ? "pointer-events:none" : "pointer-events:auto");
	}

	if (corner?.CornerRadius) {
		const short = Math.min(w, h);
		const radius = (value: SnapshotUDim | undefined) =>
			clamp(short * (value ?? corner.CornerRadius!).Scale + (value ?? corner.CornerRadius!).Offset * scale, 0, short / 2);
		const sides = ["TopLeftRadius", "TopRightRadius", "BottomRightRadius", "BottomLeftRadius"]
			.map((name) => radius(corner[name] as SnapshotUDim | undefined));
		if (sides.some((value) => value > 0)) styles.push(`border-radius:${sides.map(px).join(" ")}`);
	}

	const boxShadows: string[] = [];
	const isTextClass = node.ClassName === "TextLabel" || node.ClassName === "TextButton" || node.ClassName === "TextBox";
	let textStroke = "";
	// The highest ZIndex lies on top, as the first shadow in a list does.
	strokes.sort((a, b) => (b.ZIndex ?? 1) - (a.ZIndex ?? 1));
	for (const stroke of strokes) {
		const strokeColor = stroke.Enabled !== false ? rgbaCss(stroke.Color, stroke.Transparency ?? 0) : "transparent";
		if (strokeColor === "transparent") continue;
		const thickness = (stroke.Thickness ?? 1) * scale;
		if (isTextClass && enumName(stroke.ApplyStrokeMode as SnapshotEnumItem) !== "Border") {
			textStroke = `-webkit-text-stroke:${px(thickness * 2)} ${strokeColor};paint-order:stroke fill`;
			continue;
		}
		const position = enumName(stroke.BorderStrokePosition);
		const offset = (stroke.BorderOffset?.Scale ?? 0) * Math.min(w, h) + (stroke.BorderOffset?.Offset ?? 0) * scale;
		// A gap between the box and its stroke shows what lies behind, which only an outline does.
		if (position === "Outer" && offset !== 0) styles.push(`outline:${px(thickness)} solid ${strokeColor}`, `outline-offset:${px(offset)}`);
		else if (position === "Outer") boxShadows.push(`0 0 0 ${px(thickness)} ${strokeColor}`);
		else if (position === "Center") boxShadows.push(`0 0 0 ${px(thickness / 2)} ${strokeColor}`, `inset 0 0 0 ${px(thickness / 2)} ${strokeColor}`);
		else boxShadows.push(`inset 0 0 0 ${px(thickness)} ${strokeColor}`);
	}
	const isTextShadow = (shadow: SnapshotInstance) => shadow.Name.startsWith("HulaTextShadow");
	for (const shadow of shadows) if (!isTextShadow(shadow)) boxShadows.push(shadowCss(shadow, scale, false));
	if (boxShadows.length) styles.push(`box-shadow:${boxShadows.join(", ")}`);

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
		const picture = options.image?.(imgSrc);
		if (picture) {
			textHtml = imageHtml(node, picture, w, h);
		} else if (/^(?:https?:\/\/|\/|data:)/.test(imgSrc)) {
			const scaleType = enumName(node.ScaleType);
			const fit = scaleType === "Crop" ? "cover" : scaleType === "Fit" ? "contain" : "fill";
			const imgAlpha = clamp(1 - (node.ImageTransparency ?? 0), 0, 1);
			textHtml = `<img src="${escapeHtml(imgSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${fit};pointer-events:none;opacity:${imgAlpha.toFixed(3)};" />`;
		}
	}

	// Text rendering for TextLabel / TextButton / TextBox
	if (isTextClass) {
		const rawText = node.Text ?? "";
		const showingPlaceholder = node.ClassName === "TextBox" && rawText === "" && Boolean(node.PlaceholderText);
		const displayText = showingPlaceholder ? (node.PlaceholderText ?? "") : rawText;

		if (displayText !== "") {
			stats.textNodes++;
			const textColor = showingPlaceholder
				? rgbaCss(node.PlaceholderColor3 ?? node.TextColor3, node.TextTransparency ?? 0.45)
				: rgbaCss(node.TextColor3, node.TextTransparency ?? 0);
			const face = options.font?.(node.FontFace?.Family ?? "");
			// Roblox draws text at a whole pixel size.
			const lineHeight = Math.floor((node.TextSize ?? 14) * scale + 0.001);
			const fontSize = lineHeight * (face?.em ?? 1);
			const textShadow = shadows.filter(isTextShadow).map((shadow) => shadowCss(shadow, scale, true)).join(", ");
			const truncates = enumName(node.TextTruncate as SnapshotEnumItem) === "AtEnd" && !node.TextWrapped;
			const alignX = enumName(node.TextXAlignment);
			const alignY = enumName(node.TextYAlignment);
			const justifyContent = alignX === "Center" ? "center" : alignX === "Right" ? "flex-end" : "flex-start";
			const alignItems = alignY === "Top" ? "flex-start" : alignY === "Bottom" ? "flex-end" : "center";
			const textAlign = alignX === "Center" ? "center" : alignX === "Right" ? "right" : "left";

			const pt = resolvePaddingPx(pad?.PaddingTop, h, scale);
			const pr = resolvePaddingPx(pad?.PaddingRight, w, scale);
			const pb = resolvePaddingPx(pad?.PaddingBottom, h, scale);
			const pl = resolvePaddingPx(pad?.PaddingLeft, w, scale);

			const textStyles = [
				"position:absolute",
				"inset:0",
				"display:flex",
				`justify-content:${justifyContent}`,
				`align-items:${alignItems}`,
				`text-align:${textAlign}`,
				`padding:${px(pt)} ${px(pr)} ${px(pb)} ${px(pl)}`,
				`color:${textColor}`,
				`font-size:${px(fontSize)}`,
				`font-weight:${fontWeightCss(node.FontFace)}`,
				`font-family:${face?.css ?? fontFamilyCss(node.FontFace)}`,
				face ? "font-kerning:none;font-variant-ligatures:none" : "",
				textShadow && `text-shadow:${textShadow}`,
				textStroke,
				enumName(node.FontFace?.Style) === "Italic" ? "font-style:italic" : "",
				node.TextWrapped ? "white-space:pre-wrap;word-break:break-word" : "white-space:pre",
				`line-height:${face ? px(lineHeight * ((node.LineHeight as number | undefined) || 1)) : 1.2}`,
				"pointer-events:none",
			].filter(Boolean);

			// Allow safe basic RichText tags (<u>, <s>, <b>, <i>) if RichText is enabled, else escape
			const body = node.RichText
				? escapeHtml(displayText).replace(/&lt;(\/?)(u|s|b|i)&gt;/gi, "<$1$2>")
				: escapeHtml(displayText);

			const line = truncates ? `<span style="overflow:hidden;text-overflow:ellipsis;min-width:0">${body}</span>` : body;
			textHtml = `<span style="${escapeHtml(textStyles.join(";"))}">${line}</span>`;
		}
	}

	const canvasBadge = isCanvasGroup
		? `<span class="cg-badge" title="CanvasGroup (rounded clipping / group opacity)">CG</span>`
		: "";

	const tooltip = `${node.ClassName} "${node.Name}" | pos(${Math.round(absX)}, ${Math.round(absY)}) size(${Math.round(w)}x${Math.round(h)}) z=${node.ZIndex ?? 1}${isCanvasGroup ? " [CanvasGroup]" : ""}`;

	const innerChildren = guiChildren.map((c) => renderNodeHtml(c, absX, absY, stats, idMap, options, scale, inTurn)).join("");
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

	const html = `<div class="${classes.join(" ")}"${idAttr} data-class="${escapeHtml(node.ClassName)}" data-name="${escapeHtml(node.Name)}" title="${escapeHtml(tooltip)}" style="${escapeHtml(styles.join(";"))}">${canvasBadge}${textHtml}${innerChildren}</div>`;
	if (!inTurn || turned) return html;
	// A browser moves every box to whole pixels before it turns it. Painted large and shrunk again, boxes that meet still meet.
	return `<div style="position:absolute;left:0;top:0;transform:scale(${1 / FINE});transform-origin:0 0;z-index:${node.ZIndex ?? 1}"><div style="zoom:${FINE}">${html}</div></div>`;
}

/** Renders just the inner Roblox GUI tree with stable `data-rbx-id` attributes for live interactive emulation. */
export function renderLiveTreeHtml(
	root: SnapshotInstance,
	idMap?: Map<SnapshotInstance, number>,
	options?: PaintOptions,
): { html: string; stats: SnapshotStats } {
	const stats: SnapshotStats = { guiNodes: 0, canvasGroups: 0, textNodes: 0 };
	const html = renderNodeHtml(root, 0, 0, stats, idMap, options);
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
