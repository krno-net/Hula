// Plays real transitions and keyframes on a virtual clock and measures what a player would see.
import { beforeEach, expect, test } from "bun:test";
import {
	Enum, Folder, GuiObject, TextButton, act, ease, runningTweens, solveRobloxTree, stepFrame, services,
} from "../../../emulator/index";
import { setVirtualTime } from "../../../emulator/src/scheduler";
import { collectInstances, coreModule, useCore } from "./host-setup";

useCore();
beforeEach(() => setVirtualTime(true));

type Handle = ReturnType<typeof coreModule.mount>;

/** Mount CSS and a component, with helpers to press buttons, pass time and find an element by its background. */
function stage(css: string, App: () => unknown) {
	const parent = new Folder("motion");
	const handle: Handle = coreModule.mount(App as never, { parent, css: [css], scale: 1 } as never);
	const root = handle.screenGui as never;
	const solve = () => solveRobloxTree(root, 800, 600, 4);
	solve();
	return {
		handle,
		wait(ms: number) {
			for (let i = 0; i < Math.round(ms / (1000 / 60)); i++) {
				act(() => stepFrame());
				solve();
			}
		},
		press(text: string) {
			const button = collectInstances(root, (node): node is TextButton => node instanceof TextButton && node.Text === text)[0];
			act(() => button.Activated.Fire());
			solve();
		},
		box: (color: string) => collectInstances(root, (node): node is GuiObject => node instanceof GuiObject && node.BackgroundColor3.ToHex() === color)[0],
	};
}

const h = (...args: unknown[]) => (coreModule.Hula.createElement as (...given: unknown[]) => unknown)(...args);

function toggle(render: (on: boolean) => unknown[]) {
	return () => {
		const { useState } = require("@rbxts/react") as { useState: (value: boolean) => [boolean, (next: boolean) => void] };
		const [on, setOn] = useState(false);
		return h("div", { class: "row" }, h("button", { onClick: () => setOn(!on) }, "Go"), ...render(on));
	};
}

test("easing styles match the published curves", () => {
	const at = (style: keyof typeof Enum.EasingStyle, direction: keyof typeof Enum.EasingDirection, t: number) =>
		ease(t, Enum.EasingStyle[style] as never, Enum.EasingDirection[direction] as never);
	expect(at("Quad", "Out", 0.5)).toBeCloseTo(0.75);
	expect(at("Cubic", "InOut", 0.25)).toBeCloseTo(0.0625);
	expect(Math.max(...Array.from({ length: 100 }, (_, i) => at("Back", "Out", i / 100)))).toBeCloseTo(1.1, 2);
	for (const style of ["Linear", "Sine", "Quad", "Quart", "Quint", "Back", "Bounce", "Elastic", "Exponential", "Circular"] as const) {
		for (const direction of ["In", "Out", "InOut"] as const) {
			expect(at(style, direction, 0)).toBeCloseTo(0, 2);
			expect(at(style, direction, 1)).toBeCloseTo(1, 2);
		}
	}
});

test("translate moves an element in a row and leaves its neighbour and the row alone", () => {
	const view = stage(`
		.row { display: flex; width: 400px; }
		.a { width: 40px; height: 40px; background: #ff0000; transition: transform 200ms linear; }
		.a.on { transform: translate(100px, -8px); }
		.b { width: 40px; height: 40px; background: #00ff00; }
	`, toggle((on) => [h("div", { class: on ? "a on" : "a" }), h("div", { class: "b" })]));
	const [a, b] = [view.box("ff0000"), view.box("00ff00")];
	const start = a.AbsolutePosition, neighbour = b.AbsolutePosition;
	view.press("Go");
	view.wait(100);
	expect(a.AbsolutePosition.X - start.X).toBeCloseTo(50, -1);
	view.wait(200);
	expect(a.AbsolutePosition.X - start.X).toBe(100);
	expect(a.AbsolutePosition.Y - start.Y).toBe(-8);
	expect(b.AbsolutePosition).toBe(neighbour);
	view.handle.unmount();
});

