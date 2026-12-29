// Check that uploaded icon sets resolve to the right sprite sheet area in the rendered native UI.
import { expect, test } from "bun:test";
import { Folder, act } from "../../../emulator/index";
import { collectInstances, coreModule, useCore } from "./host-setup";

type Sprite = Folder & { Image: string; ImageRectOffset: { X: number }; ImageRectSize: { X: number }; ImageColor3: { R: number; G: number; B: number } };

useCore();

const names = Array.from({ length: 5 }, (_, i) => `icon-${i}`);
const demo = {
	prefix: "lucide",
	sheets: ["rbxassetid://1", "rbxassetid://2"],
	names: [names.slice(0, 2).join(" "), [...names.slice(2), "x", "renamed=icon-3"].join(" ")],
	size: 48,
	cell: 52,
	columns: 2,
};

test("icons resolve by cell across sheets, by alias and by prefix", () => {
	const icons = new coreModule.IconRegistry();
	expect(icons.resolve("x")).toEqual({ kind: "glyph", value: "×" });
	icons.registerSet(demo);
	const at = (name: string) => {
		const icon = icons.resolve(name)!;
		return [icon.value, icon.rect?.offset.X, icon.rect?.offset.Y, icon.rect?.size.X];
	};
	expect(at("icon-0")).toEqual(["rbxassetid://1", 2, 2, 48]);
	expect(at("lucide:icon-3")).toEqual(["rbxassetid://1", 54, 54, 48]);
	expect(at("renamed")).toEqual(at("icon-3"));
	expect(at("icon-4")).toEqual(["rbxassetid://2", 2, 2, 48]);
	// "close" is Hula's own name for Lucide's "x".
	expect(at("close")).toEqual(["rbxassetid://2", 54, 2, 48]);
	expect(icons.resolve("tabler:icon-0")?.kind).toBe("glyph");
	icons.registerAsset("icon-0", "rbxassetid://9");
	expect(icons.resolve("icon-0")).toEqual({ kind: "image", value: "rbxassetid://9" });
});

test("a set registered after mounting replaces the glyph, takes the text color and keeps its own palette", () => {
	const { createElement } = coreModule.Hula;
	const icons = new coreModule.IconRegistry();
	const parent = new Folder();
	let handle!: ReturnType<typeof coreModule.mount>;
	act(() => {
		handle = coreModule.mount(
			createElement("div", {}, createElement("svg", { "data-icon": "x" }), createElement("svg", { "data-icon": "logos:mark" })),
			{ parent, css: ["div { color: #ff0000; } svg { width: 16px; height: 16px; }"], icons },
		);
	});
	const images = () => collectInstances(parent, (i): i is Sprite => i.ClassName === "ImageLabel");
	try {
		expect(images()).toHaveLength(0);
		act(() => {
			icons.registerSet(demo);
			icons.registerSet({ ...demo, prefix: "logos", names: ["mark"], palette: true });
		});
		const [close, mark] = images();
		expect([close.Image, close.ImageRectOffset.X, close.ImageRectSize.X]).toEqual(["rbxassetid://2", 54, 48]);
		const rgb = ({ ImageColor3: c }: Sprite) => [c.R, c.G, c.B];
		expect(rgb(close)).toEqual([1, 0, 0]);
		expect(rgb(mark)).toEqual([1, 1, 1]);
	} finally {
		act(() => handle.unmount());
	}
});
