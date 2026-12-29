// Small CSS promises that a careful design depends on: icons, fonts, tracks, layers, margins, fades and centered scaling.
import { beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Folder, GuiObject, ScrollingFrame, TextButton, TextLabel, act, solveRobloxTree, stepFrame } from "../../../emulator/index";
import { stackAt } from "../../../emulator/lab/input";
import { setVirtualTime } from "../../../emulator/src/scheduler";
import { collectInstances, coreModule, useCore } from "./host-setup";

useCore();
beforeEach(() => setVirtualTime(true));

const h = (...args: unknown[]) => (coreModule.Hula.createElement as (...given: unknown[]) => unknown)(...args);

/** Mount a component and find elements by the id they were given. */
function show(css: string, App: () => unknown, scale = 1) {
	const parent = new Folder("details");
	let doc!: InstanceType<typeof coreModule.DocumentRegistry>;
	const handle = coreModule.mount(App as never, { parent, css: [css], scale, onDocument: (current: never) => { doc = current; } } as never);
	const root = handle.screenGui as never;
	const solve = () => solveRobloxTree(root, 800, 600, 4);
	solve();
	act(() => {});
	solve();
	return {
		handle, root,
		get: (id: string) => doc.presence.getTarget(id) as unknown as GuiObject,
		press(text: string) {
			act(() => collectInstances(root, (node): node is TextButton => node instanceof TextButton && node.Text === text)[0].Activated.Fire());
			solve();
		},
		wait(ms: number) {
			for (let i = 0; i < Math.round(ms / (1000 / 60)); i++) {
				act(() => stepFrame());
				solve();
			}
		},
		at(id: string) {
			const { AbsolutePosition: p, AbsoluteSize: s } = this.get(id);
			return [p.X, p.Y, s.X, s.Y].map((value) => Math.round(value * 100) / 100);
		},
	};
}

/** A Go button that switches the class "on" for the rest of the screen. */
function toggle(render: (on: boolean) => unknown[]) {
	return () => {
		const { useState } = require("@rbxts/react") as { useState: (value: boolean) => [boolean, (next: boolean) => void] };
		const [on, setOn] = useState(false);
		return h("div", { class: "page" }, h("button", { onClick: () => setOn(!on) }, "Go"), ...render(on));
	};
}

test("a built-in icon is drawn at its CSS size in the text color, and an app's own glyph replaces it", () => {
	const view = show(".row { color: #ff0000; font-size: 20px; } .big { width: 32px; height: 32px; }", () =>
		h("div", { class: "row" }, h("svg", { id: "big", class: "big", "data-icon": "lucide:search" }), h("svg", { id: "plain", "data-icon": "check" })));
	expect(view.at("big").slice(2)).toEqual([32, 32]);
	expect(view.at("plain").slice(2)).toEqual([20, 20]);
	const strokes = collectInstances(view.get("plain") as never, (node): node is GuiObject => node instanceof GuiObject && node.BackgroundColor3.ToHex() === "ff0000");
	expect(strokes).toHaveLength(2);
	expect(collectInstances(view.root, (node): node is TextLabel => node instanceof TextLabel && node.Text !== "")).toHaveLength(0);
	view.handle.unmount();

	const icons = new coreModule.IconRegistry();
	expect(icons.drawing("check")).toBe("check");
	icons.registerGlyph("check", "+");
	expect(icons.drawing("check")).toBeUndefined();
	expect(icons.drawing("no-such-icon")).toBeUndefined();
});

test("font-family picks the first Roblox family in the list", async () => {
	const { fontFamily } = await import("../../src/layout/fonts");
	expect(fontFamily('"Fredoka One", sans-serif')).toBe("rbxasset://fonts/families/FredokaOne.json");
	expect(fontFamily("Geist, Oswald")).toBe("rbxasset://fonts/families/Oswald.json");
	expect(fontFamily("JetBrains Mono, monospace")).toBe("rbxasset://fonts/families/RobotoMono.json");
	expect(fontFamily("monospace")).toBe("mono");
	expect(fontFamily("Comic Sans MS")).toBeUndefined();
	expect(fontFamily("ui-sans-serif, system-ui, 'Segoe UI', Roboto, sans-serif")).toBeUndefined();
	expect(fontFamily("Roboto, sans-serif")).toBe("rbxasset://fonts/families/Roboto.json");
});

test("the CSS guide lists exactly the icons and fonts that exist", async () => {
	const guide = readFileSync(join(import.meta.dir, "../../../cli/lab/guide/css.md"), "utf8");
	const listed = (title: string) => new RegExp(`\\*\\*${title}:\\*\\* (.*?)\\.`).exec(guide)![1].split(", ").sort();
	const { icons, fonts } = coreModule.HULA_WEB_PARITY_SPEC;
	expect(listed("Icons")).toEqual([...icons].sort());
	expect(listed("Fonts")).toEqual([...fonts].sort());
});

