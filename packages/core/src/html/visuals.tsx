// Visual & layout fidelity helpers for Roblox GUI:
// - Offset-measured AbsoluteLayer (prevents AutomaticSize feedback loops for one-sided borders & absolute children)
// - Zero-asset layered box-shadow and focus ring rendering
// - position: sticky scroll tracking
import React, { useEffect, useRef, useState } from "@rbxts/react";
import type { Computed } from "../css/cascade";
import { parseColor, parseLength, splitTop, trim, type LenContext, type Rgba } from "../css/values";
import type { CornerRadii } from "../layout/corners";
import { AnimatedPart } from "./controls";
import type { Transitions } from "./motion";

// ---------------------------------------------------------------- box-shadow & focus rings

export interface ShadowSpec {
	inset: boolean;
	x: number;
	y: number;
	blur: number;
	spread: number;
	color: Rgba;
}

export interface ParsedShadows {
	/** Pure focus rings (blur === 0 && spread > 0 && x === 0 && y === 0). Rendered cleanly as outer UIStroke. */
	ring?: ShadowSpec;
	/** Drop shadows (offset or blurred). Rendered via 9-slice soft shadow PNG or layered translucent frames. */
	drops: ShadowSpec[];
	/** Inset hairline highlights (e.g. inset 0 1px 0 rgba(255,255,255,0.06)). */
	insets: ShadowSpec[];
}

export function parseBoxShadow(value: string | undefined, ctx: LenContext, currentColor?: Rgba): ParsedShadows | undefined {
	if (value === undefined) return undefined;
	const raw = trim(value);
	if (raw === "" || raw === "none") return undefined;

	let ring: ShadowSpec | undefined;
	const drops: ShadowSpec[] = [];
	const insets: ShadowSpec[] = [];

	for (const part of splitTop(raw, ",")) {
		const tokens = splitTop(trim(part), " ");
		let inset = false;
		const nums: number[] = [];
		let color: Rgba | undefined;

		for (const tok of tokens) {
			const low = tok.lower();
			if (low === "inset") {
				inset = true;
				continue;
			}
			const len = parseLength(tok, ctx);
			if (len !== undefined) {
				nums.push(len.px);
				continue;
			}
			const c = parseColor(tok, currentColor);
			if (c !== undefined) color = c;
		}
		if (nums.size() < 2) continue;
		const spec: ShadowSpec = {
			inset,
			x: nums[0],
			y: nums[1],
			blur: math.max(nums[2] ?? 0, 0),
			spread: nums[3] ?? 0,
			color: color ?? [new Color3(0, 0, 0), 0.15],
		};
		if (spec.color[1] <= 0) continue;
		if (!spec.inset && spec.x === 0 && spec.y === 0 && spec.blur === 0 && spec.spread > 0) {
			ring = spec;
		} else if (!spec.inset) {
			drops.push(spec);
		} else {
			insets.push(spec);
		}
	}

	if (ring === undefined && drops.size() === 0 && insets.size() === 0) return undefined;
	return { ring, drops, insets };
}

/** Parses CSS `text-shadow: x y [blur] [color]` (comma-separated list) into ShadowSpec entries. */
export function parseTextShadow(value: string | undefined, ctx: LenContext, currentColor?: Rgba): ShadowSpec[] | undefined {
	if (value === undefined) return undefined;
	const raw = trim(value);
	if (raw === "" || raw === "none") return undefined;
	const out: ShadowSpec[] = [];
	for (const part of splitTop(raw, ",")) {
		const tokens = splitTop(trim(part), " ");
		const nums: number[] = [];
		let color: Rgba | undefined;
		for (const tok of tokens) {
			const len = parseLength(tok, ctx);
			if (len !== undefined) {
				nums.push(len.px);
				continue;
			}
			const c = parseColor(tok, currentColor);
			if (c !== undefined) color = c;
		}
		if (nums.size() < 2) continue;
		const resolved = color ?? currentColor ?? [new Color3(0, 0, 0), 0.35];
		if (resolved[1] <= 0) continue;
		out.push({
			inset: false,
			x: nums[0],
			y: nums[1],
			blur: math.max(nums[2] ?? 0, 0),
			spread: 0,
			color: resolved,
		});
	}
	return out.size() > 0 ? out : undefined;
}

// ---------------------------------------------------------------- native Roblox 2026 UI capabilities (UIShadow + 4-corner UICorner)

let nativeShadowSupported: boolean | undefined;
let nativeCornersSupported: boolean | undefined;

