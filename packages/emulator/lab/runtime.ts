// The lab's worker: one emulated client that a host drives with messages.
import { parentPort } from "node:worker_threads";
import {
	GuiObject, Instance, Players, TextBox, ReactMock, ReactRobloxMock, StarterGui, Vector2, act, advanceTasks, game, renderLiveTreeHtml,
	runningTweens, services, solveRobloxTree, stalledTasks, startEmulatorSession, stepFrame, type PaintOptions, type SnapshotInstance,
} from "../index";
import { cssFont, installFonts, type FontFace } from "./fonts";
import { Pointer, pressKey, typeText } from "./input";
import { evaluate, installLenientGlobals, mountStyles, type Exports, type ProjectSource } from "./project";
import { Reader, type ElementInfo, type LabNode } from "./read";

const FRAME = 1 / 60;
const MAX_FILM_BYTES = 96e6;
const MAX_OUTPUT = 60;

export interface OpenRequest {
	project: ProjectSource;
	fonts: FontFace[];
	/** Component entries are mounted here. App entries mount themselves. */
	mode: "component" | "app";
	preview?: string;
	className: string;
	scale: number | "auto";
	width: number;
	height: number;
	reducedMotion: boolean;
}

export type Step =
	| { do: "click" | "hover" | "press" | "rightclick" | "focus"; target: string }
	| { do: "release" | "remount" }
	| { do: "drag"; target: string; to?: string; by?: [number, number]; ms?: number }
	| { do: "scroll"; target: string; pixels: number }
	| { do: "type"; text: string }
	| { do: "key"; key: string }
	| { do: "wait"; ms: number }
	| { do: "resize"; width: number; height: number };

interface Doc {
	previewElements: Map<GuiObject, ElementInfo>;
}

type Film = { frames: number; html: Map<number, string>; bytes: number; samples: { frame: number; nodes: LabNode[] }[] };

let viewport = { width: 1280, height: 720 };
let core: Exports;
let screen: Instance | undefined;
let pointer: Pointer | undefined;
let mounted: { unmount(): void } | undefined;
let mount: (() => void) | undefined;
let film: Film | undefined;
/** Every element of the last film, for targets that are gone by its end. */
let filmed: LabNode[] = [];
let images: Record<string, { url: string; width: number; height: number }> = {};
const output: string[] = [];
const docs = new Set<Doc>();
const reader = new Reader((gui) => {
	for (const doc of docs) {
		const found = doc.previewElements.get(gui);
		if (found) return found;
	}
});

function say(level: string, args: unknown[]) {
	if (output.length < MAX_OUTPUT) output.push(`${level}: ${args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(" ").slice(0, 500)}`);
}

function solve(passes: number) {
	if (screen) solveRobloxTree(screen, viewport.width, viewport.height, passes);
}

const paint: PaintOptions = { font: cssFont, image: (source) => images[source] };

function html(): string {
	return screen ? renderLiveTreeHtml(screen as unknown as SnapshotInstance, undefined, paint).html : "";
}

/** One 60 Hz frame: clock, tweens, React work and layout, then a sample when filming. */
function frame() {
	act(() => stepFrame(FRAME));
	solve(2);
	act(() => pointer!.move());
	if (!film) return;
	film.frames++;
	const nodes = reader.read(screen!, viewport);
	const key = film.frames;
	const previous = film.samples.at(-1);
	if (!previous || JSON.stringify(previous.nodes) !== JSON.stringify(nodes)) film.samples.push({ frame: key, nodes });
	const painted = html();
	if (painted === [...film.html.values()].at(-1)) return;
	film.bytes += painted.length;
	if (film.bytes > MAX_FILM_BYTES) throw new Error("This film is too large. Record a shorter time or a smaller preview.");
	film.html.set(key, painted);
}

function frames(seconds: number) {
	for (let i = 0; i < Math.round(seconds / FRAME); i++) frame();
}

/** Run until nothing with an end is moving. Loops and slow work stop at the limit. */
function settle(limit: number): boolean {
	let quiet = 0;
	let last = "";
	for (let i = 0; i < limit / FRAME; i++) {
		frame();
		const now = html();
		quiet = isStill() && now === last ? quiet + 1 : 0;
		last = now;
		// Longer than Hula's 150 ms resize pause and 250 ms zoom pause.
		if (quiet >= 16) return true;
	}
	return false;
}

function labelOf({ kind, tag, id, classes, text }: LabNode): string {
	const base = tag ? tag + (id ? "#" + id : "") + (classes ? "." + classes.trim().split(/\s+/).slice(0, 2).join(".") : "") : kind;
	return text ? `${base} "${text.slice(0, 40)}"` : base;
}