test("fixed grid tracks size their items and wrap, and row-reverse starts at the far end", () => {
	const view = show(`
		.grid { display: grid; grid-template-columns: repeat(3, 40px); gap: 4px; width: 128px; } .grid div { height: 20px; }
		.rev { display: flex; flex-direction: row-reverse; gap: 4px; width: 100px; } .rev div { width: 20px; height: 20px; }
	`, () => h("div", {},
		h("div", { class: "grid" }, ...[1, 2, 3, 4].map((n) => h("div", { key: `g${n}`, id: `g${n}` }))),
		h("div", { class: "rev" }, h("div", { id: "first" }), h("div", { id: "second" })),
	));
	expect([view.at("g1"), view.at("g3"), view.at("g4")]).toEqual([[0, 0, 40, 20], [88, 0, 40, 20], [0, 24, 40, 20]]);
	expect([view.at("first")[0], view.at("second")[0]]).toEqual([80, 56]);
	view.handle.unmount();
});

test("absolute art goes behind content with a higher z-index, in fixed and automatic boxes", () => {
	const art = "position: absolute; left: 0; top: 0; width: 100px; height: 20px; background: #0000ff;";
	const view = show(`
		.card { position: relative; width: 100px; background: #222222; } .fixed { height: 20px; }
		.art { ${art} } .low { z-index: -1; } .text { position: relative; z-index: 1; height: 20px; background: #ff0000; } .plain { height: 20px; background: #00ff00; }
	`, () => h("div", {},
		h("div", { class: "card" }, h("div", { class: "art" }), h("div", { class: "text" })),
		h("div", { class: "card fixed" }, h("div", { class: "art low" }), h("div", { class: "plain" })),
		h("div", { class: "card fixed" }, h("div", { class: "art" }), h("div", { class: "plain" })),
	));
	view.wait(50);
	const top = (y: number) => stackAt(view.root, { x: 50, y }).filter((node) => node.BackgroundTransparency < 1).map((node) => node.BackgroundColor3.ToHex());
	expect(top(10)).toEqual(["ff0000", "0000ff", "222222"]);
	expect(top(30)).toEqual(["00ff00", "0000ff", "222222"]);
	expect(top(50)[0]).toBe("0000ff");
	view.handle.unmount();
});

test("margins shift absolute boxes, a child can turn off the corner it would inherit, and aria booleans are words", () => {
	const view = show(`
		.box { position: relative; width: 100px; height: 100px; } .a { position: absolute; left: 50px; top: 50px; width: 20px; height: 20px; margin: -10px 0 0 -10px; }
		.b { position: absolute; right: 0; bottom: 0; width: 20px; height: 20px; margin: 0 4px 6px 0; }
		.round { width: 60px; height: 30px; overflow: hidden; border-radius: 8px; } .square { width: 60px; height: 30px; background: #ff0000; border-radius: 0; }
		.tab { width: 10px; height: 10px; } .tab[aria-selected="true"] { width: 30px; } .tab[aria-selected="false"] { width: 20px; }
	`, () => h("div", {},
		h("div", { class: "box" }, h("div", { id: "a", class: "a" }), h("div", { id: "b", class: "b" })),
		h("div", { class: "round" }, h("div", { id: "square", class: "square" })),
		h("div", { id: "on", class: "tab", "aria-selected": true }), h("div", { id: "off", class: "tab", "aria-selected": false }),
	));
	expect(view.at("a").slice(0, 2)).toEqual([40, 40]);
	expect(view.at("b").slice(0, 2)).toEqual([76, 74]);
	expect(view.get("square").Children.filter(({ ClassName }) => ClassName === "UICorner").every((corner) => (corner as unknown as { CornerRadius: { Offset: number } }).CornerRadius.Offset === 0)).toBe(true);
	expect([view.at("on")[2], view.at("off")[2]]).toEqual([30, 20]);
	view.handle.unmount();
});