/** Feature-detects Roblox's native UIShadow class (2026 full release). Cached once per session. */
export function supportsNativeUIShadow(): boolean {
	if (nativeShadowSupported !== undefined) return nativeShadowSupported;
	let detected = false;
	pcall(() => {
		const inst = new Instance("UIShadow" as keyof CreatableInstances);
		const raw = inst as unknown as Record<string, unknown>;
		if (raw.BlurRadius !== undefined && raw.Offset !== undefined) {
			raw.BlurRadius = new UDim(0, 8);
			raw.Inset = false;
			detected = true;
		}
		inst.Destroy();
	});
	nativeShadowSupported = detected;
	return detected;
}

/** Feature-detects Roblox's native per-corner UICorner properties (TopLeftRadius..BottomLeftRadius). Cached once per session. */
export function supportsNativeIndividualCorners(): boolean {
	if (nativeCornersSupported !== undefined) return nativeCornersSupported;
	let detected = false;
	pcall(() => {
		const inst = new Instance("UICorner");
		const raw = inst as unknown as Record<string, unknown>;
		if (raw.TopLeftRadius !== undefined && raw.BottomRightRadius !== undefined) {
			raw.TopLeftRadius = new UDim(0, 8);
			detected = true;
		}
		inst.Destroy();
	});
	nativeCornersSupported = detected;
	return detected;
}

function shadowListKey(specs: ShadowSpec[] | undefined, opacity: number): string {
	if (specs === undefined || specs.size() === 0) return "";
	let acc = string.format("%.2f|", opacity);
	for (const s of specs) {
		acc += string.format(
			"%d,%.1f,%.1f,%.1f,%.1f,%.3f,%.3f,%.3f,%.2f;",
			s.inset ? 1 : 0,
			s.x,
			s.y,
			s.blur,
			s.spread,
			s.color[0].R,
			s.color[0].G,
			s.color[0].B,
			s.color[1],
		);
	}
	return acc;
}

/**
 * Attaches native Roblox UIShadow instances to `host` for CSS `box-shadow` (drop + inset) and `text-shadow`.
 * No-op when running on hosts without native UIShadow (AbsoluteLayer handles fallback there).
 */
export function useNativeShadows(
	host: GuiObject | undefined,
	boxSpecs: ShadowSpec[] | undefined,
	textSpecs: ShadowSpec[] | undefined,
	opacity: number,
) {
	const nativeOk = supportsNativeUIShadow();
	const boxKey = nativeOk ? shadowListKey(boxSpecs, opacity) : "";
	const textKey = nativeOk ? shadowListKey(textSpecs, opacity) : "";
	const specsRef = useRef<{ box?: ShadowSpec[]; text?: ShadowSpec[]; opacity: number }>({ opacity });
	specsRef.current = { box: boxSpecs, text: textSpecs, opacity };

	useEffect(() => {
		if (!nativeOk || host === undefined || (boxKey === "" && textKey === "")) return;
		const created: Instance[] = [];
		const { box, text, opacity: op } = specsRef.current;

		const mountList = (list: ShadowSpec[] | undefined, isText: boolean) => {
			if (list === undefined) return;
			for (let i = 0; i < list.size(); i++) {
				const s = list[i];
				const [ok, inst] = pcall(() => new Instance("UIShadow" as keyof CreatableInstances));
				if (!ok || inst === undefined) continue;
				const raw = inst as unknown as Record<string, unknown>;
				inst.Name = isText ? `HulaTextShadow_${i}` : `HulaBoxShadow_${i}`;
				pcall(() => {
					raw.Enabled = true;
					raw.BlurRadius = new UDim(0, math.max(s.blur, 0));
					raw.Offset = UDim2.fromOffset(s.x, s.y);
					raw.Spread = UDim2.fromOffset(s.spread, s.spread);
					raw.Color = s.color[0];
					raw.Transparency = math.clamp(1 - s.color[1] * op, 0, 1);
					raw.Inset = !isText && s.inset;
					// CSS box-shadow never bleeds behind semi-transparent parents (knockout).
					raw.ShowBehindParent = false;
				});
				if (isText) {
					pcall(() => {
						const enumTbl = Enum as unknown as Record<string, Record<string, unknown> | undefined>;
						const applyMode = enumTbl.ApplyShadowMode;
						if (applyMode !== undefined && applyMode.Text !== undefined) {
							raw.Mode = applyMode.Text;
						}
					});
				}
				inst.Parent = host;
				created.push(inst);
			}
		};

		mountList(box, false);
		mountList(text, true);
		return () => {
			for (const inst of created) inst.Destroy();
		};
	}, [nativeOk, host, boxKey, textKey]);
}