const isPart = (node: LabNode, part: string) => {
	const [, tag, marks] = /^([a-z][\w-]*)?((?:[#.][\w-]+)*)$/i.exec(part)!;
	// The session replaces String.match with Luau's.
	const wanted = Array.from(marks.matchAll(/[#.][\w-]+/g), ([mark]) => mark);
	return (!tag || node.tag === tag.toLowerCase()) && wanted.every((mark) => (mark[0] === "#" ? node.id === mark.slice(1) : node.classes?.split(/\s+/).includes(mark.slice(1))));
};

/** Find an element by #id, .class, tag.class, "#list .row" or visible text. A trailing [2] picks the second match. */
function find(target: string, listed = reader.read(screen!, viewport)): LabNode {
	const [, query, pick] = /^(.*?)(?:\s*\[(\d+)\])?$/s.exec(target.trim())!;
	const nodes = listed.filter((node) => node.w > 0 && node.h > 0);
	let found: LabNode[] = [];
	if (/[#.]/.test(query) && /^(?:[a-z][\w-]*)?(?:[#.][\w-]+)*(?:\s+(?:[a-z][\w-]*|(?:[a-z][\w-]*)?(?:[#.][\w-]+)+))*$/i.test(query)) {
		const byKey = new Map(nodes.map((node) => [node.key, node]));
		const [last, ...above] = query.split(/\s+/).reverse();
		found = nodes.filter((node) => {
			if (!isPart(node, last)) return false;
			let at = byKey.get(node.parent);
			for (const part of above) {
				while (at && !isPart(at, part)) at = byKey.get(at.parent);
				if (!at) return false;
				at = byKey.get(at.parent);
			}
			return true;
		});
	}
	if (!found.length) {
		const words = query.replace(/^["'](.*)["']$/s, "$1").trim().toLowerCase();
		const exact = nodes.filter((node) => node.text?.trim().toLowerCase() === words);
		found = exact.length ? exact : nodes.filter((node) => words && node.text?.toLowerCase().includes(words));
	}
	const node = found[pick ? Number(pick) - 1 : 0];
	if (!node) {
		const known = [...new Set(nodes.filter((item) => item.id || item.active || item.text).map(labelOf))].slice(0, 40);
		const more = found.length ? ` It has ${found.length} match${found.length > 1 ? "es" : ""}.` : "";
		throw new Error(`Nothing on screen matches "${target}".${more} Visible: ${known.join(", ")}`);
	}
	return node;
}

/** Name an object, or the closest parent that is an element. */
function nameOf(gui: GuiObject): string {
	const nodes = reader.read(screen!, viewport);
	for (let at: Instance | undefined = gui; at; at = at.Parent) {
		const node = nodes.find(({ key }) => reader.instanceOf(key) === at);
		if (node?.tag) return labelOf(node);
	}
	return `${gui.ClassName} "${gui.Name}"`;
}

/** Where to point for a target, which can also be x,y. */
function locate(target: string): { x: number; y: number; node?: LabNode } {
	const point = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(target);
	if (point) return { x: Number(point[1]), y: Number(point[2]) };
	const node = find(target);
	if (!node.visible.w || !node.visible.h) {
		throw new Error(`${labelOf(node)} is outside the visible area. Scroll its list first, for example: scroll <list> 300.`);
	}
	const { visible } = node;
	return { x: visible.x + visible.w / 2, y: visible.y + visible.h / 2, node };
}

function perform(step: Step): string {
	switch (step.do) {
		case "hover":
		case "click":
		case "press":
		case "rightclick": {
			const { node, ...at } = locate(step.target);
			act(() => pointer!.move(at));
			frame();
			const name = node ? labelOf(node) : `${at.x},${at.y}`;
			const front = node && pointer!.blocker(reader.instanceOf(node.key) as GuiObject);
			if (front) throw new Error(`${name} cannot be reached: ${nameOf(front)} is in front of it and takes the input.`);
			if (step.do === "hover") return `hover ${name}`;
			const button = step.do === "rightclick" ? "MouseButton2" : "MouseButton1";
			act(() => pointer!.down(button));
			if (step.do === "press") {
				frame();
				return `press ${name}`;
			}
			frames(0.05);
			act(() => pointer!.up(button));
			frame();
			return `${step.do} ${name}`;
		}
		case "focus": {
			const node = find(step.target);
			const gui = reader.instanceOf(node.key) as GuiObject;
			// Text boxes take the keyboard. Everything else is selected, as a gamepad or keyboard would.
			const box = gui instanceof TextBox ? gui : gui.FindFirstChildWhichIsA("TextBox");
			act(() => {
				if (box instanceof TextBox) return box.CaptureFocus();
				const previous = services.GuiService.SelectedObject;
				services.GuiService.SelectedObject = gui;
				if (previous !== gui) previous?.SelectionLost.Fire();
				gui.SelectionGained.Fire();
			});
			frame();
			return `focus ${labelOf(node)}`;
		}
		case "release":
			act(() => pointer!.up());
			frame();
			return "release";
		case "drag": {
			const from = locate(step.target);
			const end = step.to ? locate(step.to) : { x: from.x + step.by![0], y: from.y + step.by![1] };
			act(() => pointer!.move(from));
			frame();
			act(() => pointer!.down());
			const count = Math.max(Math.round((step.ms ?? 200) / 1000 / FRAME), 2);
			for (let i = 1; i <= count; i++) {
				act(() => pointer!.move({ x: from.x + ((end.x - from.x) * i) / count, y: from.y + ((end.y - from.y) * i) / count }));
				frame();
			}
			act(() => pointer!.up());
			frame();
			return `drag ${from.node ? labelOf(from.node) : step.target}`;
		}
		case "scroll": {
			const { node, ...at } = locate(step.target);
			act(() => pointer!.move(at));
			const list = act(() => pointer!.wheel(step.pixels));
			frame();
			if (!list) {
				const front = pointer!.blocker();
				throw new Error(`Nothing at the center of ${node ? labelOf(node) : step.target} scrolls.${front ? ` ${nameOf(front)} takes the input there.` : ""}`);
			}
			return `scroll to ${Math.round(list.CanvasPosition.Y)}`;
		}
		case "type":
			for (const letter of step.text) {
				act(() => typeText(letter));
				frame();
			}
			return `type "${step.text}"`;
		case "key":
			act(() => pressKey(step.key));
			frame();
			return `key ${step.key}`;
		case "wait":
			frames(step.ms / 1000);
			return `wait ${step.ms} ms`;
		case "resize":
			viewport = { width: step.width, height: step.height };
			solve(4);
			settle(1);
			return `resize ${step.width}x${step.height}`;
		case "remount":
			if (!mount) throw new Error("Only component previews can remount. Reopen the lab to restart an app.");
			mount();
			frame();
			return "remount";
	}
}

/** A person waits for a result before the next move. An explicit wait is an exact time, so nothing is added to it. */
const settlesAfter = (steps: Step[], i: number) => !["press", "wait"].includes(steps[i].do) && steps[i + 1]?.do !== "wait";
const isStill = () => !runningTweens().some(({ remaining }) => Number.isFinite(remaining));

function report() {
	const nodes = screen ? reader.read(screen, viewport) : [];
	const moving = runningTweens().map(({ instance, properties, remaining }) => {
		let at: Instance | undefined = instance;
		// A scale or a stroke is a child of the element that shows it.
		while (at && !(at instanceof GuiObject)) at = at.Parent;
		return { key: reader.keyOf(at ?? instance), properties, endless: !Number.isFinite(remaining) };
	});
	return { ...viewport, nodes, html: html(), moving, output: output.splice(0), stalled: stalledTasks(), pointer: pointer!.at };
}

async function open(options: OpenRequest) {
	viewport = { width: options.width, height: options.height };
	const session = startEmulatorSession({ virtualTime: true, nativeEffects: true });
	installLenientGlobals();
	Object.assign(globalThis, {
		print: (...args: unknown[]) => say("print", args),
		warn: (...args: unknown[]) => say("warn", args),
	});
	console.error = (...args: unknown[]) => say("error", args);
	console.warn = (...args: unknown[]) => say("warn", args);
	services.GuiService.ReducedMotionEnabled = options.reducedMotion;
	game.Workspace.CurrentCamera.ViewportSize = new Vector2(viewport.width, viewport.height);
	installFonts(options.fonts);
	core = (await import("../../core/src/index")) as unknown as Exports;
	const library = core as unknown as typeof import("../../core/src/index");
	const watched = {
		// An empty source index turns on element names without storing anything else.
		previewSources: new Map<string, string>(),
		onDocument: (doc: unknown) => void docs.add(doc as Doc),
		onError: (error: unknown) => say("error", [error]),
	};
	const Provider = (props: Record<string, unknown>) => ReactMock.createElement(library.HulaProvider as never, { ...props, ...watched } as never);
	const load = evaluate(options.project, {
		...core,
		HulaProvider: Provider,
		mount: (element: never, settings: object) => library.mount(element, { ...settings, ...watched } as never),
	});
	const styles = mountStyles(options.project);
	const gui = Players.LocalPlayer.WaitForChild("PlayerGui");
	if (options.mode === "app") {
		act(() => void load(options.project.entry));
		screen = [gui, StarterGui].flatMap((parent) => parent.GetChildren()).find((child) => child.ClassName === "ScreenGui");
		if (!screen) throw new Error(`${options.project.entry} did not add a ScreenGui to PlayerGui.`);
	} else {
		const loaded = act(() => load(options.project.entry));
		const previews = loaded.Previews as Record<string, unknown> | undefined;
		const App = options.preview ? previews?.[options.preview] ?? loaded[options.preview] : loaded.App ?? loaded.default;
		if (typeof App !== "function") {
			const names = [...Object.keys(previews ?? {}), ...Object.keys(loaded).filter((name) => typeof loaded[name] === "function")];
			throw new Error(`${options.project.entry} has no ${options.preview ?? "App"} component. Available: ${[...new Set(names)].join(", ") || "none"}.`);
		}
		mount = () => {
			mounted?.unmount();
			docs.clear();
			const handle = library.mount(() => ReactMock.createElement(App as never), {
				parent: gui, styles, className: options.className, scale: options.scale, ...watched,
			} as never);
			mounted = handle;
			screen = handle.screenGui as unknown as Instance;
			pointer = new Pointer(screen);
		};
		act(mount);
	}
	pointer ??= new Pointer(screen!);
	solve(6);
	act(() => advanceTasks(0));
	solve(4);
	return session;
}

const methods = {
	async open(options: OpenRequest) {
		await open(options);
		const settled = settle(2);
		const { cssProperties: properties, cssSelectors: selectors, fonts } = (core as unknown as typeof import("../../core/src/index")).HULA_WEB_PARITY_SPEC;
		return { ...report(), settled, supported: { properties, selectors, fonts } };
	},
	act({ steps, settleMs = 1500 }: { steps: Step[]; settleMs?: number }) {
		const done: string[] = [];
		let failed: string | undefined;
		for (const [i, step] of steps.entries()) {
			try {
				done.push(perform(step));
			} catch (error) {
				failed = (error as Error).message;
				break;
			}
			if (settlesAfter(steps, i)) settle(0.6);
		}
		// After a last wait, the picture shows exactly that moment.
		const settled = !failed && steps.at(-1)?.do === "wait" ? isStill() : settle(settleMs / 1000);
		return { done, failed, settled, ...report() };
	},
	/** Record every frame from the first step on. Early steps can set the scene unfilmed. */
	film({ before, steps, ms }: { before: Step[]; steps: Step[]; ms: number }) {
		const setup = before.map((step, i) => {
			const done = perform(step);
			if (settlesAfter(before, i)) settle(0.6);
			return done;
		});
		if (before.length && before.at(-1)!.do !== "wait") settle(1.5);
		film = { frames: -1, html: new Map(), bytes: 0, samples: [] };
		try {
			frame();
			const marks = steps.map((step) => ({ frame: film!.frames, step: perform(step) }));
			while (film.frames < ms / 1000 / FRAME) frame();
			const { frames: count, samples, html: painted } = film;
			filmed = [...new Map(samples.flatMap(({ nodes }) => nodes.filter(({ w, h }) => w > 0 && h > 0)).map((node) => [node.key, node])).values()];
			return { setup, marks, frames: count, samples, painted: [...painted], ...report() };
		} finally {
			film = undefined;
		}
	},
	restyle(source: Pick<ProjectSource, "styles" | "stylesPath">) {
		act(() => void mountStyles(source));
		return { settled: settle(1.5), ...report() };
	},
	/** The host resolves pictures after it sees which ones the project uses. */
	images(found: typeof images) {
		images = { ...images, ...found };
		return report();
	},
	find({ target, inFilm }: { target: string; inFilm?: boolean }) {
		try {
			return { key: find(target).key };
		} catch (error) {
			try {
				if (inFilm) return { key: find(target, filmed).key };
			} catch {}
			throw error;
		}
	},
	report,
};

export type Methods = typeof methods;

parentPort?.on("message", async ({ id, method, params }: { id: number; method: keyof Methods; params: never }) => {
	try {
		parentPort!.postMessage({ id, result: await methods[method](params) });
	} catch (error) {
		const { message, stack } = error as Error;
		const line = stack?.split("\n").find((entry) => /\.tsx?:\d+/.test(entry))?.trim();
		parentPort!.postMessage({ id, error: String(message ?? error), line, output: output.splice(0) });
	}
});