test("a long translate plays, an absolute box scales from its center, and size animates in keyframes", () => {
	const view = show(`
		@keyframes fill { from { width: 0px; } to { width: 100px; } }
		.box { position: relative; width: 400px; height: 40px; }
		.a { position: absolute; left: 0; top: 0; width: 20px; height: 20px; transition: transform 200ms linear; } .a.on { transform: translateX(300px); }
		.b { position: absolute; left: 100px; top: 10px; width: 40px; height: 20px; transition: transform 200ms linear; } .b.on { transform: scale(1.5); }
		.c { position: absolute; left: 0; top: 30px; width: 100px; height: 4px; animation: fill 200ms linear; }
	`, toggle((on) => [h("div", { class: "box" },
		h("div", { id: "a", class: on ? "a on" : "a" }), h("div", { id: "b", class: on ? "b on" : "b" }), h("div", { id: "c", class: "c" }))]));
	view.wait(100);
	expect(view.at("c")[2]).toBeCloseTo(50, -1);
	view.wait(200);
	expect(view.at("c")[2]).toBe(100);
	const [left, top] = [view.at("b")[0], view.at("b")[1]];
	view.press("Go");
	view.wait(100);
	expect(view.at("a")[0]).toBeCloseTo(150, -1);
	view.wait(200);
	expect(view.at("a")[0]).toBe(300);
	expect(view.at("b")).toEqual([left - 10, top - 5, 60, 30]);
	view.handle.unmount();
});

test("hover styles take over after an entry animation, and a later animation shorthand replaces longhands", () => {
	const view = show(`
		@keyframes rise { from { transform: translateY(20px); } to { transform: translateY(0); } }
		.box { position: relative; width: 400px; height: 40px; }
		.a { position: absolute; left: 0; top: 0; width: 20px; height: 20px; animation: rise 100ms linear both; transition: transform 100ms linear; } .a.on { transform: translateY(8px); }
		.b { position: absolute; left: 50px; top: 0; width: 20px; height: 20px; animation-name: rise; animation-duration: 100ms; animation-fill-mode: both; } .b { animation: none; }
	`, toggle((on) => [h("div", { class: "box" }, h("div", { id: "a", class: on ? "a on" : "a" }), h("div", { id: "b", class: "b" }))]));
	const rest = view.at("b")[1];
	expect(view.at("a")[1]).toBe(rest + 20);
	view.wait(200);
	expect(view.at("a")[1]).toBe(rest);
	view.press("Go");
	view.wait(200);
	expect(view.at("a")[1]).toBe(rest + 8);
	view.handle.unmount();
});

test("opacity fades what is inside a button, and a box that moves keeps its max-width", () => {
	const view = show(`
		.fade { display: flex; padding: 8px; background: #0000ff; transition: opacity 200ms linear; } .fade.on { opacity: 0.5; }
		.wide { max-width: 120px; height: 20px; transition: transform 200ms linear; } .wide.on { transform: translateX(10px); }
	`, toggle((on) => [
		h("button", { id: "fade", class: on ? "fade on" : "fade", onClick: () => {} }, h("svg", { "data-icon": "x" }), h("span", {}, "Close")),
		h("div", { id: "wide", class: on ? "wide on" : "wide" }), h("div", { id: "next", style: "height: 10px" }),
	]));
	const group = collectInstances(view.get("fade") as never, (node): node is GuiObject & { GroupTransparency: number } => node.ClassName === "CanvasGroup")[0];
	expect(group.GroupTransparency).toBe(0);
	expect(view.at("wide")[2]).toBe(120);
	view.press("Go");
	view.wait(300);
	expect(group.GroupTransparency).toBe(0.5);
	expect(view.at("wide").slice(0, 1).concat(view.at("wide")[2])).toEqual([10, 120]);
	expect(view.at("next")[2]).toBe(800);
	view.handle.unmount();
});

test("a padded box that sizes to its content keeps its border lines and absolute children on its edges", () => {
	const view = show(
		`.bar { position: relative; padding: 10px 20px; border-bottom: 2px solid #ff0000; }
		.pin { position: absolute; top: 4px; right: 6px; width: 10px; height: 10px; }
		.title { height: 20px; }`,
		() => h("div", { class: "bar", id: "bar" }, h("p", { class: "title" }, "Title"), h("div", { class: "pin", id: "pin" })),
	);
	const [x, y, w, height] = view.at("bar");
	expect(view.at("pin")).toEqual([x + w - 16, y + 4, 10, 10]);
	const line = collectInstances(view.root, (node): node is GuiObject => node instanceof GuiObject && node.Name === "border-bottom")[0];
	expect([line.AbsolutePosition.X, line.AbsolutePosition.Y, line.AbsoluteSize.X]).toEqual([x, y + height - 2, w]);
});

test("the innermost list scrolls when the pointer enters nested lists at once", () => {
	const view = show(
		".outer, .inner { height: 200px; overflow-y: auto; } .long { height: 900px; }",
		() => h("div", { class: "outer", id: "outer" }, h("div", { class: "inner", id: "inner" }, h("div", { class: "long" }))),
	);
	const outer = view.get("outer") as ScrollingFrame, inner = view.get("inner") as ScrollingFrame;
	for (const order of [[outer, inner], [inner, outer]]) {
		act(() => order.forEach((list) => list.MouseEnter.Fire(5, 5)));
		expect([outer.ScrollingEnabled, inner.ScrollingEnabled]).toEqual([false, true]);
		act(() => order.forEach((list) => list.MouseLeave.Fire(5, 5)));
	}
});

