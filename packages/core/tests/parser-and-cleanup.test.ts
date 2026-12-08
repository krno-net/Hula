import { afterEach, describe, expect, test } from "bun:test";
import {
	Frame,
	Lighting,
	Players,
	ReplicatedStorage,
	RunService,
	ScrollingFrame,
	StarterGui,
	TweenService,
	UserInputService,
	Vector2,
	Workspace,
	advanceTasks,
	resetRobloxRuntime,
} from "./roblox-emulator/roblox-runtime";
import { ReactMock, ReactRobloxMock } from "./roblox-emulator/react-host";
import type { Computed } from "../src/css/cascade";
import type { El } from "../src/css/selector";
import type { Handle } from "../src/html/behaviors";

Bun.plugin({
	name: "hula-parser-cleanup-test",
	setup(build) {
		build.onLoad({ filter: /@rbxts[+/]react-roblox/ }, () => ({
			exports: ReactRobloxMock as unknown as Record<string, unknown>,
			loader: "object",
		}));
		build.onLoad({ filter: /@rbxts[+/]react[^-]/ }, () => ({
			exports: ReactMock as unknown as Record<string, unknown>,
			loader: "object",
		}));
		build.onLoad({ filter: /@rbxts[+/]services/ }, () => ({
			exports: {
				UserInputService,
				TweenService,
				RunService,
				Players,
				ReplicatedStorage,
				StarterGui,
				Lighting,
				Workspace,
			} as unknown as Record<string, unknown>,
			loader: "object",
		}));
	},
});

const { parseHtml } = await import("../src/html/parseHtml");
const { StyleEngine } = await import("../src/css/cascade");
const { readTransitions } = await import("../src/html/motion");
const { tooltipHover } = await import("../src/html/behaviors");
const { DocumentRegistry } = await import("../src/html/document");

function element(tag = "div"): El {
	return {
		tag,
		classes: new Set(),
		attrs: new Map(),
		index: 1,
		count: 1,
		root: false,
		hover: false,
		focus: false,
		focusVisible: false,
		active: false,
	};
}

function transitionStyle(index: number): Computed {
	return {
		props: new Map([["transition", `opacity ${index + 1}ms linear`]]),
		vars: new Map(),
		fontSize: 16,
		id: index,
	};
}

afterEach(() => {
	resetRobloxRuntime();
});

describe("HTML and CSS parser boundaries", () => {
	test("recovers from empty, malformed, and unterminated HTML", () => {
		expect(parseHtml("")).toMatchObject({ title: "", body: [], nodeCount: 0 });
		const parsed = parseHtml(
			"<!doctype html><title>A &amp; B</title><body><div data-x=ok><span>one</div>two<stray<div>after</div><!-- unterminated",
		);
		expect(parsed.title).toBe("A & B");
		expect(parsed.nodeCount).toBeGreaterThan(0);
		expect(parsed.nodeCount).toBeLessThanOrEqual(1500);
		expect(parsed.body[0]).toMatchObject({ kind: "element", tag: "div" });
	});

	test("caps deeply nested HTML at 1,500 element nodes", () => {
		const parsed = parseHtml(`${"<div>".repeat(1700)}leaf${"</div>".repeat(1700)}`);
		expect(parsed.nodeCount).toBe(1500);
		let remaining = 0;
		const stack = [...parsed.body];
		while (stack.length > 0) {
			const node = stack.pop();
			if (node?.kind === "element") {
				remaining++;
				stack.push(...node.children);
			}
		}
		expect(remaining).toBe(1500);
	});

	test("parses valid rules after malformed input and survives deep CSS nesting", () => {
		const malformed = new StyleEngine("", [".broken { color: red; .nested { invalid } .ok { color: blue;"], new Vector2(800, 600));
		const parent = element();
		parent.classes.add("broken");
		const child = element();
		child.classes.add("ok");
		child.parent = parent;
		expect(malformed.compute(child, undefined).props.get("color")).toBe("blue");
		const css = `${"@media all {".repeat(300)}.deep { color: rgb(1, 2, 3); }${"}".repeat(300)}`;
		const engine = new StyleEngine("", [css], new Vector2(800, 600));
		const deep = element();
		deep.classes.add("deep");
		expect(engine.compute(deep, undefined).props.get("color")).toBe("rgb(1, 2, 3)");
	});
});

describe("style and transition cache bounds", () => {
	test("drops the inline style cache whole when the 1,024-entry limit is reached", () => {
		const engine = new StyleEngine("", [], new Vector2(800, 600));
		for (let index = 0; index < 1025; index++) {
			engine.compute(element(), undefined, `width: ${index}px`);
		}
		const internals = engine as unknown as {
			inlineCache: Map<string, unknown>;
			inlineCacheSize: number;
		};
		expect(internals.inlineCache.size()).toBe(1);
		expect(internals.inlineCacheSize).toBe(1);
		expect(internals.inlineCache.has("width: 1024px")).toBe(true);
		expect(internals.inlineCache.has("width: 0px")).toBe(false);
	});

	test("evicts old transition entries after 1,024 unique keys", () => {
		const first = readTransitions(transitionStyle(0));
		expect(first?.size()).toBe(1);
		for (let index = 1; index < 1025; index++) readTransitions(transitionStyle(index));
		const reparsed = readTransitions(transitionStyle(0));
		expect(reparsed?.size()).toBe(1);
		expect(reparsed).not.toBe(first);
	});
});

describe("DocumentRegistry disposal", () => {
	test("cancels tooltip and group-reset timers and releases document-owned resources", () => {
		const document = new DocumentRegistry("", [], new Vector2(800, 600));
		const opened: boolean[] = [];
		document.openers.set("tip", { set: (open) => opened.push(open) });
		const handle: Handle = {
			tag: "button",
			attr: (name) => name === "data-tooltip-trigger" ? "tip" : name === "data-delay" ? "0" : undefined,
			set: () => {},
			hasClass: () => false,
		};
		tooltipHover(handle, document, undefined, true);
		advanceTasks(0);
		expect(opened).toEqual([true]);
		tooltipHover(handle, document, undefined, false);
		advanceTasks(0);
		expect(opened).toEqual([true, false]);
		expect(document.tooltips.groupReset).toBeDefined();
		tooltipHover(handle, document, undefined, true);

		document.controls.set("control", () => {});
		document.handles.set("handle", handle);
		document.sidebars.add(handle);
		document.points.set("point", new Vector2(1, 2));
		document.invokers.set("tip", new Frame());
		const frame = new ScrollingFrame();
		document.scroll.register(frame);
		document.scroll.enter(frame);
		const cursorId = document.cursor.allocate();
		document.cursor.enter(cursorId, "pointer");
		expect(UserInputService.MouseIcon).not.toBe("");
		document.dispose();
		expect(document.tooltips.timers.size()).toBe(0);
		expect(document.tooltips.groupReset).toBeUndefined();
		expect(document.tooltips.groupOpen).toBe(false);
		advanceTasks(2);
		expect(opened).toEqual([true, false]);
		expect(document.controls.size()).toBe(0);
		expect(document.handles.size()).toBe(0);
		expect(document.openers.size()).toBe(0);
		expect(document.invokers.size()).toBe(0);
		expect(document.points.size()).toBe(0);
		expect(document.sidebars.size()).toBe(0);
		expect(UserInputService.MouseIcon).toBe("");
		expect(frame.ScrollingEnabled).toBe(true);
	});
});