/** Renders UICorner, using native per-corner properties when corners differ and the client supports them. */
export function NativeCorner({ effectiveCorner, cornerRadii }: { effectiveCorner: UDim; cornerRadii: CornerRadii }) {
	const usePerCorner = !cornerRadii.uniform && !cornerRadii.isPill && supportsNativeIndividualCorners();
	const cornerRef = useRef<UICorner>();
	const [tl, tr, br, bl] = cornerRadii.corners;

	useEffect(() => {
		const inst = cornerRef.current;
		if (!usePerCorner || inst === undefined) return;
		pcall(() => {
			const raw = inst as unknown as Record<string, unknown>;
			raw.TopLeftRadius = new UDim(0, tl);
			raw.TopRightRadius = new UDim(0, tr);
			raw.BottomRightRadius = new UDim(0, br);
			raw.BottomLeftRadius = new UDim(0, bl);
		});
	}, [usePerCorner, tl, tr, br, bl]);

	if (usePerCorner) {
		return <uicorner key="corner" ref={cornerRef} />;
	}
	return <uicorner key="corner" CornerRadius={effectiveCorner} />;
}

/** A size in CSS pixels, before every UIScale that applies at `within`. A layer there is scaled again with its parent. */
function unscaledSize(host: GuiObject, within: Instance | undefined, fallback: number): Vector2 {
	let scale = 1;
	let at = within;
	while (at !== undefined) {
		scale *= at.FindFirstChildOfClass("UIScale")?.Scale ?? 1;
		at = at.Parent;
	}
	return host.AbsoluteSize.div(scale > 0 ? scale : fallback);
}

/**
 * Renders a CSS `linear-gradient(...)` background behind a TextButton or TextLabel as a sibling frame (`ZIndex = 0`).
 * In Roblox, parenting a UIGradient directly to a TextButton/TextLabel multiplies BOTH BackgroundColor3 AND TextColor3,
 * turning white text dark on dark gradients. Mounting it on a sibling Frame behind the text keeps TextColor3 untinted.
 */
export function BgGradientLayer({
	host,
	autoAny,
	scale,
	gradient,
	cornerRadius,
	cornerRadii,
}: {
	host: GuiObject | undefined;
	autoAny: boolean;
	scale: number;
	gradient: GradientSpec;
	cornerRadius?: UDim;
	cornerRadii: CornerRadii;
}) {
	const [measured, setMeasured] = useState<Vector2>(new Vector2(0, 0));

	useEffect(() => {
		if (!autoAny || host === undefined) return;
		const read = () => {
			const s = unscaledSize(host, host.Parent, scale);
			setMeasured((prev) => (math.abs(prev.X - s.X) < 0.5 && math.abs(prev.Y - s.Y) < 0.5 ? prev : s));
		};
		read();
		const conn = host.GetPropertyChangedSignal("AbsoluteSize").Connect(read);
		return () => conn.Disconnect();
	}, [autoAny, host, scale]);

	const wPx = math.round(measured.X);
	const hPx = math.round(measured.Y);
	if (autoAny && (wPx <= 0 || hPx <= 0)) return undefined;

	return (
		<frame
			key="bg-gradient-layer"
			Size={autoAny ? UDim2.fromOffset(wPx, hPx) : UDim2.fromScale(1, 1)}
			Position={UDim2.fromOffset(0, 0)}
			BackgroundColor3={new Color3(1, 1, 1)}
			BackgroundTransparency={0}
			BorderSizePixel={0}
			ZIndex={0}
		>
			{cornerRadius !== undefined ? <NativeCorner effectiveCorner={cornerRadius} cornerRadii={cornerRadii} /> : undefined}
			<GradientFill host={host} scale={scale} gradient={gradient} />
		</frame>
	);
}

/** The UIGradient of a CSS gradient. One that depends on the size of its box follows that size. */
export function GradientFill({ host, scale, gradient }: { host: GuiObject | undefined; scale: number; gradient: GradientSpec }) {
	const size = useMeasured(host, gradient.fit !== undefined, true, scale);
	const { color, transparency, rotation, extent } = gradient.fit !== undefined && size.X > 0 && size.Y > 0 ? gradient.fit(size) : gradient;
	return <uigradient Color={color} Transparency={transparency} Rotation={rotation} Scale={extent} />;
}

// ---------------------------------------------------------------- linear-gradient -> UIGradient

export interface GradientSpec {
	color: ColorSequence;
	transparency: NumberSequence;
	rotation: number;
	/** How far the colors stretch. Roblox ends a slanted gradient at the edges of the box, and CSS in its corners. */
	extent: number;
	/** The gradient for a known size, when that matters: a slant, a corner or a stop in pixels. */
	fit?: (size: Vector2) => GradientSpec;
}

const DIRECTION_ANGLES: Record<string, number> = {
	"to top": 0,
	"to top right": 45,
	"to right top": 45,
	"to right": 90,
	"to bottom right": 135,
	"to right bottom": 135,
	"to bottom": 180,
	"to bottom left": 225,
	"to left bottom": 225,
	"to left": 270,
	"to top left": 315,
	"to left top": 315,
};