test("a one pixel line keeps a whole screen pixel on a small screen", () => {
	for (const scale of [0.5, 0.85]) for (const width of ["auto", "200px"]) {
		const view = show(`.bar { width: ${width}; border-bottom: 1px solid #ff0000; border-left: 1px solid #ff0000; }`, () => h("div", { id: "bar", class: "bar" }, h("p", {}, "Title")), scale);
		const line = (side: string) => collectInstances(view.root, (node): node is GuiObject => node instanceof GuiObject && node.Name === `border-${side}`)[0];
		const [bottom, left, bar] = [line("bottom"), line("left"), view.get("bar")];
		expect(bottom.AbsoluteSize.Y).toBeCloseTo(1);
		expect(left.AbsoluteSize.X).toBeCloseTo(1);
		expect(Math.abs(bottom.AbsoluteSize.X - bar.AbsoluteSize.X)).toBeLessThan(1);
		expect(Math.abs(bottom.AbsolutePosition.Y + 1 - bar.AbsolutePosition.Y - bar.AbsoluteSize.Y)).toBeLessThan(1);
	}
});

test("a fade to transparent keeps its color, and a snap ends the tween before it", () => {
	const css = `.box { width: 80px; height: 40px; background: transparent; transition: background-color 200ms linear; }
		.box.on { background: #ff0000; } .box.now { transition: none; background: #0000ff; }`;
	const view = show(css, toggle((on) => [h("div", { id: "box", class: on ? "box on" : "box" })]));
	view.press("Go");
	view.wait(100);
	const box = view.get("box");
	expect(box.BackgroundColor3.ToHex()).toBe("ff0000");
	expect(box.BackgroundTransparency).toBeGreaterThan(0.2);
	view.press("Go");
	view.wait(60);
	expect(box.BackgroundColor3.ToHex()).toBe("ff0000");
	const steps = ["box", "box on", "box now"];
	const snap = show(css, () => {
		const { useState } = require("@rbxts/react") as { useState: (value: number) => [number, (next: number) => void] };
		const [step, setStep] = useState(0);
		return h("div", { class: "page" }, h("button", { onClick: () => setStep(step + 1) }, "Go"), h("div", { id: "box", class: steps[step] }));
	});
	snap.press("Go");
	snap.wait(60);
	snap.press("Go");
	for (const wait of [0, 60, 300]) {
		snap.wait(wait);
		expect(snap.get("box").BackgroundColor3.ToHex()).toBe("0000ff");
		expect(snap.get("box").BackgroundTransparency).toBe(0);
	}
});

test("a boolean data attribute matches its written value", () => {
	const view = show(`.a { width: 10px; height: 10px; } .a[data-on="true"] { width: 50px; }`, () => [
		h("div", { id: "yes", class: "a", "data-on": true }), h("div", { id: "no", class: "a", "data-on": false }),
	]);
	expect(view.at("yes")[2]).toBe(50);
	expect(view.at("no")[2]).toBe(10);
});

test("a border, an outline or a handler that comes later does not rebuild what is inside", () => {
	const css = `.card { width: 200px; height: 60px; } .card.on { border: 2px solid #ff0000; outline: 3px solid #00ff00; outline-offset: 4px; }`;
	const view = show(css, toggle((on) => [h("div", { id: "card", class: on ? "card on" : "card" }, h("p", { id: "text" }, "Hello"))]));
	const [card, text] = [view.get("card"), view.get("text")];
	view.press("Go");
	expect(view.get("card")).toBe(card);
	expect(view.get("text")).toBe(text);
	const strokes = (card as unknown as { GetChildren(): Record<string, any>[] }).GetChildren().filter((child) => child.ClassName === "UIStroke");
	expect(strokes.map((stroke) => [stroke.Thickness, stroke.Color.ToHex(), stroke.BorderOffset.Offset]).sort()).toEqual([[2, "ff0000", 0], [3, "00ff00", 4]]);
	const handler = show(css, toggle((on) => [h("div", { id: "card", class: "card", onClick: on ? undefined : () => {} }, h("p", { id: "text" }, "Hello"))]));
	const before = handler.get("text");
	handler.press("Go");
	expect(handler.get("text")).toBe(before);
});

