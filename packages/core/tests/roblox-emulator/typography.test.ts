// Check the native properties Hula assigns without relying on simulated font metrics.
import { expect, test } from "bun:test";
import { Enum, Folder, TextBox, TextButton, TextLabel, act } from "../../../emulator/index";
import { collectInstances, coreModule, useCore } from "./host-setup";

const itemName = "Aleksandra Wiśniewska-Kowalczyk’s enchanted lantern";

useCore();

test("headings, body and button use the authored rem sizes, weights and unitless line heights", () => {
	const { createElement } = coreModule.Hula;
	withTypography(() => createElement("section", {},
		createElement("h1", {}, "Inventory"),
		createElement("h2", {}, "Equipment"),
		createElement("p", {}, "Choose an item"),
		createElement("button", {}, "Equip"),
	), `
		h1 { font-size: 1.5rem; font-weight: 600; line-height: 1.2; }
		h2 { font-size: 1.125rem; font-weight: 600; line-height: 1.3; }
		p { font-size: 1rem; font-weight: 400; line-height: 1.5; }
		button { font-size: 0.875rem; font-weight: 600; line-height: 1.4; }
	`, (parent) => {
		for (const [text, size, weight, multiplier] of [
			["Inventory", 24, Enum.FontWeight.SemiBold, 1.2],
			["Equipment", 18, Enum.FontWeight.SemiBold, 1.3],
			["Choose an item", 16, Enum.FontWeight.Regular, 1.5],
			["Equip", 14, Enum.FontWeight.SemiBold, 1.4],
		] as const) {
			const label = nativeText(parent, text);
			expect(label.ClassName).toBe(text === "Equip" ? "TextButton" : "TextLabel");
			expect(label.TextSize).toBe(size);
			expect(label.FontFace.Weight).toBe(weight);
			expect(label.LineHeight).toBeCloseTo(multiplier);
		}
	});
});

test("a narrow label wraps until nowrap and truncates only with ellipsis", () => {
	const rule = (style: string) => `p { width: 120px; margin: 0; overflow: hidden; ${style} }`;
	withTypography(() => coreModule.Hula.createElement("p", {}, itemName), rule(""), (parent, handle) => {
		function check(wrapped: boolean, truncate: TextLabel["TextTruncate"]) {
			const label = nativeText(parent, itemName);
			expect(label.ClassName).toBe("TextLabel");
			expect(label.Size.X.Scale).toBe(0);
			expect(label.Size.X.Offset).toBe(120);
			expect(label.TextWrapped).toBe(wrapped);
			expect(label.TextTruncate).toBe(truncate);
		}
		check(true, Enum.TextTruncate.None);
		act(() => handle.updateCss([rule("white-space: nowrap;")]));
		check(false, Enum.TextTruncate.None);
		act(() => handle.updateCss([rule("white-space: nowrap; text-overflow: ellipsis;")]));
		check(false, Enum.TextTruncate.AtEnd);
		act(() => handle.updateCss([rule("")]));
		check(true, Enum.TextTruncate.None);
	});
});

test("a block keeps the same text rules when a second child creates a loose text run", () => {
	const { createElement } = coreModule.Hula;
	const rule = (style: string) => `.item {
		width: 120px; font-size: 19px; line-height: 1.4; font-weight: 600;
		font-style: italic; text-align: right; color: #336699; ${style}
	}`;
	withTypography(() => createElement("section", {},
		createElement("div", { class: "item" }, itemName),
		createElement("div", { class: "item" }, itemName, createElement("div", {}, "Rare")),
	), rule(""), (parent, handle) => {
		function check(wrapped: boolean, truncate: TextLabel["TextTruncate"]) {
			const labels = collectInstances(parent, (node): node is TextLabel => node instanceof TextLabel && node.Text === itemName);
			expect(labels).toHaveLength(2);
			expect(labels.map(label => label.Size.X.Scale).sort()).toEqual([0, 1]);
			for (const label of labels) {
				expect(label.TextWrapped).toBe(wrapped);
				expect(label.TextTruncate).toBe(truncate);
				expect(label.TextSize).toBe(19);
				expect(label.FontFace.Style).toBe(Enum.FontStyle.Italic);
				expect(label.FontFace.Weight).toBe(Enum.FontWeight.SemiBold);
				expect(label.LineHeight).toBeCloseTo(1.4);
				expect(label.TextXAlignment).toBe(Enum.TextXAlignment.Right);
				expect(label.TextColor3.G).toBeCloseTo(0.4);
			}
		}
		check(true, Enum.TextTruncate.None);
		act(() => handle.updateCss([rule("white-space: nowrap; text-overflow: ellipsis;")]));
		check(false, Enum.TextTruncate.AtEnd);
		act(() => handle.updateCss([rule("white-space: pre;")]));
		check(false, Enum.TextTruncate.None);
	});
});

test("inline ellipsis shrinks beside a sibling only when the row has a width", () => {
	const { createElement } = coreModule.Hula;
	const rule = (width: string) => `.row { display: inline-flex; ${width} white-space: nowrap; text-overflow: ellipsis; }`;
	withTypography(() => createElement("div", { class: "row" }, itemName, createElement("span", {}, "Rare")),
		rule("width: 120px;"), (parent, handle) => {
			function check(constrained: boolean) {
				const label = nativeText(parent, itemName);
				expect(label.Size.X.Scale).toBe(0);
				expect(label.TextWrapped).toBe(false);
				expect(label.TextTruncate).toBe(constrained ? Enum.TextTruncate.AtEnd : Enum.TextTruncate.None);
				const flex = label.FindFirstChildOfClass("UIFlexItem");
				if (constrained) expect(flex).toMatchObject({ FlexMode: Enum.UIFlexMode.Shrink });
				else expect(flex).toBeUndefined();
			}
			check(true);
			act(() => handle.updateCss([rule("")]));
			check(false);
		});
});

