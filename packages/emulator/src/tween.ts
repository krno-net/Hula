// Play TweenService goals over virtual time with Roblox's easing styles.
import { Color3, Enum, EnumItem, TweenInfo, UDim, UDim2, Vector2, Vector3 } from "./datatypes";
import { RBXScriptSignal, usesVirtualTime } from "./scheduler";
import type { Instance } from "./instances";

export interface MockTween {
	readonly Instance: Instance;
	readonly TweenInfo: TweenInfo;
	PlaybackState: EnumItem;
	readonly Completed: RBXScriptSignal<[EnumItem]>;
	Play(): void;
	Cancel(): void;
	Pause(): void;
}

type Properties = Record<string, unknown>;

const BACK = 1.70158;

function bounce(t: number): number {
	const n = 7.5625, d = 2.75;
	if (t < 1 / d) return n * t * t;
	if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
	if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
	return n * (t -= 2.625 / d) * t + 0.984375;
}

/** Each style as its In curve. Out and InOut are mirrored from it. */
const curves: Record<string, (t: number) => number> = {
	Linear: (t) => t,
	Sine: (t) => 1 - Math.cos((t * Math.PI) / 2),
	Quad: (t) => t ** 2,
	Cubic: (t) => t ** 3,
	Quart: (t) => t ** 4,
	Quint: (t) => t ** 5,
	Exponential: (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)),
	Circular: (t) => 1 - Math.sqrt(1 - t * t),
	Back: (t) => (BACK + 1) * t ** 3 - BACK * t ** 2,
	Bounce: (t) => 1 - bounce(1 - t),
};

// Roblox moves the phase of Elastic with time. Measured against GetValue: devforum.roblox.com/t/2819110
const PERIOD = 0.3;
const wave = (t: number) => Math.sin((t * 2 * Math.PI) / PERIOD);
const elastic: Record<string, (t: number) => number> = {
	In: (t) => -(2 ** (10 * (t - 1))) * wave(t - 1 - ((2 + t) * PERIOD) / 12),
	Out: (t) => 2 ** (-10 * t) * wave(-t - ((3 - t) * PERIOD) / 12) + 1,
	InOut(t) {
		const shift = ((1.5 - Math.abs(t - 0.5)) * PERIOD) / 6;
		const u = 2 * t - 1;
		return t < 0.5 ? (-(2 ** (10 * u)) * wave(u - shift)) / 2 : 1 - (2 ** (-10 * u) * wave(u + shift)) / 2;
	},
};

function backInOut(t: number): number {
	const c = BACK * 1.525;
	const u = 2 * t;
	return t < 0.5 ? (u * u * ((c + 1) * u - c)) / 2 : ((u - 2) ** 2 * ((c + 1) * (u - 2) + c) + 2) / 2;
}

export function ease(progress: number, style: EnumItem, direction: EnumItem): number {
	const t = Math.min(Math.max(progress, 0), 1);
	if (t === 0 || t === 1) return t;
	if (style.Name === "Elastic") return elastic[direction.Name](t);
	if (style.Name === "Back" && direction.Name === "InOut") return backInOut(t);
	const curve = curves[style.Name] ?? curves.Linear;
	if (direction.Name === "In") return curve(t);
	if (direction.Name === "Out") return 1 - curve(1 - t);
	return t < 0.5 ? curve(t * 2) / 2 : 1 - curve(2 - t * 2) / 2;
}

function mix(from: unknown, to: unknown, t: number): unknown {
	const n = (a: number, b: number) => a + (b - a) * t;
	if (typeof from === "number" && typeof to === "number") return n(from, to);
	if (from instanceof UDim2 && to instanceof UDim2) {
		return new UDim2(n(from.X.Scale, to.X.Scale), n(from.X.Offset, to.X.Offset), n(from.Y.Scale, to.Y.Scale), n(from.Y.Offset, to.Y.Offset));
	}
	if (from instanceof UDim && to instanceof UDim) return new UDim(n(from.Scale, to.Scale), n(from.Offset, to.Offset));
	if (from instanceof Vector2 && to instanceof Vector2) return new Vector2(n(from.X, to.X), n(from.Y, to.Y));
	if (from instanceof Vector3 && to instanceof Vector3) return new Vector3(n(from.X, to.X), n(from.Y, to.Y), n(from.Z, to.Z));
	if (from instanceof Color3 && to instanceof Color3) return new Color3(n(from.R, to.R), n(from.G, to.G), n(from.B, to.B));
	return t >= 1 ? to : from;
}

