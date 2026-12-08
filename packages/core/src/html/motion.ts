// CSS motion on Roblox tweens: transition, @starting-style entry, @keyframes animation and transform.
import { useEffect, useRef } from "@rbxts/react";
import { TweenService } from "@rbxts/services";
import type { Computed } from "../css/cascade";
import { parseLength, splitTop, trim, type Len, type LenContext } from "../css/values";

/** Each animatable Roblox property and the CSS properties that drive it. */
const SOURCES: Record<string, string[]> = {
	BackgroundColor3: ["background-color", "background"],
	BackgroundTransparency: ["background-color", "background", "opacity"],
	TextColor3: ["color"],
	TextTransparency: ["color", "opacity"],
	ImageTransparency: ["opacity"],
	GroupTransparency: ["opacity"],
	Size: ["width", "height"],
	Position: ["left", "top", "right", "bottom", "inset", "transform", "translate"],
	AnchorPoint: ["left", "top", "right", "bottom", "inset", "transform", "translate"],
	Rotation: ["transform", "rotate"],
	// UIScale and UIStroke
	Scale: ["transform", "scale"],
	Color: ["border-color", "border"],
	Transparency: ["border-color", "border", "opacity"],
	Thickness: ["border-width", "border"],
};

export type Transitions = Map<string, TweenInfo>;

function seconds(token: string): number | undefined {
	const [ms] = token.match("^(%-?%d*%.?%d+)ms$");
	if (ms !== undefined) return tonumber(ms)! / 1000;
	const [s] = token.match("^(%-?%d*%.?%d+)s$");
	return s !== undefined ? tonumber(s) : undefined;
}