function parseCssAngle(tok: string): number | undefined {
	const low = trim(tok).lower();
	const named = DIRECTION_ANGLES[low];
	if (named !== undefined) return named;
	const [deg] = low.match("^(%-?%d*%.?%d+)deg$");
	if (deg !== undefined) return tonumber(deg);
	const [turn] = low.match("^(%-?%d*%.?%d+)turn$");
	if (turn !== undefined) return (tonumber(turn) ?? 0) * 360;
	const [rad] = low.match("^(%-?%d*%.?%d+)rad$");
	if (rad !== undefined) return ((tonumber(rad) ?? 0) * 180) / math.pi;
	return undefined;
}

/** Parses CSS linear-gradient(...) into a Roblox UIGradient ColorSequence, NumberSequence, and Rotation. */
export function parseLinearGradient(
	value: string | undefined,
	currentColor?: Rgba,
	opacity = 1,
	ctx: LenContext = { em: 16, rem: 16 },
	size?: Vector2,
): GradientSpec | undefined {
	if (value === undefined) return undefined;
	const raw = trim(value);
	const low = raw.lower();
	const [idx] = low.find("linear-gradient(", 1, true);
	if (idx === undefined) return undefined;
	// Extract balanced inner arguments
	let depth = 0;
	let closeIdx = -1;
	for (let i = idx + 15; i <= raw.size(); i++) {
		const ch = raw.sub(i, i);
		if (ch === "(") depth++;
		else if (ch === ")") {
			depth--;
			if (depth === 0) {
				closeIdx = i;
				break;
			}
		}
	}
	if (closeIdx < 0) return undefined;
	const body = raw.sub(idx + 16, closeIdx - 1);
	const parts = splitTop(body, ",");
	if (parts.size() < 2) return undefined;

	let cssDeg = 180; // CSS default: to bottom
	let stopStart = 0;
	const firstAngle = parseCssAngle(parts[0]);
	if (firstAngle !== undefined) {
		cssDeg = firstAngle;
		stopStart = 1;
	}
	const slanted = cssDeg % 90 !== 0;
	// "to top right" on a wide box turns until the middle color runs through the other two corners.
	if (size !== undefined && slanted && trim(parts[0]).lower().sub(1, 3) === "to ") {
		const lean = math.deg(math.atan2(size.Y, size.X));
		cssDeg = cssDeg === 45 ? lean : cssDeg === 135 ? 180 - lean : cssDeg === 225 ? 180 + lean : 360 - lean;
	}
	const [across, down] = [math.abs(math.sin(math.rad(cssDeg))), math.abs(math.cos(math.rad(cssDeg)))];
	const line = size !== undefined ? size.X * across + size.Y * down : undefined;
	let inPixels = false;

	const rawStops: Array<{ color: Color3; alpha: number; pos?: number }> = [];
	for (let i = stopStart; i < parts.size(); i++) {
		const tokens = splitTop(parts[i], " ");
		if (tokens.size() === 0) continue;
		const parsedColor = parseColor(tokens[0], currentColor);
		if (parsedColor === undefined) continue;
		const place = (token: string | undefined) => {
			const at = token !== undefined ? parseLength(token, ctx) : undefined;
			if (at === undefined) return undefined;
			if (at.px !== 0) inPixels = true;
			return math.clamp(at.pct + (line !== undefined ? at.px / line : 0), 0, 1);
		};
		rawStops.push({ color: parsedColor[0], alpha: parsedColor[1], pos: place(tokens[1]) });
		// "red 0 50%" holds the color from the first place to the second.
		if (tokens[2] !== undefined) rawStops.push({ color: parsedColor[0], alpha: parsedColor[1], pos: place(tokens[2]) });
	}
	if (rawStops.size() < 2) return undefined;

	// Distribute missing stop positions evenly
	const count = rawStops.size();
	const resolved: Array<{ t: number; color: Color3; alpha: number }> = [];
	for (let i = 0; i < count; i++) {
		const s = rawStops[i];
		const t = s.pos !== undefined ? s.pos : i / (count - 1);
		resolved.push({ t, color: s.color, alpha: s.alpha });
	}
	resolved.sort((a, b) => a.t < b.t);

	// Ensure endpoints at 0 and 1 and strictly monotonic times for Roblox ColorSequence/NumberSequence
	if (resolved[0].t > 0) resolved.unshift({ t: 0, color: resolved[0].color, alpha: resolved[0].alpha });
	const last = resolved[resolved.size() - 1];
	if (last.t < 1) resolved.push({ t: 1, color: last.color, alpha: last.alpha });

	const colorPoints: ColorSequenceKeypoint[] = [];
	const alphaPoints: NumberSequenceKeypoint[] = [];
	let prevT = -1;
	for (let i = 0; i < resolved.size(); i++) {
		const item = resolved[i];
		const t = i === 0 ? 0 : i === resolved.size() - 1 ? 1 : math.clamp(math.max(item.t, prevT + 0.001), 0, 0.999);
		prevT = t;
		colorPoints.push(new ColorSequenceKeypoint(t, item.color));
		alphaPoints.push(new NumberSequenceKeypoint(t, math.clamp(1 - item.alpha * opacity, 0, 1)));
	}

	// CSS 180deg (top->bottom) = Roblox 90deg; CSS 90deg (left->right) = Roblox 0deg.
	const rotation = ((cssDeg - 90) % 360 + 360) % 360;
	return {
		color: new ColorSequence(colorPoints),
		transparency: new NumberSequence(alphaPoints),
		rotation,
		extent: size !== undefined && line !== undefined && slanted ? line / math.min(size.X / across, size.Y / down) : 1,
		fit: size === undefined && (slanted || inPixels) ? (known) => parseLinearGradient(value, currentColor, opacity, ctx, known)! : undefined,
	};
}

