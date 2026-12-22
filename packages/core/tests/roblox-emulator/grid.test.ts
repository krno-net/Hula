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