test("an invisible element keeps its place, and one that is gone gives it back", () => {
	const css = `.col { display: flex; flex-direction: column; } .a, .b { width: 40px; height: 30px; background: #ff0000; } .veil { visibility: hidden; } .gone { display: none; }`;
	const at = (name: string) => {
		const view = show(css, toggle((on) => [h("div", { id: "col", class: "col" }, h("div", { id: "a", class: on ? `a ${name}` : "a" }), h("div", { id: "b", class: "b" }))]));
		const start = view.at("b")[1];
		view.press("Go");
		const moved = view.at("b")[1] - start;
		const seen = view.get("a")?.BackgroundTransparency;
		view.press("Go");
		return [moved, seen, view.at("b")[1] - start];
	};
	expect(at("veil")).toEqual([0, 1, 0]);
	expect(at("gone").filter((value) => typeof value === "number" && value !== 1)).toEqual([-30, 0]);
});

test("a stretched item has a height for its children, and an item with its own height keeps it", () => {
	const view = show(`.row { display: flex; width: 300px; height: 120px; } .side { width: 100px; } .fill { width: 20px; height: 100%; } .own { width: 50px; height: 30px; }`, () =>
		h("div", { class: "row" }, h("div", { id: "side", class: "side" }, h("div", { id: "fill", class: "fill" })), h("div", { id: "own", class: "own" })));
	expect(view.at("side")[3]).toBe(120);
	expect(view.at("fill")[3]).toBe(120);
	expect(view.at("own")[3]).toBe(30);
});

test("a relative width with an aspect ratio gets its height from it", () => {
	const view = show(`.box { position: relative; width: 320px; height: 400px; } .pic { position: absolute; left: 0; top: 0; width: 100%; aspect-ratio: 16 / 9; }`, () =>
		h("div", { class: "box" }, h("div", { id: "pic", class: "pic" })));
	expect(view.at("pic").slice(2)).toEqual([320, 180]);
});

test("a minimum height centers its content", () => {
	const view = show(`.box { display: flex; flex-direction: column; justify-content: center; align-items: center; width: 200px; min-height: 100px; } .in { width: 40px; height: 20px; }`, () =>
		h("div", { id: "box", class: "box" }, h("div", { id: "in", class: "in" })));
	const [box, inner] = [view.at("box"), view.at("in")];
	expect(box[3]).toBe(100);
	expect([inner[0] - box[0], inner[1] - box[1]]).toEqual([80, 40]);
});

test("a class moves an element in a list at once, without a transition", () => {
	const view = show(`.box { width: 40px; height: 20px; background: #ff0000; } .down { transform: translateY(6px); }`, toggle((on) => [h("div", { id: "box", class: on ? "box down" : "box" })]));
	const start = view.at("box")[1];
	view.press("Go");
	expect(view.at("box")[1] - start).toBe(6);
});

test("a delay written after the shorthand counts", () => {
	const view = show(`.box { width: 40px; height: 20px; opacity: 1; background: #000000; transition: background-color 100ms linear; transition-delay: 200ms; } .on { background: #ffffff; }`,
		toggle((on) => [h("div", { id: "box", class: on ? "box on" : "box" })]));
	view.press("Go");
	view.wait(150);
	expect(view.get("box").BackgroundColor3.ToHex()).toBe("000000");
	view.wait(250);
	expect(view.get("box").BackgroundColor3.ToHex()).toBe("ffffff");
});

test("a drawn icon keeps one line thickness at small sizes", () => {
	const view = show(`.s { width: 16px; height: 16px; color: #ff0000; } .m { width: 20px; height: 20px; color: #ff0000; }`, () =>
		[h("svg", { id: "s", class: "s", "data-icon": "check" }), h("svg", { id: "m", class: "m", "data-icon": "check" })]);
	for (const [id, line] of [["s", 1], ["m", 2]] as const) {
		const lines = collectInstances(view.get(id) as never, (node): node is GuiObject => node instanceof GuiObject && node.BackgroundColor3.ToHex() === "ff0000" && node.BackgroundTransparency < 1);
		expect(lines.length).toBeGreaterThan(0);
		for (const part of lines) expect(Math.min(part.AbsoluteSize.X, part.AbsoluteSize.Y)).toBeCloseTo(line, 1);
	}
});

test("the list in front scrolls, whichever the pointer entered first", () => {
	const view = show(`.box { position: relative; width: 200px; height: 200px; } .list { position: absolute; inset: 0; overflow-y: auto; } .front { z-index: 5; }`, () =>
		h("div", { class: "box" }, h("div", { id: "front", class: "list front" }), h("div", { id: "back", class: "list" })));
	const [front, back] = [view.get("front") as ScrollingFrame, view.get("back") as ScrollingFrame];
	act(() => { front.MouseEnter.Fire(5, 5); back.MouseEnter.Fire(5, 5); });
	expect([front.ScrollingEnabled, back.ScrollingEnabled]).toEqual([true, false]);
	act(() => { front.MouseLeave.Fire(5, 5); });
	expect(back.ScrollingEnabled).toBe(true);
});