interface Active {
	tween: MockTween;
	goals: Properties;
	from: Properties | undefined;
	elapsed: number;
}

const active = new Set<Active>();

export function resetTweens(): void {
	active.clear();
}

/** Tweens still running, with the time left. Endless ones report Infinity. */
export function runningTweens(): { instance: Instance; properties: string[]; remaining: number }[] {
	return [...active].map(({ tween, goals, elapsed }) => {
		const { Time, RepeatCount, Reverses, DelayTime } = tween.TweenInfo;
		const total = RepeatCount < 0 ? Infinity : (DelayTime + Time * (Reverses ? 2 : 1)) * (RepeatCount + 1);
		return { instance: tween.Instance, properties: Object.keys(goals), remaining: total - elapsed };
	});
}

function write(host: Instance, key: string, value: unknown) {
	(host as unknown as Properties)[key] = value;
	host._notifyPropertyChanged(key);
}

function finish(entry: Active, state: EnumItem) {
	active.delete(entry);
	entry.tween.PlaybackState = state;
	entry.tween.Completed.Fire(state);
}

export function createTween(host: Instance, info: TweenInfo, goals: Properties): MockTween {
	const entry = { goals: { ...goals }, from: undefined, elapsed: 0 } as unknown as Active;
	const tween: MockTween = {
		Instance: host,
		TweenInfo: info,
		PlaybackState: Enum.PlaybackState.Begin,
		Completed: new RBXScriptSignal<[EnumItem]>(),
		Play() {
			// Layout tests want the goal at once.
			if (!usesVirtualTime()) {
				for (const [key, value] of Object.entries(goals)) write(host, key, value);
				finish(entry, Enum.PlaybackState.Completed);
				return;
			}
			if (active.has(entry)) return;
			// The newest tween owns a property.
			for (const other of [...active]) {
				if (other === entry || other.tween.Instance !== host) continue;
				for (const key of Object.keys(goals)) delete other.goals[key];
				if (!Object.keys(other.goals).length) finish(other, Enum.PlaybackState.Cancelled);
			}
			if (tween.PlaybackState !== Enum.PlaybackState.Paused) {
				entry.goals = { ...goals };
				entry.from = undefined;
				entry.elapsed = 0;
			}
			tween.PlaybackState = info.DelayTime > 0 ? Enum.PlaybackState.Delayed : Enum.PlaybackState.Playing;
			active.add(entry);
		},
		Cancel() {
			finish(entry, Enum.PlaybackState.Cancelled);
		},
		Pause() {
			active.delete(entry);
			tween.PlaybackState = Enum.PlaybackState.Paused;
		},
	};
	entry.tween = tween;
	return tween;
}

export function stepTweens(dt: number): void {
	for (const entry of [...active]) {
		// Another tween's Completed handler may have cancelled this one.
		if (!active.has(entry)) continue;
		const { tween, goals } = entry;
		const { Time, EasingStyle, EasingDirection, RepeatCount, Reverses, DelayTime } = tween.TweenInfo;
		entry.elapsed += dt;
		const span = Math.max(Time, 1e-6);
		const cycle = DelayTime + span * (Reverses ? 2 : 1);
		const last = RepeatCount < 0 ? Infinity : RepeatCount;
		const turn = Math.min(Math.floor(entry.elapsed / cycle + 1e-9), last);
		const local = entry.elapsed - turn * cycle - DelayTime;
		if (local < 0 && turn === 0) continue;
		tween.PlaybackState = Enum.PlaybackState.Playing;
		entry.from ??= Object.fromEntries(Object.keys(goals).map((key) => [key, (tween.Instance as unknown as Properties)[key]]));
		const done = turn === last && local >= span * (Reverses ? 2 : 1) - 1e-9;
		const position = Math.min(Math.max(local, 0) / span, Reverses ? 2 : 1);
		const shown = ease(position > 1 ? 2 - position : position, EasingStyle, EasingDirection);
		for (const key of Object.keys(goals)) {
			write(tween.Instance, key, done && !Reverses ? goals[key] : mix(entry.from[key], goals[key], shown));
		}
		if (done) finish(entry, Enum.PlaybackState.Completed);
	}
}