test("the selected value and open options share typography and reserve space for glyphs", () => {
	const { createElement } = coreModule.Hula;
	withTypography(() => createElement("select", { value: "first" },
		createElement("option", { value: "first" }, "First"),
		createElement("option", { value: "second", disabled: true }, "Second"),
	), "select { width: 120px; font-size: 17px; font-weight: 600; line-height: 1.4; color: #336699; }", parent => {
		const selected = nativeText(parent, "First");
		const [button] = collectInstances(parent, (node): node is TextButton => node instanceof TextButton);
		act(() => button!.Activated.Fire());
		const disabled = nativeText(parent, "Second");
		for (const label of [selected, disabled]) {
			expect(label.TextSize).toBe(17);
			expect(label.FontFace.Weight).toBe(Enum.FontWeight.SemiBold);
			expect(label.LineHeight).toBeCloseTo(1.4);
			expect(label.TextColor3.G).toBeCloseTo(0.4);
			expect(label.TextWrapped).toBe(false);
			expect(label.TextTruncate).toBe(Enum.TextTruncate.AtEnd);
		}
		expect(disabled.TextTransparency).toBe(0.5);
	});
});

test("a color transition updates native paint without changing text fit", () => {
	const rule = (color: string) => `p { width: 120px; color: ${color}; transition: color 100ms linear; }`;
	withTypography(() => coreModule.Hula.createElement("p", {}, itemName), rule("#ff0000"), (parent, handle) => {
		expect(nativeText(parent, itemName).TextColor3.R).toBe(1);
		act(() => handle.updateCss([rule("#0000ff")]));
		const label = nativeText(parent, itemName);
		expect(label.TextColor3.R).toBe(0);
		expect(label.TextColor3.B).toBe(1);
		expect(label.TextWrapped).toBe(true);
	});
});

test("font weights map by hundreds, accept keywords and fall back to Regular for 650", () => {
	const { createElement } = coreModule.Hula;
	const weights = [
		["100", Enum.FontWeight.Thin], ["200", Enum.FontWeight.ExtraLight],
		["300", Enum.FontWeight.Light], ["400", Enum.FontWeight.Regular],
		["500", Enum.FontWeight.Medium], ["600", Enum.FontWeight.SemiBold],
		["700", Enum.FontWeight.Bold], ["800", Enum.FontWeight.ExtraBold],
		["900", Enum.FontWeight.Heavy], ["normal", Enum.FontWeight.Regular],
		["bold", Enum.FontWeight.Bold], ["650", Enum.FontWeight.Regular],
	] as const;
	withTypography(() => createElement("section", {},
		...weights.map(([value]) => createElement("p", { style: `font-weight: ${value}` }, value)),
	), "section { font-weight: 800; }", (parent) => {
		for (const [value, weight] of weights) {
			expect(nativeText(parent, value).FontFace.Weight).toBe(weight);
		}
	});
});

test("positive unitless line heights clamp to the native multiplier range", () => {
	const { createElement } = coreModule.Hula;
	withTypography(() => createElement("section", {},
		createElement("p", { style: "line-height: 0.5" }, "Compact"),
		createElement("p", { style: "line-height: 4" }, "Spacious"),
	), "p { font-size: 20px; }", (parent) => {
		expect(nativeText(parent, "Compact").LineHeight).toBe(0.75);
		expect(nativeText(parent, "Spacious").LineHeight).toBe(3);
	});
});

test("input and textarea apply control fonts but only textarea wraps and accepts multiple lines", () => {
	const { createElement } = coreModule.Hula;
	withTypography(() => createElement("section", {},
		createElement("input", { placeholder: "Name" }),
		createElement("textarea", { placeholder: "Description", value: itemName }),
	), "input, textarea { width: 120px; font-size: 18px; font-weight: 500; line-height: 1.6; }", (parent) => {
		const fields = collectInstances(parent, (node): node is TextBox => node instanceof TextBox);
		expect(fields).toHaveLength(2);
		for (const [placeholder, value, multiline] of [["Name", "", false], ["Description", itemName, true]] as const) {
			const field = fields.find((box) => box.PlaceholderText === placeholder)!;
			expect(field.Text).toBe(value);
			expect(field.TextSize).toBe(18);
			expect(field.FontFace.Weight).toBe(Enum.FontWeight.Medium);
			expect(field.LineHeight).toBeCloseTo(1.6);
			expect(field.TextWrapped).toBe(multiline);
			expect(field.MultiLine).toBe(multiline);
		}
	});
});

function withTypography(
	render: () => ReturnType<typeof coreModule.Hula.createElement>,
	css: string,
	check: (parent: Folder, handle: ReturnType<typeof coreModule.mount>) => void,
) {
	const parent = new Folder("PlayerGui");
	const handle = coreModule.mount(render, { parent: parent as unknown as Instance, css: [css], scale: 1 });
	try {
		check(parent, handle);
	} finally {
		act(() => handle.unmount());
	}
	expect(parent.Children).toHaveLength(0);
}

function nativeText(parent: Folder, text: string) {
	const matches = collectInstances(parent, (node): node is TextLabel => node instanceof TextLabel && node.Text === text);
	expect(matches).toHaveLength(1);
	return matches[0]!;
}
