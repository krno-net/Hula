// Exercise native layout and its audit without mounting a React tree.
import { afterEach, expect, test } from "bun:test";
import {
	Enum, Frame, Instance, ScreenGui, TextButton, TextLabel, UDim, UDim2, UIListLayout, UIScale, Vector2,
	auditRobloxTree, resetRobloxRuntime, solveRobloxTree,
} from "../../../emulator/index";

afterEach(resetRobloxRuntime);

test("wrapped labels on opposite sides of 56px keep distinct measurements in one solve", () => {
	const gui = new ScreenGui();
	function labelAt(width: number) {
		const label = new TextLabel();
		label.Text = "Play again";
		label.TextSize = 10;
		label.TextWrapped = true;
		label.Size = UDim2.fromOffset(width, 0);
		label.AutomaticSize = Enum.AutomaticSize.Y;
		label.Parent = gui;
		return label;
	}

	// Ten characters fit at 56px. Both widths round to the same whole pixel.
	const narrow = labelAt(55.9);
	const wide = labelAt(56.1);
	solveRobloxTree(gui, 1280, 720, 1);
	expect(narrow.TextBounds.Y).toBe(26);
	expect(wide.TextBounds.Y).toBe(13);
	expect(narrow.AbsoluteSize.Y).toBe(26);
	expect(wide.AbsoluteSize.Y).toBe(13);
});

test("a fixed one-frame layout clears the previous solve's feedback history", () => {
	const gui = new ScreenGui();
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	const parent = new Frame("Panel");
	parent.AutomaticSize = Enum.AutomaticSize.X;
	parent.Size = UDim2.fromOffset(0, 24);
	parent.Parent = gui;
	const child = new Frame("Content");
	child.Size = new UDim2(1, 10, 0, 24);
	child.Parent = parent;

	solveRobloxTree(gui, 1280, 720, 4);
	expect(auditRobloxTree(gui).errors.some((error) => error.includes("AutomaticSize feedback loop"))).toBe(true);

	child.Size = UDim2.fromOffset(80, 24);
	solveRobloxTree(gui, 1280, 720, 1);
	expect(parent.AbsoluteSize.X).toBe(80);
	expect(auditRobloxTree(gui).errors).toEqual([]);
});

test("layout listeners see final positions and sizes once, including nested offsets", () => {
	const gui = new ScreenGui();
	const panel = new Frame();
	panel.Position = UDim2.fromOffset(40, 30);
	panel.Size = UDim2.fromOffset(200, 80);
	panel.Parent = gui;
	const item = new Frame();
	item.Position = UDim2.fromOffset(7, 5);
	item.Size = UDim2.fromScale(1, 1);
	item.Parent = panel;
	const positions: number[][] = [];
	item.GetPropertyChangedSignal("AbsolutePosition").Connect(() => {
		positions.push([item.AbsolutePosition.X, item.AbsolutePosition.Y, item.AbsoluteSize.X, panel.AbsoluteSize.X]);
	});
	solveRobloxTree(gui, 800, 600);
	expect(positions).toEqual([[47, 35, 200, 200]]);
	panel.Position = UDim2.fromOffset(50, 30);
	panel.Size = UDim2.fromOffset(240, 80);
	solveRobloxTree(gui, 800, 600);
	expect(positions).toEqual([[47, 35, 200, 200], [57, 35, 240, 240]]);
});

test("UIScale on child nodes scales around AnchorPoint without teleporting AbsolutePosition away from pointer", () => {
	const gui = new ScreenGui();
	const btn = new TextButton();
	btn.Position = UDim2.fromOffset(820, 600);
	btn.Size = UDim2.fromOffset(60, 28);
	btn.AnchorPoint = new Vector2(0, 0);
	btn.Parent = gui;
	const btnScale = new UIScale();
	btnScale.Scale = 1.1;
	btnScale.Parent = btn;

	const handle = new Frame();
	handle.Position = UDim2.fromOffset(400, 600);
	handle.Size = UDim2.fromOffset(20, 20);
	handle.AnchorPoint = new Vector2(0.5, 0.5);
	handle.Parent = gui;
	const handleScale = new UIScale();
	handleScale.Scale = 1.2;
	handleScale.Parent = handle;

	solveRobloxTree(gui, 1280, 720, 2);

	// AnchorPoint (0, 0): top-left stays pinned at (820, 600), size scales to 66x30.8
	expect(btn.AbsolutePosition.X).toBeCloseTo(820, 1);
	expect(btn.AbsolutePosition.Y).toBeCloseTo(600, 1);
	expect(btn.AbsoluteSize.X).toBeCloseTo(66, 1);
	expect(btn.AbsoluteSize.Y).toBeCloseTo(30.8, 1);

	// AnchorPoint (0.5, 0.5): center stays pinned at (400, 600) while size grows from 20 to 24
	expect(handle.AbsoluteSize.X).toBeCloseTo(24, 1);
	expect(handle.AbsoluteSize.Y).toBeCloseTo(24, 1);
	expect(handle.AbsolutePosition.X + handle.AbsoluteSize.X / 2).toBeCloseTo(400, 1);
	expect(handle.AbsolutePosition.Y + handle.AbsoluteSize.Y / 2).toBeCloseTo(600, 1);
});

test("deeply nested UIListLayout solves child offsets accurately without exponential re-layout", () => {
	const gui = new ScreenGui();
	let parent: Instance = gui;
	const leaves: Frame[] = [];
	for (let depth = 0; depth < 12; depth++) {
		const box = new Frame(`Level${depth}`);
		box.Size = UDim2.fromOffset(300, 400);
		box.Parent = parent;
		const list = new UIListLayout();
		list.FillDirection = Enum.FillDirection.Vertical;
		list.Padding = new UDim(0, 4);
		list.Parent = box;

		const header = new Frame(`Header${depth}`);
		header.Size = UDim2.fromOffset(100, 10);
		header.LayoutOrder = 0;
		header.Parent = box;

		if (depth === 11) {
			const leaf = new Frame("Leaf");
			leaf.Size = UDim2.fromOffset(80, 12);
			leaf.LayoutOrder = 1;
			leaf.Parent = box;
			leaves.push(leaf);
		} else {
			const next = new Frame(`Wrap${depth}`);
			next.Size = UDim2.fromOffset(280, 380);
			next.LayoutOrder = 1;
			next.Parent = box;
			parent = next;
		}
	}

	const started = performance.now();
	solveRobloxTree(gui, 1280, 720, 1);
	const elapsedMs = performance.now() - started;

	// Each of the 12 levels offsets child #1 by 10px header + 4px gap = 14px -> 12 * 14 = 168px
	expect(leaves[0].AbsolutePosition.Y).toBeCloseTo(168, 1);
	expect(elapsedMs).toBeLessThan(100);
});