test("a scale that first appears on a state change eases from the normal size", () => {
	const view = stage(`
		.a { width: 100px; height: 40px; background: #ff0000; transition: transform 200ms linear; }
		.a.on { transform: scale(1.5); }
	`, toggle((on) => [h("div", { class: on ? "a on" : "a" })]));
	const a = view.box("ff0000");
	view.press("Go");
	view.wait(100);
	expect(a.AbsoluteSize.X).toBeGreaterThan(115);
	expect(a.AbsoluteSize.X).toBeLessThan(135);
	view.wait(200);
	expect(a.AbsoluteSize.X).toBeCloseTo(150);
	view.press("Go");
	view.wait(300);
	expect(a.AbsoluteSize.X).toBeCloseTo(100);
	view.handle.unmount();
});

test("a delayed entry with fill both waits at its first stop, and keyframes can scale", () => {
	const view = stage(`
		@keyframes pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: scale(1); } }
		.a { width: 100px; height: 40px; background: #ff0000; animation: pop 200ms linear 200ms both; }
	`, () => h("div", {}, h("div", { class: "a" })));
	const a = view.box("ff0000") as GuiObject & { GroupTransparency: number };
	expect(a.GroupTransparency).toBe(1);
	view.wait(150);
	expect(a.GroupTransparency).toBe(1);
	expect(a.AbsoluteSize.X).toBeCloseTo(50);
	view.wait(150);
	expect(a.GroupTransparency).toBeCloseTo(0.5, 0);
	view.wait(200);
	expect(a.GroupTransparency).toBe(0);
	expect(a.AbsoluteSize.X).toBeCloseTo(100);
	expect(runningTweens()).toHaveLength(0);
	view.handle.unmount();
});

test("a dialog fades in from its starting style, fades out, then leaves", () => {
	const view = stage(`
		dialog { background: #ff0000; width: 200px; height: 100px; opacity: 0; transition: opacity 200ms linear, display 200ms allow-discrete; }
		dialog[open] { opacity: 1; }
		dialog::backdrop { background: rgb(0 0 0 / 0); transition: background-color 200ms linear; }
		dialog[open]::backdrop { background: rgb(0 0 0 / 0.5); }
		@starting-style { dialog[open] { opacity: 0; } dialog[open]::backdrop { background: rgb(0 0 0 / 0); } }
	`, () => h("div", {},
		h("button", { command: "show-modal", commandfor: "d" }, "Open"),
		h("dialog", { id: "d" }, h("button", { command: "close", commandfor: "d" }, "Close"), h("p", {}, "Body")),
	));
	for (let round = 0; round < 2; round++) {
		expect(view.box("ff0000")).toBeUndefined();
		view.press("Open");
		const dialog = view.box("ff0000") as GuiObject & { GroupTransparency: number };
		const backdrop = collectInstances(view.handle.screenGui as never, (node): node is TextButton => node instanceof TextButton && node.Name === "backdrop")[0];
		expect(dialog.GroupTransparency).toBe(1);
		view.wait(100);
		expect(dialog.GroupTransparency).toBeCloseTo(0.5, 0);
		expect(backdrop.BackgroundTransparency).toBeGreaterThan(0.6);
		view.wait(200);
		expect(dialog.GroupTransparency).toBe(0);
		expect(backdrop.BackgroundTransparency).toBeCloseTo(0.5, 1);
		view.press("Close");
		view.wait(100);
		expect(view.box("ff0000")).toBe(dialog);
		expect(dialog.GroupTransparency).toBeCloseTo(0.5, 0);
		view.wait(200);
	}
	view.handle.unmount();
});

test("an element that comes and goes leaves the ones after it in place", () => {
	const view = stage(".b { width: 40px; height: 40px; background: #00ff00; }",
		toggle((on) => [on && h("p", {}, "New"), h("div", { class: "b" })]));
	const b = view.box("00ff00");
	view.press("Go");
	expect(view.box("00ff00")).toBe(b);
	view.handle.unmount();
});

test("reduced motion follows the player's Roblox setting", () => {
	const css = `
		.a { width: 40px; height: 40px; background: #ff0000; transition: background-color 200ms linear; }
		.a.on { background: #0000ff; }
		@media (prefers-reduced-motion: reduce) { .a { transition: none; } }
	`;
	const App = toggle((on) => [h("div", { class: on ? "a on" : "a" })]);
	const moving = stage(css, App);
	moving.press("Go");
	expect(moving.box("0000ff")).toBeUndefined();
	moving.handle.unmount();
	services.GuiService.ReducedMotionEnabled = true;
	const still = stage(css, App);
	still.press("Go");
	expect(still.box("0000ff")).toBeDefined();
	still.handle.unmount();
});