export interface OutlineSpec {
	width: number;
	color: Rgba;
	offset: number;
}

export function parseOutline(c: Computed, ctx: LenContext, currentColor?: Rgba): OutlineSpec | undefined {
	const shorthand = c.props.get("outline");
	let width = 0;
	let style = c.props.get("outline-style") ?? "none";
	let color = parseColor(c.props.get("outline-color") ?? "", currentColor);

	if (shorthand !== undefined) {
		const low = trim(shorthand).lower();
		if (low === "none" || low === "0") return undefined;
		for (const tok of splitTop(shorthand, " ")) {
			const t = tok.lower();
			if (t === "solid" || t === "dashed" || t === "dotted" || t === "auto" || t === "double") {
				style = t;
			} else if (t === "none" || t === "hidden") {
				style = "none";
			} else if (t === "thin" || t === "medium" || t === "thick") {
				width = t === "thin" ? 1 : t === "medium" ? 2 : 3;
			} else {
				const len = parseLength(tok, ctx);
				if (len !== undefined) width = len.px;
				else {
					const parsed = parseColor(tok, currentColor);
					if (parsed !== undefined) color = parsed;
				}
			}
		}
	}

	const wProp = c.props.get("outline-width");
	if (wProp !== undefined) {
		const len = parseLength(wProp, ctx);
		if (len !== undefined) width = len.px;
	}
	if (style === "none" || style === "hidden" || width <= 0) return undefined;
	const resolvedColor = color ?? currentColor ?? [new Color3(0.5, 0.5, 0.5), 0.5];
	if (resolvedColor[1] <= 0) return undefined;
	const offsetLen = parseLength(c.props.get("outline-offset") ?? "0", ctx);
	return { width, color: resolvedColor, offset: offsetLen?.px ?? 0 };
}

// ---------------------------------------------------------------- AbsoluteLayer (auto-size safe)

const SIDES = ["top", "right", "bottom", "left"] as const;

export interface AbsoluteLayerProps {
	host: GuiObject | undefined;
	/** The layer is a child of the host. Otherwise it sits next to it. */
	inside: boolean;
	autoX: boolean;
	autoY: boolean;
	scale: number;
	inset: number[];
	uniform: boolean;
	sideWidths: number[];
	sideColors: Array<Rgba | undefined>;
	opacity: number;
	setLayer: (frame: Frame | undefined) => void;
	/** Drop shadows (rendered only when !autoX && !autoY so AutomaticSize never feeds back). */
	drops?: ShadowSpec[];
	/** Inset hairline highlights (e.g. inset 0 1px 0 rgba(255,255,255,0.06)). */
	insets?: ShadowSpec[];
	/** Optional 9-slice soft Gaussian shadow PNG asset ID (resolved via getcustomasset). */
	shadowAsset?: string;
	cornerRadius?: UDim;
	/** Per-corner square masks when a box has mixed corners (e.g. border-radius: 12px 0 0 12px). */
	cornerRadii?: CornerRadii;
	/** Fill color used to square off unrounded corners when cornerRadii.uniform is false. */
	fillColor?: Rgba;
	/** ZIndex for the absolute layer (defaults to 2; 0 puts connector pseudos behind sibling content). */
	zIndex?: number;
	/** Set when the layer sits beside a group and has to fade with it. */
	fade?: PartMotion;
}

/** The size of an automatic host in CSS pixels. */
function useMeasured(host: GuiObject | undefined, active: boolean, inside: boolean, scale: number): Vector2 {
	const [measured, setMeasured] = useState<Vector2>(new Vector2(0, 0));
	useEffect(() => {
		if (!active || host === undefined) return;
		const read = () => {
			const s = unscaledSize(host, inside ? host : host.Parent, scale);
			setMeasured((prev) => (math.abs(prev.X - s.X) < 0.5 && math.abs(prev.Y - s.Y) < 0.5 ? prev : s));
		};
		read();
		const conn = host.GetPropertyChangedSignal("AbsoluteSize").Connect(read);
		return () => conn.Disconnect();
	}, [active, host, inside, scale]);
	return measured;
}

