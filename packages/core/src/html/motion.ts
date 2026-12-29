// CSS motion on Roblox tweens: transition, @starting-style entry, and @keyframes animation.
import { useEffect, useRef, useState } from "@rbxts/react";
import { TweenService } from "@rbxts/services";
import type { Computed } from "../css/cascade";
import { splitTop, trim } from "../css/values";

/** Each animatable Roblox property and the CSS properties that drive it. */
const FLOW_MOVES = ["transform", "translate", "left", "top", "right", "bottom", "inset"];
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
	// UIPadding moves an element inside a row or column.
	PaddingTop: FLOW_MOVES,
	PaddingRight: FLOW_MOVES,
	PaddingBottom: FLOW_MOVES,
	PaddingLeft: FLOW_MOVES,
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
		// A longhand after the shorthand replaces that part of it.
		const [ownDuration, ownTiming, ownDelay] = ["duration", "timing-function", "delay"].map((part) => c.props.get(`transition-${part}`));
		for (const item of splitTop(shorthand.lower(), ",")) {
			let property = "all";
			let timing = "ease";
			let discrete = false;
			const times: number[] = [];
			for (const token of splitTop(trim(item), " ")) {
				const t = seconds(token);
				if (t !== undefined) times.push(t);
				else if (isTiming(token)) timing = token;
				else if (token === "allow-discrete") discrete = true;
				else property = token;
			}
			if (property !== "display" || discrete) {
				const duration = ownDuration !== undefined ? seconds(trim(ownDuration)) : times[0];
				const delay = ownDelay !== undefined ? seconds(trim(ownDelay)) : times[1];
				add(property, duration ?? 0, ownTiming !== undefined ? trim(ownTiming) : timing, delay ?? 0);
			}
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

/** The color that a fully clear value keeps. CSS fades "transparent" without passing through black. */
const COLOR_OF: Record<string, string> = {
	BackgroundTransparency: "BackgroundColor3",
	TextTransparency: "TextColor3",
	Transparency: "Color",
};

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

export interface Recentred {
	position: UDim2;
	anchor: Vector2;
}

const NOT_RECENTRED: Recentred = { position: new UDim2(), anchor: Vector2.zero };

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
	/** Position without its transform. While this stays the same, a move of any length plays. */
	still?: UDim2,
	/** The part of Position and AnchorPoint that only keeps the anchor in the middle. It follows the size at once. */
	recentred: Recentred = NOT_RECENTRED,
) {
	const memo = useRef<{
		identity?: string;
		frozen?: Map<string, unknown>;
		applied: Map<string, unknown>;
		/** The running tween of each property, so a direct change can stop exactly that one. */
		tweens: Map<string, Tween>;
		owned?: ReadonlySet<string>;
		still?: UDim2;
		recentred: Recentred;
		/** What the last render showed, for a transition that starts together with the change it plays. */
		shown?: Record<string, unknown>;
		/** Colors that a fade to clear passed over, for when it shows again. */
		owed: Map<string, unknown>;
	}>({
		recentred,
		owed: new Map(),
		applied: new Map(),
		tweens: new Map(),
	}).current;
	const identityChanged = memo.identity !== identity;
	if (identityChanged) {
		// Different Roblox class, HTML tag, or sizing mode means we reset frozen values and cancel stale tweens.
		for (const [, tween] of memo.tweens) tween.Cancel();
		memo.tweens.clear();
		memo.identity = identity;
		memo.frozen = undefined;
		memo.applied = new Map();
		memo.shown = undefined;
	}

	// A keyframe animation that let go leaves its last values behind.
	if (memo.owned !== undefined) for (const key of memo.owned) if (owned?.has(key) !== true) memo.applied.delete(key);
	memo.owned = owned;

	const hasAnyMotion = transitions !== undefined || initial !== undefined || owned !== undefined;
	let changes: Array<[string, unknown]> | undefined;

	if (!hasAnyMotion) {
		// When an element no longer has transitions/keyframes, unfreeze immediately and sync host to React's real props.
		if (memo.frozen !== undefined) {
			for (const [, tween] of memo.tweens) tween.Cancel();
			memo.tweens.clear();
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
				const first = initial?.[key] ?? memo.shown?.[key] ?? target;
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

	memo.shown = props;

	useEffect(() => {
		const stayed = still !== undefined && still === memo.still;
		memo.still = still;
		const before = memo.recentred;
		memo.recentred = recentred;
		if (host === undefined || changes === undefined) return;
		const live = host as unknown as Record<string, unknown>;
		if (before.position !== recentred.position && memo.frozen?.has("Position") === true) {
			memo.tweens.get("Position")?.Cancel();
			live.Position = (live.Position as UDim2).add(recentred.position.sub(before.position));
		}
		if (before.anchor !== recentred.anchor && memo.frozen?.has("AnchorPoint") === true) {
			memo.tweens.get("AnchorPoint")?.Cancel();
			live.AnchorPoint = (live.AnchorPoint as Vector2).add(recentred.anchor.sub(before.anchor));
		}
		for (const [transparency, color] of pairs(COLOR_OF)) {
			const target = props[transparency] !== undefined ? changes.find(([key]) => key === transparency)?.[1] : undefined;
			let at = changes.findIndex(([key]) => key === color);
			const owed = memo.owed.get(color);
			if (at >= 0 || target !== undefined) memo.owed.delete(color);
			if (target === undefined) continue;
			// Fading out keeps the color it had. Fading in from nothing starts with the new color.
			if (target === 1) {
				if (at < 0) continue;
				memo.owed.set(color, changes[at][1]);
				memo.applied.set(color, changes[at][1]);
				changes.remove(at);
				continue;
			}
			if (at < 0 && owed !== undefined) {
				at = changes.size();
				changes.push([color, owed]);
			}
			if (at >= 0 && live[transparency] === 1) {
				memo.applied.set(color, changes[at][1]);
				memo.tweens.get(color)?.Cancel();
				memo.tweens.delete(color);
				live[color] = changes[at][1];
				changes.remove(at);
			}
		}
		for (const [key, target] of changes) {
			if (memo.frozen !== undefined && memo.frozen.has(key)) memo.applied.set(key, target);
			if (owned?.has(key)) continue;
			const info = transitions !== undefined ? tweenFor(key, transitions) : undefined;
			// Snap large Position jumps (e.g. popover opening at anchor from (0,0) or relocating) instead of flying across the screen.
			let snap = info === undefined;
			if (!snap && !stayed && key === "Position" && typeIs(target, "UDim2")) {
				const prev = (host as unknown as Record<string, unknown>).Position;
				if (typeIs(prev, "UDim2")) {
					const dx = math.abs(target.X.Offset - prev.X.Offset);
					const dy = math.abs(target.Y.Offset - prev.Y.Offset);
					const fromOrigin = prev.X.Scale === 0 && prev.X.Offset === 0 && prev.Y.Scale === 0 && prev.Y.Offset === 0;
					if (fromOrigin || dx > 64 || dy > 64) snap = true;
				}
			}
			if (snap) {
				memo.tweens.get(key)?.Cancel();
				memo.tweens.delete(key);
				live[key] = target;
				continue;
			}
			const tween = TweenService.Create(host, info!, { [key]: target } as never);
			memo.tweens.set(key, tween);
			tween.Play();
		}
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
	/** Show the first stop while the delay runs. */
	early: boolean;
	/** Keep the last stop after the end. */
	holds: boolean;
	/** The element's own values for the animated properties. */
	base: Record<string, unknown>;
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
	early: boolean;
	holds: boolean;
	timing: string;
}

/** Reads `animation` (or its longhands). Only the first animation in a list runs. */
export function readAnimation(c: Computed): AnimationSpec | undefined {
	const shorthand = c.props.get("animation");
	const spec: AnimationSpec = { name: "none", duration: 0, delay: 0, iterations: 1, alternate: false, early: false, holds: false, timing: "ease" };
	if (shorthand !== undefined) {
		const times: number[] = [];
		for (const token of splitTop(trim(splitTop(shorthand, ",")[0] ?? ""), " ")) {
			const t = seconds(token.lower());
			if (t !== undefined) times.push(t);
			else if (isTiming(token.lower())) spec.timing = token.lower();
			else if (token === "infinite") spec.iterations = math.huge;
			else if (tonumber(token) !== undefined) spec.iterations = tonumber(token)!;
			else if (token === "alternate" || token === "alternate-reverse") spec.alternate = true;
			else if (token === "backwards" || token === "both" || token === "forwards") {
				spec.early = token !== "forwards";
				spec.holds = token !== "backwards";
			} else if (!["normal", "reverse", "none", "running", "paused"].includes(token))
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
	const fill = get("animation-fill-mode");
	if (fill !== undefined) {
		spec.early = fill === "backwards" || fill === "both";
		spec.holds = fill === "forwards" || fill === "both";
	}
	return spec.name !== "none" && spec.duration > 0 ? spec : undefined;
}

export function keyframeRun(spec: AnimationSpec, frames: KeyframeRun["frames"], base: Record<string, unknown>): KeyframeRun {
	const [style, direction] = easing(spec.timing);
	return {
		frames,
		duration: spec.duration,
		delay: spec.delay,
		iterations: spec.iterations,
		alternate: spec.alternate,
		early: spec.early,
		holds: spec.holds,
		base,
		style,
		direction,
		signature: `${spec.name}|${spec.duration}|${spec.delay}|${spec.iterations}|${spec.alternate}|${spec.timing}`,
	};
}

export function propertiesOf(run: KeyframeRun): Set<string> {
	const out = new Set<string>();
	for (const [key] of pairs(run.frames[0].props)) out.add(key as string);
	return out;
}

/** What a new element shows in its first frame, so it never flashes its final look before its entry plays. */
export function firstLook(run: KeyframeRun | undefined, initial?: Record<string, unknown>): Record<string, unknown> | undefined {
	if (run === undefined || run.iterations <= 0 || (run.delay > 0 && !run.early)) return initial;
	return { ...initial, ...run.frames[0].props };
}

/**
 * Plays a keyframe animation on an instance until it ends, changes, or the element goes away.
 * Returns true once it has ended and hover, press and other styles may drive its properties again. An animation
 * that holds a last stop unlike the element's own style keeps them.
 */
export function useKeyframes(host: Instance | undefined, run: KeyframeRun | undefined): boolean {
	const latest = useRef(run);
	latest.current = run;
	const [released, setReleased] = useState<string>();
	const finish = (played: KeyframeRun, last: Record<string, unknown>) => {
		const { holds, base } = latest.current ?? played;
		if (holds) for (const [key, value] of pairs(last)) if (base[key as string] !== value) return;
		setReleased(played.signature);
	};
	useEffect(() => {
		setReleased(undefined);
		if (host === undefined || run === undefined || run.frames.size() < 2) return;
		let alive = true;
		let tween: Tween | undefined;
		let done: RBXScriptConnection | undefined;
		const apply = (props: Record<string, unknown>) => {
			for (const [key, value] of pairs(props)) (host as unknown as Record<string, unknown>)[key as string] = value;
		};
		const playFrom = (iteration: number, stop: number, order: KeyframeRun["frames"]) => {
			let k = stop;
			// Stops at the same offset are a jump.
			while (k < order.size() && order[k].offset === order[k - 1].offset) {
				apply(order[k].props);
				k++;
			}
			if (k >= order.size()) {
				if (iteration + 1 < run.iterations) start(iteration + 1);
				else finish(run, order[order.size() - 1].props);
				return;
			}
			const span = math.abs(order[k].offset - order[k - 1].offset) * run.duration;
			tween = TweenService.Create(host, new TweenInfo(span, run.style, run.direction), order[k].props as never);
			tween.Play();
			done = tween.Completed.Once((state) => {
				if (alive && state === Enum.PlaybackState.Completed) playFrom(iteration, k + 1, order);
			});
		};
		const start = (iteration: number) => {
			const frames = latest.current?.frames ?? run.frames;
			const backward = run.alternate && iteration % 2 === 1;
			const order = backward ? frames.map((_, j) => frames[frames.size() - 1 - j]) : frames;
			apply(order[0].props);
			playFrom(iteration, 1, order);
		};
		if (run.delay > 0 && run.early) apply(run.frames[0].props);
		const pending = run.delay > 0 ? task.delay(run.delay, () => start(0)) : undefined;
		if (pending === undefined && run.iterations > 0) start(0);
		return () => {
			alive = false;
			if (pending !== undefined) task.cancel(pending);
			done?.Disconnect();
			tween?.Cancel();
		};
	}, [host, run?.signature]);
	return run !== undefined && released === run.signature;
}