/** CSS timing function to the closest Roblox easing. */
function easing(timing: string): LuaTuple<[Enum.EasingStyle, Enum.EasingDirection]> {
	switch (timing) {
		case "linear":
			return $tuple(Enum.EasingStyle.Linear, Enum.EasingDirection.In);
		case "ease-in":
			return $tuple(Enum.EasingStyle.Quad, Enum.EasingDirection.In);
		case "ease-in-out":
			return $tuple(Enum.EasingStyle.Quad, Enum.EasingDirection.InOut);
		case "ease":
		case "ease-out":
			return $tuple(Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
	}
	const [args] = timing.match("^cubic%-bezier%((.*)%)$");
	if (args !== undefined) {
		// shortcut: a bezier is matched to an easing family by its control points, not traced exactly.
		const [x1, y1, x2, y2] = splitTop(args as string, ",").map((v) => tonumber(trim(v)) ?? 0);
		if (y1 > 1 || y2 > 1) return $tuple(Enum.EasingStyle.Back, Enum.EasingDirection.Out);
		const slowStart = x1 >= 0.3;
		const slowEnd = x2 <= 0.5;
		const direction =
			slowStart && slowEnd ? Enum.EasingDirection.InOut : slowStart ? Enum.EasingDirection.In : Enum.EasingDirection.Out;
		return $tuple(x1 === 0 && x2 <= 0.3 ? Enum.EasingStyle.Quint : Enum.EasingStyle.Cubic, direction);
	}
	return $tuple(Enum.EasingStyle.Quad, Enum.EasingDirection.Out);
}

function isTiming(token: string) {
	return token === "linear" || token.sub(1, 4) === "ease" || token.sub(1, 13) === "cubic-bezier(" || token.sub(1, 5) === "steps";
}

const TRANSITION_CACHE_LIMIT = 1024;
const transitionCache = new Map<string, Transitions | false>();
let transitionCacheSize = 0;

/** The element's `transition` as CSS property -> tween. Undefined when nothing transitions. */
export function readTransitions(c: Computed): Transitions | undefined {
	const p = c.props;
	const shorthand = p.get("transition");
	const list = p.get("transition-property");
	if (shorthand === undefined && list === undefined) return undefined;
	const key = `${shorthand}|${list}|${p.get("transition-duration")}|${p.get("transition-timing-function")}|${p.get("transition-delay")}`;
	const cached = transitionCache.get(key);
	if (cached !== undefined) return cached === false ? undefined : cached;
	const parsed = parseTransitions(c);
	// shortcut: the cache is dropped whole when full instead of evicting least-recently-used entries.
	if (transitionCacheSize >= TRANSITION_CACHE_LIMIT) {
		transitionCache.clear();
		transitionCacheSize = 0;
	}
	transitionCache.set(key, parsed ?? false);
	transitionCacheSize++;
	return parsed;
}

function parseTransitions(c: Computed): Transitions | undefined {
	const out: Transitions = new Map();
	const add = (property: string, duration: number, timing: string, delay: number) => {
		if (duration <= 0 || property === "none") return;
		const [style, direction] = easing(timing);
		out.set(property, new TweenInfo(duration, style, direction, 0, false, math.max(delay, 0)));
	};
	const list = c.props.get("transition-property");
	if (list !== undefined) {
		const durations = splitTop(c.props.get("transition-duration") ?? "0s", ",");
		const timings = splitTop(c.props.get("transition-timing-function") ?? "ease", ",");
		const delays = splitTop(c.props.get("transition-delay") ?? "0s", ",");
		splitTop(list.lower(), ",").forEach((property, i) => {
			const pick = (values: string[]) => trim(values[i % values.size()]);
			add(trim(property), seconds(pick(durations)) ?? 0, pick(timings), seconds(pick(delays)) ?? 0);
		});
	} else {
		const shorthand = c.props.get("transition");
		if (shorthand === undefined) return undefined;
		for (const item of splitTop(shorthand.lower(), ",")) {
			let property = "all";
			let timing = "ease";
			const times: number[] = [];
			for (const token of splitTop(trim(item), " ")) {
				const t = seconds(token);
				if (t !== undefined) times.push(t);
				else if (isTiming(token)) timing = token;
				else property = token;
			}
			add(property, times[0] ?? 0, timing, times[1] ?? 0);
		}
	}
	return out.size() > 0 ? out : undefined;
}

function tweenFor(robloxProp: string, transitions: Transitions): TweenInfo | undefined {
	for (const source of SOURCES[robloxProp] ?? []) {
		const info = transitions.get(source);
		if (info !== undefined) return info;
	}
	return transitions.get("all");
}

/** Whether any transition targets UIStroke properties (border, border-color, border-width, opacity, or all). */
export function transitionsStroke(transitions: Transitions | undefined): boolean {
	if (transitions === undefined) return false;
	return (
		transitions.has("all") ||
		transitions.has("border") ||
		transitions.has("border-color") ||
		transitions.has("border-width") ||
		transitions.has("opacity")
	);
}

/**
 * Animates an instance's properties instead of letting React set them. Once an element has transitions, React
 * keeps getting the first values it saw (so it never touches them again) and changes are tweened here.
 * `initial` (from @starting-style) replaces those first values, so the element transitions in from them.
 * `owned` properties are left alone: a running @keyframes animation drives them.
 */
export function useAnimated(
	host: Instance | undefined,
	props: Record<string, unknown>,
	transitions: Transitions | undefined,
	identity: string,
	initial?: Record<string, unknown>,
	owned?: ReadonlySet<string>,
) {
	const memo = useRef<{ identity?: string; frozen?: Map<string, unknown>; applied: Map<string, unknown>; activeTweens: Tween[] }>({
		applied: new Map(),
		activeTweens: [],
	}).current;
	const identityChanged = memo.identity !== identity;
	if (identityChanged) {
		// Different Roblox class, HTML tag, or sizing mode means we reset frozen values and cancel stale tweens.
		for (const tw of memo.activeTweens) tw.Cancel();
		memo.activeTweens = [];
		memo.identity = identity;
		memo.frozen = undefined;
		memo.applied = new Map();
	}

	const hasAnyMotion = transitions !== undefined || initial !== undefined || owned !== undefined;
	let changes: Array<[string, unknown]> | undefined;

	if (!hasAnyMotion) {
		// When an element no longer has transitions/keyframes, unfreeze immediately and sync host to React's real props.
		if (memo.frozen !== undefined) {
			for (const tw of memo.activeTweens) tw.Cancel();
			memo.activeTweens = [];
			for (const [key] of memo.frozen) {
				const target = props[key];
				if (target !== undefined) {
					if (changes === undefined) changes = [];
					changes.push([key, target]);
				}
			}
			memo.frozen = undefined;
			memo.applied = new Map();
		}
	} else {
		if (memo.frozen === undefined) memo.frozen = new Map();
		const frozen = memo.frozen;
		for (const [key, target] of pairs(props)) {
			if (!typeIs(key, "string") || SOURCES[key] === undefined) continue;
			// Only freeze properties that are actually driven by transitions, @starting-style, or @keyframes;
			// never hijack unrelated layout properties like Size when only background-color transitions.
			const driven =
				(transitions !== undefined && tweenFor(key, transitions) !== undefined) ||
				(initial !== undefined && initial[key] !== undefined) ||
				(owned !== undefined && owned.has(key));
			if (!driven) {
				if (frozen.has(key)) {
					frozen.delete(key);
					memo.applied.delete(key);
					if (changes === undefined) changes = [];
					changes.push([key, target]);
				}
				continue;
			}
			if (!frozen.has(key)) {
				const first = initial?.[key] ?? target;
				frozen.set(key, first);
				memo.applied.set(key, first);
			}
			props[key] = frozen.get(key);
			if (target !== memo.applied.get(key)) {
				if (changes === undefined) changes = [];
				changes.push([key, target]);
			}
		}
	}

	useEffect(() => {
		if (host === undefined || changes === undefined) return;
		const groups = new Map<TweenInfo, Record<string, unknown>>();
		for (const [key, target] of changes) {
			if (memo.frozen !== undefined && memo.frozen.has(key)) memo.applied.set(key, target);
			if (owned?.has(key)) continue;
			const info = transitions !== undefined ? tweenFor(key, transitions) : undefined;
			// Snap large Position jumps (e.g. popover opening at anchor from (0,0) or relocating) instead of flying across the screen.
			let snap = info === undefined;
			if (!snap && key === "Position" && typeIs(target, "UDim2")) {
				const prev = (host as unknown as Record<string, unknown>).Position;
				if (typeIs(prev, "UDim2")) {
					const dx = math.abs(target.X.Offset - prev.X.Offset);
					const dy = math.abs(target.Y.Offset - prev.Y.Offset);
					const fromOrigin = prev.X.Scale === 0 && prev.X.Offset === 0 && prev.Y.Scale === 0 && prev.Y.Offset === 0;
					if (fromOrigin || dx > 64 || dy > 64) snap = true;
				}
			}
			if (snap) {
				(host as unknown as Record<string, unknown>)[key] = target;
				continue;
			}
			let goals = groups.get(info!);
			if (goals === undefined) {
				goals = {};
				groups.set(info!, goals);
			}
			goals[key] = target;
		}
		const played: Tween[] = [];
		for (const [info, goals] of groups) {
			const tw = TweenService.Create(host, info, goals as never);
			played.push(tw);
			tw.Play();
		}
		if (played.size() > 0) memo.activeTweens = played;
	});
}

// ---------------------------------------------------------------- @keyframes

export interface KeyframeRun {
	/** Instance properties at each stop, offsets 0 to 1. */
	frames: Array<{ offset: number; props: Record<string, unknown> }>;
	duration: number;
	delay: number;
	iterations: number;
	alternate: boolean;
	style: Enum.EasingStyle;
	direction: Enum.EasingDirection;
	/** Changes when the animation itself changes, to restart it. */
	signature: string;
}

export interface AnimationSpec {
	name: string;
	duration: number;
	delay: number;
	iterations: number;
	alternate: boolean;
	timing: string;
}

/** Reads `animation` (or its longhands). Only the first animation in a list runs. */
export function readAnimation(c: Computed): AnimationSpec | undefined {
	const shorthand = c.props.get("animation");
	const spec: AnimationSpec = { name: "none", duration: 0, delay: 0, iterations: 1, alternate: false, timing: "ease" };
	if (shorthand !== undefined) {
		const times: number[] = [];
		for (const token of splitTop(trim(splitTop(shorthand, ",")[0] ?? ""), " ")) {
			const t = seconds(token.lower());
			if (t !== undefined) times.push(t);
			else if (isTiming(token.lower())) spec.timing = token.lower();
			else if (token === "infinite") spec.iterations = math.huge;
			else if (tonumber(token) !== undefined) spec.iterations = tonumber(token)!;
			else if (token === "alternate" || token === "alternate-reverse") spec.alternate = true;
			else if (!["normal", "reverse", "forwards", "backwards", "both", "none", "running", "paused"].includes(token))
				spec.name = token;
		}
		spec.duration = times[0] ?? 0;
		spec.delay = times[1] ?? 0;
	}
	const get = (name: string) => {
		const v = c.props.get(name);
		return v !== undefined ? trim(splitTop(v, ",")[0] ?? "") : undefined;
	};
	spec.name = get("animation-name") ?? spec.name;
	spec.duration = seconds(get("animation-duration") ?? "") ?? spec.duration;
	spec.delay = seconds(get("animation-delay") ?? "") ?? spec.delay;
	spec.timing = get("animation-timing-function") ?? spec.timing;
	const count = get("animation-iteration-count");
	if (count !== undefined) spec.iterations = count === "infinite" ? math.huge : (tonumber(count) ?? 1);
	const direction = get("animation-direction");
	if (direction !== undefined) spec.alternate = direction.sub(1, 9) === "alternate";
	return spec.name !== "none" && spec.duration > 0 ? spec : undefined;
}

export function keyframeRun(spec: AnimationSpec, frames: KeyframeRun["frames"]): KeyframeRun {
	const [style, direction] = easing(spec.timing);
	return {
		frames,
		duration: spec.duration,
		delay: spec.delay,
		iterations: spec.iterations,
		alternate: spec.alternate,
		style,
		direction,
		signature: `${spec.name}|${spec.duration}|${spec.delay}|${spec.iterations}|${spec.alternate}|${spec.timing}`,
	};
}

/** Plays a keyframe animation on an instance until it ends, changes, or the element goes away. */
export function useKeyframes(host: Instance | undefined, run: KeyframeRun | undefined) {
	const latest = useRef(run);
	latest.current = run;
	useEffect(() => {
		if (host === undefined || run === undefined || run.frames.size() < 2) return;
		let alive = true;
		let tween: Tween | undefined;
		const apply = (props: Record<string, unknown>) => {
			for (const [key, value] of pairs(props)) (host as unknown as Record<string, unknown>)[key as string] = value;
		};
		task.spawn(() => {
			if (run.delay > 0) task.wait(run.delay);
			let forward = true;
			for (let i = 0; alive && i < run.iterations; i++) {
				const frames = latest.current?.frames ?? run.frames;
				const order = forward ? frames : frames.map((_, j) => frames[frames.size() - 1 - j]);
				apply(order[0].props);
				for (let k = 1; alive && k < order.size(); k++) {
					const span = math.abs(order[k].offset - order[k - 1].offset) * run.duration;
					if (span <= 0) {
						apply(order[k].props);
						continue;
					}
					tween = TweenService.Create(host, new TweenInfo(span, run.style, run.direction), order[k].props as never);
					tween.Play();
					tween.Completed.Wait();
				}
				if (run.alternate) forward = !forward;
			}
		});
		return () => {
			alive = false;
			tween?.Cancel();
		};
	}, [host, run?.signature]);
}

// ---------------------------------------------------------------- transform

export interface Transform {
	x: Len;
	y: Len;
	scale: number;
	/** degrees */
	rotate: number;
}

const ZERO: Len = { px: 0, pct: 0 };

function angle(text: string): number {
	const v = trim(text).lower();
	const [n, unit] = v.match("^(%-?%d*%.?%d+)(%a*)$") as LuaTuple<[string?, string?]>;
	const value = tonumber(n) ?? 0;
	if (unit === "turn") return value * 360;
	if (unit === "rad") return math.deg(value);
	if (unit === "grad") return value * 0.9;
	return value;
}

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
	return t;
}