const childOf = (node: unknown, className: string) => (node as { FindFirstChildOfClass(name: string): Record<string, any> | undefined }).FindFirstChildOfClass(className);

test("hover, focus and a class can move an element without rebuilding it", () => {
	const css = `.a { height: 30px; } .a:hover { transform: translateY(-2px); } .a:active { transform: translateY(0); }
		.f { width: 200px; height: 30px; transition: all 200ms; } .f:focus { transform: translateY(-1px); }
		.p { height: 40px; transition: all 200ms linear; } .p.on { transform: translateX(10px); }`;
	const view = show(css, toggle((on) => [h("button", { id: "a", class: "a" }, "Save"), h("input", { id: "f", class: "f" }), h("div", { id: "p", class: on ? "p on" : "p" }, h("i", { id: "in" }, "x"))]));
	const [a, f, inner] = [view.get("a"), view.get("f"), view.get("in")];
	act(() => a.MouseEnter.Fire(1, 1));
	view.wait(20);
	expect(view.get("a")).toBe(a);
	act(() => (childOf(f, "TextBox") as unknown as { CaptureFocus(): void }).CaptureFocus());
	view.wait(20);
	expect(view.get("f")).toBe(f);
	view.press("Go");
	expect(view.get("in")).toBe(inner);
	view.wait(100);
	expect(view.at("p")[0]).toBeGreaterThan(2);
	expect(view.at("p")[0]).toBeLessThan(9);
});

test("a relative picture with a margin or a shift takes only its own height", () => {
	const view = show(`.col { width: 400px; } .pic { aspect-ratio: 2 / 1; } .m { margin-bottom: 8px; } .mv { transition: transform 200ms; } .end { height: 10px; }`, () =>
		h("div", { class: "col" }, h("div", { id: "one", class: "pic m" }), h("div", { id: "two", class: "pic mv" }), h("div", { id: "end", class: "end" })));
	expect(view.at("one")).toEqual([0, 0, 400, 200]);
	expect(view.at("two")).toEqual([0, 208, 400, 200]);
	expect(view.at("end")[1]).toBe(408);
});

test("a hidden control takes no input", () => {
	let clicks = 0;
	const view = show(`.hid { visibility: hidden; }`, () => [h("button", { id: "b", class: "hid", onClick: () => clicks++ }, "Secret"), h("div", { id: "mix", class: "hid" }, "loose ", h("b", {}, "bold")), h("input", { id: "i", class: "hid" })]);
	const button = view.get("b") as unknown as TextButton;
	act(() => button.Activated.Fire());
	expect([clicks, button.Active, button.Selectable]).toEqual([0, false, false]);
	expect(collectInstances(view.get("mix") as never, (node): node is TextLabel => node instanceof TextLabel).map((label) => label.TextTransparency)).toEqual([1, 1]);
	expect(childOf(view.get("i"), "TextBox")!.TextEditable).toBe(false);
});

test("a full width box in a narrow panel fades as a group, and growth does not rebuild it", () => {
	const css = `.panel { width: 300px; } .card { width: 100%; transition: opacity 200ms linear; } @starting-style { .card { opacity: 0; } } .tall { height: 1000px; }`;
	const view = show(css, toggle((on) => [h("div", { class: "panel" }, h("div", { id: "card", class: "card" }, h("p", { id: "text" }, "Hello"), h("div", { class: on ? "tall" : undefined })))]));
	const [card, text] = [view.get("card") as GuiObject & { GroupTransparency: number }, view.get("text")];
	expect(card.ClassName).toBe("CanvasGroup");
	expect(card.GroupTransparency).toBeGreaterThan(0.5);
	view.press("Go");
	view.wait(300);
	expect(card.GroupTransparency).toBe(0);
	expect(view.get("text")).toBe(text);
});

test("a row that scrolls keeps the height of its content", () => {
	const view = show(`.scroll { display: flex; width: 300px; height: 100px; overflow-y: auto; } .tall { width: 100px; } .in { height: 400px; }`, () =>
		h("div", { class: "scroll" }, h("div", { id: "tall", class: "tall" }, h("div", { class: "in" }))));
	expect(view.at("tall")[3]).toBe(400);
});

test("a box that can scale keeps its place while its width changes, on whole pixels", () => {
	const view = show(`.bar { position: absolute; left: 10px; top: 5px; width: 41px; height: 21px; transition: transform 200ms; } .bar.on { width: 300px; }`,
		toggle((on) => [h("div", { id: "bar", class: on ? "bar on" : "bar" })]));
	const { X, Y } = view.get("bar").Position;
	expect([X.Offset % 1, Y.Offset % 1]).toEqual([0, 0]);
	expect(view.at("bar")).toEqual([10, 5, 41, 21]);
	view.press("Go");
	for (const wait of [0, 100, 200]) {
		view.wait(wait);
		expect(view.at("bar")).toEqual([10, 5, 300, 21]);
	}
});