/** How a part beside or inside an element plays the element's transitions and keyframes. */
export type PartMotion = Pick<Parameters<typeof AnimatedPart>[0], "values" | "transitions" | "initial" | "run">;

/** Room around a fading layer for children that stick out, because a group clips at its edge. */
const BLEED = 24;

/** Holds absolute boxes that belong behind the content, on top of the background when that is drawn here. */
export function UnderLayer({
	host,
	auto,
	inside,
	scale,
	setLayer,
	clips,
	motion,
	radius,
}: {
	host: GuiObject | undefined;
	/** The host sizes itself to its content. */
	auto: boolean;
	inside: boolean;
	scale: number;
	setLayer: (frame: Frame | undefined) => void;
	clips: boolean;
	/** The element's background and how it moves, when the layer sits next to the element instead of in it. */
	motion?: PartMotion;
	radius?: UDim;
}) {
	const measured = useMeasured(host, auto, inside, scale);
	const paint = motion?.values;
	const values = {
		Size: auto ? UDim2.fromOffset(math.round(measured.X), math.round(measured.Y)) : UDim2.fromScale(1, 1),
		BackgroundColor3: paint?.BackgroundColor3 ?? new Color3(),
		BackgroundTransparency: paint?.BackgroundTransparency ?? 1,
		GroupTransparency: paint?.GroupTransparency,
		BorderSizePixel: 0,
		ClipsDescendants: clips,
		ZIndex: 0,
	};
	return (
		<AnimatedPart className={paint?.GroupTransparency !== undefined ? "CanvasGroup" : "Frame"} {...motion} values={values}>
			{radius !== undefined ? <uicorner CornerRadius={radius} /> : undefined}
			<frame key="under-layer" BackgroundTransparency={1} Size={UDim2.fromScale(1, 1)} ref={setLayer} />
		</AnimatedPart>
	);
}

/**
 * Renders the absolute positioning layer, one-sided borders, and drop shadows.
 * - When !autoX && !autoY: mounts inside host with Scale(1, 1) + inset compensation, plus drop shadows.
 * - When autoX || autoY: mounts as a SIBLING of host in a wrapper frame, sized strictly to host.AbsoluteSize / scale
 *   at Position (0, 0) in pure offset pixels — mathematically impossible to feed back into AutomaticSize.
 */
