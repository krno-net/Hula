// Follow unequal fractional tracks from CSS parsing through native flex items.
import { expect, test } from "bun:test";
import { Enum, Folder, Instance, act } from "../../../emulator/index";
import { coreModule, useCore } from "./host-setup";

const columns = "minmax(0, 2fr) minmax(0, 1fr)";

useCore();

test("minmax tracks retain their distinct fractional weights", async () => {
	const { parseGridColumns } = await import("../../src/layout/grid");
	expect(parseGridColumns(columns)).toEqual({ columns: 2, fr: [2, 1], uniform: false });
});

test("repeat expands whole track lists and rejects oversized grids", async () => {
	const { parseGridColumns } = await import("../../src/layout/grid");
	expect(parseGridColumns("repeat(2, 1fr minmax(0, 2fr)) auto")?.fr).toEqual([1, 2, 1, 2, 0]);
	expect(parseGridColumns("repeat(1024, 1fr)")?.columns).toBe(1024);
	expect(parseGridColumns("repeat(513, 1fr 2fr)")).toBeUndefined();
	expect(parseGridColumns("repeat(0, 1fr)")).toBeUndefined();
});

test("grid children receive the corresponding 2:1 native grow ratios", () => {
	const { Hula, mount } = coreModule;
	const parent = new Folder("PlayerGui");
	let doc: InstanceType<typeof coreModule.DocumentRegistry> | undefined;
	const handle = mount(
		() => Hula.createElement(
			"div",
			{ class: "grid" },
			Hula.createElement("div", { id: "main" }),
			Hula.createElement("div", { id: "aside" }),
		),
		{
			parent: parent as unknown as Instance,
			css: [`.grid { display: grid; grid-template-columns: ${columns}; }`],
			onDocument: (current) => { doc = current; },
		},
	);

	try {
		for (const [id, weight] of [["main", 2], ["aside", 1]] as const) {
			const child = doc?.presence.getTarget(id) as unknown as Instance | undefined;
			expect(child?.FindFirstChildOfClass("UIFlexItem")).toMatchObject({
				FlexMode: Enum.UIFlexMode.Custom,
				GrowRatio: weight,
			});
		}
	} finally {
		act(() => handle.unmount());
	}
	expect(parent.Children).toHaveLength(0);
});

test("nth-child selects by position, step and distance from the end", async () => {
	const { matches, parseSelectorList } = await import("../../src/css/selector");
	const places = (selector: string) => [1, 2, 3, 4, 5, 6].filter((index) => parseSelectorList(selector)!.some((parsed) => matches(parsed, {
		tag: "li", classes: new Set(), attrs: new Map(), index, count: 6, root: false, hover: false, focus: false, focusVisible: false, active: false,
	} as never)));
	expect(places("li:nth-child(3)")).toEqual([3]);
	expect(places("li:nth-child(odd)")).toEqual([1, 3, 5]);
	expect(places("li:nth-child(3n + 2)")).toEqual([2, 5]);
	expect(places("li:nth-child(-n+2)")).toEqual([1, 2]);
	expect(places("li:nth-child(n+5)")).toEqual([5, 6]);
	expect(places("li:nth-last-child(2)")).toEqual([5]);
	expect(parseSelectorList("li:nth-child(what)")).toBeUndefined();
});