test("fixed grid columns wrap after the last one in a wider container", () => {
	const view = show(`.g { display: grid; grid-template-columns: repeat(3, 40px); gap: 4px; width: 400px; padding: 10px; } .c { height: 10px; }`, () =>
		h("div", { class: "g" }, [1, 2, 3, 4].map((n) => h("div", { id: `c${n}`, class: "c", key: n }))));
	expect([view.at("c3"), view.at("c4")]).toEqual([[98, 10, 40, 10], [10, 24, 40, 10]]);
});

test("a fade to transparent keeps its color when the element renders again, and shows the right one after", () => {
	const css = `.box { width: 80px; height: 40px; background: #ff0000; transition: background-color 200ms linear; } .s1 { background: transparent; } .s3 { background: rgba(0, 0, 0, 0.5); }`;
	const view = show(css, () => {
		const { useState } = require("@rbxts/react") as { useState: (value: number) => [number, (next: number) => void] };
		const [step, setStep] = useState(0);
		return h("div", { class: "page" }, h("button", { onClick: () => setStep(step + 1) }, "Go"), h("div", { id: "box", class: ["box", "box s1", "box s1", "box s3"][step], onClick: () => {} }));
	});
	view.press("Go");
	view.wait(60);
	view.press("Go");
	view.wait(200);
	expect(view.get("box").BackgroundColor3.ToHex()).toBe("ff0000");
	view.press("Go");
	view.wait(300);
	expect([view.get("box").BackgroundColor3.ToHex(), view.get("box").BackgroundTransparency]).toEqual(["000000", 0.5]);
});

test("a box that sizes to its content fades with its background and its absolute children", () => {
	const css = `@keyframes in { from { opacity: 0; } to { opacity: 1; } } .plate { position: relative; width: 200px; background: #0000ff; animation: in 200ms linear both; }
		.pin { position: absolute; top: -4px; right: -4px; width: 8px; height: 8px; background: #ff0000; } .over { position: relative; z-index: 1; height: 40px; }`;
	const view = show(css, () => [h("div", { id: "plate", class: "plate" }, h("div", { id: "pin", class: "pin" }), h("div", { class: "over" })), h("div", { id: "after", style: "height: 5px" })]);
	/** How much of a node is left after every group and its own fill. */
	const seen = (node: GuiObject) => {
		let alpha = 1 - node.BackgroundTransparency;
		for (let up: any = node; up !== undefined && up !== null; up = up.Parent) if (up.ClassName === "CanvasGroup") alpha *= 1 - up.GroupTransparency;
		return alpha;
	};
	const blue = collectInstances(view.root, (node): node is GuiObject => node instanceof GuiObject && node.BackgroundColor3.ToHex() === "0000ff" && node.BackgroundTransparency < 1)[0];
	expect([seen(blue), seen(view.get("pin"))].every((alpha) => alpha < 0.2)).toBe(true);
	view.wait(100);
	expect(seen(view.get("pin"))).toBeCloseTo(seen(blue), 2);
	view.wait(200);
	expect([seen(blue), seen(view.get("pin"))]).toEqual([1, 1]);
	expect(view.at("pin")).toEqual([196, -4, 8, 8]);
	expect(view.at("after")[1]).toBe(40);
});

test("calc() works inside translate, and an odd offset beside a share stays on whole pixels", () => {
	const view = show(`.box { position: relative; width: 390px; height: 100px; } .bar { position: absolute; left: 5px; top: 0; width: calc(20% - 5px); height: 10px; transition: transform 200ms; } .m { transform: translateX(calc(100% + 20px)); }`, () =>
		h("div", { class: "box" }, h("div", { id: "one", class: "bar" }), h("div", { id: "two", class: "bar m" })));
	expect(view.at("one")).toEqual([5, 0, 73, 10]);
	expect(view.at("two")).toEqual([98, 0, 73, 10]);
});

test("art inside a component goes behind a list with a negative z-index", () => {
	const Art = () => h("div", { id: "art", class: "art" });
	const css = `.box { position: relative; width: 200px; padding: 8px; } .art { position: absolute; left: 0; right: 0; bottom: 0; height: 40px; z-index: -1; background: #ff0000; } .row { height: 60px; background: #0000ff; }`;
	for (const height of ["", "height: 80px;"]) {
		const view = show(`${css} .box { ${height} }`, () => h("div", { id: "box", class: "box" }, h("div", { id: "row", class: "row" }), h(Art, {})));
		const front = stackAt(view.root, { x: 100, y: 60 }).filter((node) => node === view.get("art") || node === view.get("row"));
		expect(front).toEqual([view.get("row"), view.get("art")]);
	}
});