export function AbsoluteLayer({
	host,
	inside,
	autoX,
	autoY,
	scale,
	inset,
	uniform,
	sideWidths,
	sideColors,
	opacity,
	setLayer,
	drops,
	insets,
	shadowAsset,
	cornerRadius,
	cornerRadii,
	fillColor,
	zIndex = 2,
	fade,
}: AbsoluteLayerProps) {
	const autoAny = autoX || autoY;
	const measured = useMeasured(host, autoAny, inside, scale);

	const wPx = math.round(measured.X);
	const hPx = math.round(measured.Y);
	const hasInset = inset[0] + inset[1] + inset[2] + inset[3] > 0;
	// When mounted inside a padded auto-sized TextButton (e.g. .dropdown-check), clamp Size to the inner padded area
	// and shift X left by -inset[3] so AbsoluteLayer never exceeds host's inner bounds (zero AutomaticSize feedback).
	const layerSize = autoAny
		? hasInset
			? UDim2.fromOffset(math.max(wPx - inset[1] - inset[3], 0), math.max(hPx - inset[0] - inset[2], 0))
			: UDim2.fromOffset(wPx, hPx)
		: new UDim2(1, inset[1] + inset[3], 1, inset[0] + inset[2]);
	const layerPos = autoAny
		? hasInset
			? UDim2.fromOffset(-inset[3], 0)
			: UDim2.fromOffset(0, 0)
		: UDim2.fromOffset(-inset[3], -inset[0]);

	const lines: React.Element[] = [];
	if (!uniform && (!autoAny || (layerSize.X.Offset > 0 && layerSize.Y.Offset > 0))) {
		SIDES.forEach((side, i) => {
			const bw = sideWidths[i];
			const color = sideColors[i];
			if (bw <= 0 || color === undefined || color[1] <= 0) return;
			const horizontal = side === "top" || side === "bottom";
			const right = side === "right" ? 1 : 0;
			const bottom = side === "bottom" ? 1 : 0;
			// A line thinner than one screen pixel can round away. An offset cannot hold the fraction it needs, but a scale can.
			const thickness = math.max(math.round(bw), 1);
			const grow = math.max(1 / (scale * thickness), 1);
			const long = (autoAny ? (horizontal ? wPx / layerSize.X.Offset : hPx / layerSize.Y.Offset) : 1) / grow;
			lines.push(
				<frame
					key={`border-${side}`}
					BackgroundColor3={color[0]}
					BackgroundTransparency={1 - color[1] * opacity}
					BorderSizePixel={0}
					AnchorPoint={new Vector2(right, bottom)}
					Position={autoAny ? UDim2.fromOffset(right * wPx, bottom * hPx) : UDim2.fromScale(right, bottom)}
					Size={horizontal ? new UDim2(long, 0, 0, thickness) : new UDim2(0, thickness, long, 0)}
				>
					{grow > 1 ? <uiscale Scale={grow} /> : undefined}
				</frame>,
			);
		});
	}

	// Inset hairline highlights (e.g. inset 0 1px 0 rgba(255,255,255,0.06) specular rim on dark cards).
	if (insets !== undefined && insets.size() > 0 && (!autoAny || (wPx > 0 && hPx > 0))) {
		const innerW = hasInset ? math.max(wPx - inset[1] - inset[3], 0) : wPx;
		const innerH = hasInset ? math.max(hPx - inset[0] - inset[2], 0) : hPx;
		insets.forEach((s, idx) => {
			const alpha = math.clamp(s.color[1] * opacity, 0, 1);
			if (alpha <= 0) return;
			const thick = math.max(1, math.round(math.max(math.abs(s.y), math.abs(s.x), s.spread)));
			if (s.y > 0) {
				lines.push(
					<frame
						key={`inset-top-${idx}`}
						BackgroundColor3={s.color[0]}
						BackgroundTransparency={1 - alpha}
						BorderSizePixel={0}
						Position={UDim2.fromOffset(0, 0)}
						Size={autoAny ? UDim2.fromOffset(innerW, thick) : new UDim2(1, 0, 0, thick)}
					/>,
				);
			} else if (s.y < 0) {
				lines.push(
					<frame
						key={`inset-bottom-${idx}`}
						BackgroundColor3={s.color[0]}
						BackgroundTransparency={1 - alpha}
						BorderSizePixel={0}
						Position={autoAny ? UDim2.fromOffset(0, math.max(innerH - thick, 0)) : new UDim2(0, 0, 1, -thick)}
						Size={autoAny ? UDim2.fromOffset(innerW, thick) : new UDim2(1, 0, 0, thick)}
					/>,
				);
			} else if (s.x > 0) {
				lines.push(
					<frame
						key={`inset-left-${idx}`}
						BackgroundColor3={s.color[0]}
						BackgroundTransparency={1 - alpha}
						BorderSizePixel={0}
						Position={UDim2.fromOffset(0, 0)}
						Size={autoAny ? UDim2.fromOffset(thick, innerH) : new UDim2(0, thick, 1, 0)}
					/>,
				);
			} else if (s.x < 0) {
				lines.push(
					<frame
						key={`inset-right-${idx}`}
						BackgroundColor3={s.color[0]}
						BackgroundTransparency={1 - alpha}
						BorderSizePixel={0}
						Position={autoAny ? UDim2.fromOffset(math.max(innerW - thick, 0), 0) : new UDim2(1, -thick, 0, 0)}
						Size={autoAny ? UDim2.fromOffset(thick, innerH) : new UDim2(0, thick, 1, 0)}
					/>,
				);
			}
		});
	}

	// Per-corner square masks when a box mixes rounded & square corners (e.g. border-radius: 12px 0 0 12px).
	const cornerPatches: React.Element[] = [];
	if (
		cornerRadii !== undefined &&
		!cornerRadii.uniform &&
		cornerRadii.maxPx > 0 &&
		!cornerRadii.isPill &&
		fillColor !== undefined &&
		fillColor[1] > 0 &&
		(!autoAny || (wPx > 0 && hPx > 0))
	) {
		const patchSize = math.min(math.ceil(cornerRadii.maxPx), 24);
		const trans = 1 - fillColor[1] * opacity;
		const positions: Array<[string, UDim2]> = [
			["tl", UDim2.fromOffset(0, 0)],
			["tr", autoAny ? UDim2.fromOffset(math.max(wPx - patchSize, 0), 0) : new UDim2(1, -patchSize, 0, 0)],
			[
				"br",
				autoAny
					? UDim2.fromOffset(math.max(wPx - patchSize, 0), math.max(hPx - patchSize, 0))
					: new UDim2(1, -patchSize, 1, -patchSize),
			],
			["bl", autoAny ? UDim2.fromOffset(0, math.max(hPx - patchSize, 0)) : new UDim2(0, 0, 1, -patchSize)],
		];
		for (let i = 0; i < 4; i++) {
			if (cornerRadii.corners[i] === 0) {
				const [tag, pos] = positions[i];
				cornerPatches.push(
					<frame
						key={`corner-mask-${tag}`}
						BackgroundColor3={fillColor[0]}
						BackgroundTransparency={trans}
						BorderSizePixel={0}
						Position={pos}
						Size={UDim2.fromOffset(patchSize, patchSize)}
						ZIndex={0}
					/>,
				);
			}
		}
	}

	// Soft drop shadows: prefer 9-slice Gaussian PNG when available, else smooth layered frames (!autoAny only).
	const shadowNodes: React.Element[] = [];
	if (!autoAny && drops !== undefined && drops.size() > 0) {
		drops.forEach((s, idx) => {
			if (shadowAsset !== undefined && shadowAsset !== "" && s.blur >= 4) {
				const pad = math.max(s.blur * 1.15 + s.spread, 8);
				shadowNodes.push(
					<imagelabel
						key={`shadow9-${idx}`}
						Image={shadowAsset}
						ImageColor3={s.color[0]}
						ImageTransparency={math.clamp(1 - s.color[1] * opacity, 0, 1)}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						ScaleType={Enum.ScaleType.Slice}
						SliceCenter={new Rect(36, 36, 92, 92)}
						Position={UDim2.fromOffset(s.x - pad, s.y - pad)}
						Size={new UDim2(1, pad * 2, 1, pad * 2)}
						ZIndex={0}
					/>,
				);
				return;
			}
			const steps = s.blur > 6 ? 3 : s.blur > 2 ? 2 : 1;
			for (let step = 1; step <= steps; step++) {
				const expand = s.spread + (s.blur * step) / (steps + 0.4);
				const alpha = (s.color[1] * opacity) / (steps === 1 ? 1 : step === 1 ? 1.8 : step === 2 ? 3.2 : 5.5);
				const radius =
					cornerRadius !== undefined
						? new UDim(cornerRadius.Scale, math.max(cornerRadius.Offset + expand * 0.5, 0))
						: undefined;
				shadowNodes.push(
					<frame
						key={`shadow-${idx}-${step}`}
						BackgroundColor3={s.color[0]}
						BackgroundTransparency={math.clamp(1 - alpha, 0, 1)}
						BorderSizePixel={0}
						Position={UDim2.fromOffset(s.x - expand, s.y - expand)}
						Size={new UDim2(1, expand * 2, 1, expand * 2)}
						ZIndex={0}
					>
						{radius !== undefined ? <uicorner CornerRadius={radius} /> : undefined}
					</frame>,
				);
			}
		});
	}

	return (
		<>
			{shadowNodes.size() > 0 || cornerPatches.size() > 0 ? (
				<frame key="shadow-layer" BackgroundTransparency={1} Position={layerPos} Size={layerSize} ZIndex={0}>
					{shadowNodes}
					{cornerPatches}
				</frame>
			) : undefined}
			{fade !== undefined ? (
				// The outer frame keeps the room for overhang out of an automatic size.
				<frame key="fading-layer" BackgroundTransparency={1} Position={layerPos} Size={layerSize} ZIndex={zIndex}>
					<AnimatedPart
						className="CanvasGroup"
						{...fade}
						values={{
							...fade.values,
							BackgroundTransparency: 1,
							Position: UDim2.fromOffset(-BLEED, -BLEED),
							Size: new UDim2(1, BLEED * 2, 1, BLEED * 2),
						}}
					>
						<frame key="absolute-layer" BackgroundTransparency={1} Position={UDim2.fromOffset(BLEED, BLEED)} Size={new UDim2(1, -BLEED * 2, 1, -BLEED * 2)} ref={setLayer}>
							{lines}
						</frame>
					</AnimatedPart>
				</frame>
			) : (
				<frame key="absolute-layer" BackgroundTransparency={1} Position={layerPos} Size={layerSize} ZIndex={zIndex} ref={setLayer}>
					{lines}
				</frame>
			)}
		</>
	);
}

// ---------------------------------------------------------------- position: sticky

/**
 * Keeps a `position: sticky` element pinned to its `top` offset while its ancestor ScrollingFrame scrolls.
 * shortcut: supports vertical sticky (`top`) inside the nearest ScrollingFrame; horizontal sticky is not tracked.
 */
export function useSticky(host: GuiObject | undefined, active: boolean, topPx: number, scale = 1) {
	useEffect(() => {
		if (!active || host === undefined) return;
		const scroller = host.FindFirstAncestorWhichIsA("ScrollingFrame");
		if (scroller === undefined) return;
		const baseY = (host.AbsolutePosition.Y - scroller.AbsolutePosition.Y) / scale + scroller.CanvasPosition.Y;
		const update = () => {
			const scrollY = scroller.CanvasPosition.Y;
			const delta = math.max(scrollY + topPx - baseY, 0);
			host.Position = UDim2.fromOffset(0, delta);
		};
		update();
		const conn = scroller.GetPropertyChangedSignal("CanvasPosition").Connect(update);
		return () => {
			conn.Disconnect();
			host.Position = UDim2.fromOffset(0, 0);
		};
	}, [host, active, topPx, scale]);
}