test("a long name gives way in a row and ends in an ellipsis", () => {
	const view = show(`.row { display: flex; width: 200px; gap: 8px; } .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }`, () =>
		h("div", { class: "row" }, h("span", { id: "name", class: "name" }, "A very long name that has to be cut somewhere"), h("span", { id: "count" }, "9/9")));
	const [name, count] = [view.at("name"), view.at("count")];
	expect(count[0] + count[2]).toBeCloseTo(200, 0);
	expect(name[2]).toBeCloseTo(count[0] - 8, 0);
	expect((view.get("name") as unknown as TextLabel).TextTruncate.Name).toBe("AtEnd");
});

test("a gradient places stops in pixels, holds a color between two places and reaches the corners when slanted", () => {
	const view = show(`div { width: 200px; height: 100px; } .px { background: linear-gradient(to right, #ff0000 50px, #0000ff calc(50% + 10px)); }
		.held { background: linear-gradient(to right, #ff0000 0 40%, #0000ff 40% 100%); } .slant { background: linear-gradient(45deg, #ff0000, #0000ff); }
		.corner { background: linear-gradient(to top right, #ff0000 50%, #0000ff 50%); } .flat { background: linear-gradient(#ff0000, #0000ff); }`, () =>
		h("div", {}, ...["px", "held", "slant", "corner", "flat"].map((name) => h("div", { id: name, class: name }))));
	type Gradient = { Rotation: number; Scale: number; Color: { Keypoints: { Time: number }[] } };
	const gradient = (id: string) => (view.get(id) as unknown as { FindFirstChildOfClass(name: string): Gradient }).FindFirstChildOfClass("UIGradient");
	const times = (id: string) => gradient(id).Color.Keypoints.map((point) => Math.round(point.Time * 100) / 100);
	expect(times("px")).toEqual([0, 0.25, 0.55, 1]);
	expect(times("held")).toEqual([0, 0.4, 0.4, 1]);
	// The CSS line is (200 + 100) * sin 45 long. Roblox leaves the box after 100 / sin 45.
	expect(gradient("slant").Scale).toBeCloseTo(1.5, 3);
	// The middle color runs from the top left to the bottom right corner.
	expect(gradient("corner").Rotation).toBeCloseTo(360 - (Math.atan2(200, 100) * 180) / Math.PI, 3);
	expect(gradient("flat").Scale).toBe(1);
	view.handle.unmount();
});

test("a transition that starts together with its change plays from what was on screen", () => {
	const view = show(`.a { position: absolute; left: 0; top: 0; width: 20px; height: 20px; transform: translateX(40px); transition: transform 200ms linear; } .a.on { transform: none; transition: none; }`,
		toggle((on) => [h("div", { id: "a", class: on ? "a" : "a on" })]));
	expect(view.at("a")[0]).toBe(0);
	view.press("Go");
	view.wait(100);
	expect(view.at("a")[0]).toBeGreaterThan(5);
	expect(view.at("a")[0]).toBeLessThan(35);
	view.wait(200);
	expect(view.at("a")[0]).toBe(40);
	view.press("Go");
	expect(view.at("a")[0]).toBe(0);
	view.handle.unmount();
});

test("top and left move a relative box from its place without moving its neighbors", () => {
	const view = show(`.row { display: flex; } .box { width: 20px; height: 20px; } .off { position: relative; top: 6px; right: 4px; } .up { position: relative; } .on .up { top: -3px; }`,
		toggle((on) => [h("div", { class: on ? "row on" : "row" }, h("div", { id: "a", class: "box off" }), h("div", { id: "b", class: "box" }), h("div", { id: "c", class: "box up" }))]));
	const [bx, by] = view.at("b");
	expect(view.at("a")).toEqual([bx - 24, by + 6, 20, 20]);
	const before = view.get("c");
	view.press("Go");
	expect(view.at("c").slice(0, 2)).toEqual([bx + 20, by - 3]);
	expect(view.get("c")).toBe(before);
	view.handle.unmount();
});

test("a menu item that moves when pressed is as wide as the menu", () => {
	const view = show(`.menu { position: absolute; left: 10px; top: 10px; min-width: 160px; display: flex; flex-direction: column; } button { padding: 4px 8px; border: none; } .press:active { transform: translateY(1px); }`, () =>
		h("div", { class: "menu" }, h("button", { id: "a" }, "Show"), h("button", { id: "b", class: "press" }, "Show"), h("button", { id: "c" }, "A much longer line of text")));
	expect(view.at("c")[2]).toBeGreaterThan(160);
	expect(view.at("a")[2]).toBe(view.at("c")[2]);
	expect(view.at("b")[2]).toBe(view.at("c")[2]);
	view.handle.unmount();
});
