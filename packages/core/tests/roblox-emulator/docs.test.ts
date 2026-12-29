// Exercise the native docs index and its overlays through the starter's public controls.
import { beforeAll, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
	act, auditRobloxTree, Enum, exportSnapshotHtml, Folder, game, type GuiObject, type SnapshotInstance,
	solveRobloxTree, TextBox, TextButton, UserInputService, Vector2,
} from "../../../emulator/index";
import { collectInstances, coreModule, findAllText, findGuiByTextSubstring, ROOT_DIR, useCore } from "./host-setup";

type DocsRegistry = InstanceType<typeof coreModule.DocumentRegistry>;
let docs: typeof import("../../../../examples/starter/src/client/Docs.tsx");
let catalog: typeof import("../../../../examples/starter/src/client/docs/catalog.ts");
const styles = path.join(ROOT_DIR, "examples/starter/src/shared/styles");
const css = fs.readdirSync(styles, { recursive: true }).filter(file => file.endsWith(".css")).sort()
	.map(file => fs.readFileSync(path.join(styles, file), "utf8"));

useCore();
beforeAll(async () => {
	docs = await import("../../../../examples/starter/src/client/Docs.tsx");
	catalog = await import("../../../../examples/starter/src/client/docs/catalog.ts");
});

test("Docs exposes 66 component links and switches the rendered theme both ways", () => {
	withDocs(1440, ({ ids, button, target, click }) => {
		const links = ids("docs-link-");
		expect(links).toHaveLength(66);
		expect(links).toContain("docs-link-typography");
		expect(links).toContain("docs-link-sidebar");
		for (const id of links) {
			const title = id.slice("docs-link-".length).replaceAll("-", " ");
			expect(findAllText(button(id)).toLowerCase()).toContain(title);
		}
		expect(target("docs-menu")).toBeUndefined();

		const ink = () => findGuiByTextSubstring(button("docs-link-accordion"), "Accordion")!.TextColor3.ToHex();
		const original = ink();
		click("docs-theme");
		expect(ink()).not.toBe(original);
		click("docs-theme");
		expect(ink()).toBe(original);
	});
});

test("Docs opens Accordion, shows code, advances to Alert and returns to the index", () => {
	withDocs(360, ({ click, ids, text, target }) => {
		click("docs-link-accordion");
		expect(ids("docs-link-")).toHaveLength(0);
		expect(text()).toContain("Is it accessible?");
		expect(text()).not.toContain("accordion-trigger");
		click("docs-code");
		expect(text()).toContain("accordion-trigger");
		click("docs-next");
		expect(text()).toContain("Heads up!");
		expect(text()).not.toContain("accordion-trigger");
		expect(target("docs-code")).toBeDefined();
		click("docs-home");
		expect(ids("docs-link-")).toHaveLength(66);
		expect(target("docs-code")).toBeUndefined();
	});
});

test("Docs search recovers from a long translated query and opens the selected result", () => {
	withDocs(320, ({ click, type, target, ids, text }) => {
		click("docs-search");
		expect(ids("docs-result-").length).toBeGreaterThan(1);
		type("Benachrichtigungseinstellungen für die Seitenleiste");
		expect(ids("docs-result-")).toHaveLength(0);
		press("Return");
		expect(target("docs-empty")).toBeDefined();
		type("");
		expect(target("docs-empty")).toBeUndefined();
		expect(ids("docs-result-").length).toBeGreaterThan(1);
		type("SiDeBaR");
		expect(ids("docs-result-")).toEqual(["docs-result-sidebar"]);
		click("docs-result-sidebar");
		expect(target("docs-query")).toBeUndefined();
		expect(target("docs-link-sidebar")).toBeUndefined();
		expect(target("sb-demo-toggle")).toBeDefined();
		click("sb-demo-toggle");
		expect(text()).toContain("Platform");
	});
});

test("Sidebar account actions open beside the profile in the dark documentation example", () => {
	withDocs(1440, ({ click, text, target, snapshot }) => {
		click("docs-theme");
		click("docs-link-sidebar");
		snapshot("sidebar-dark");
		click("sb-demo-profile");
		snapshot("sidebar-profile");
		const toggle = target("sb-demo-toggle")!;
		const team = target("sb-demo-team")!;
		expect(toggle.AbsolutePosition.X).toBeGreaterThan(team.AbsolutePosition.X + team.AbsoluteSize.X);
		expect(Math.abs(toggle.AbsolutePosition.Y - team.AbsolutePosition.Y)).toBeLessThan(12);
		const profile = target("sb-demo-profile")!;
		const menu = target("sb-demo-account-menu")!;
		expect(menu.AbsolutePosition.X).toBeGreaterThanOrEqual(profile.AbsolutePosition.X + profile.AbsoluteSize.X);
		expect(menu.AbsolutePosition.Y).toBeLessThan(profile.AbsolutePosition.Y);
		expect(text()).toContain("Upgrade to Pro");
		press("Escape");
		expect(text()).not.toContain("Upgrade to Pro");
	});
});

test("Docs ignores handled shortcuts, dismisses search and remounts with a fresh query", () => {
	withDocs(1280, ({ target, type }) => {
		searchShortcut(true);
		expect(target("docs-query")).toBeUndefined();
		searchShortcut(false);
		type("sidebar");
		press("Escape");
		expect(target("docs-query")).toBeUndefined();
		searchShortcut(false);
		type("accordion");
	});
	withDocs(1280, ({ target, query }) => {
		expect(target("docs-query")).toBeUndefined();
		searchShortcut(false);
		expect(query().Text).toBe("");
	});
});

test("Docs keeps the compact header reachable and toggles navigation at 320px", () => {
	withDocs(320, ({ button, click, text }) => {
		for (const id of ["docs-menu", "docs-home", "docs-search", "docs-theme"]) {
			const control = button(id);
			expect(control.AbsoluteSize.X).toBeGreaterThan(0);
			expect(control.AbsolutePosition.X).toBeGreaterThanOrEqual(0);
			expect(control.AbsolutePosition.X + control.AbsoluteSize.X).toBeLessThanOrEqual(320);
		}
		const index = text();
		click("docs-menu");
		expect(text()).not.toBe(index);
		click("docs-menu");
		expect(text()).toBe(index);
	});
});

test("Docs jumps to a section and follows keyboard search to the second match", () => {
	withDocs(1440, ({ click, target, type, text }) => {
		const main = target("docs-main")!;
		if (!main.IsA("ScrollingFrame")) throw new Error("Missing article scroll frame");
		click("jump-docs-all");
		expect(main.CanvasPosition.Y).toBeGreaterThan(0);
		click("docs-search");
		type("alert");
		press("Down");
		press("Return");
		expect(target("docs-query")).toBeUndefined();
		expect(text()).toContain("Delete account");
	});
});

test("Docs lists real registry dependencies for every installation command", () => {
	for (const { install } of catalog.entries) {
		if (!install) continue;
		expect(install.startsWith("bun run add ")).toBe(true);
		for (const item of install.slice("bun run add ".length).split(" ")) {
			expect(fs.existsSync(path.join(ROOT_DIR, "packages/cli/registry/components", item + ".css")), item).toBe(true);
		}
	}
});

test("Docs keeps the page arrows and search shortcut aligned with their labels", () => {
	for (const width of [320, 1024, 1440]) {
		withDocs(width, ({ button, target }) => {
			const arrow = button("docs-next");
			const title = target("docs-title")!;
			expect(arrow.AbsolutePosition.Y).toBeGreaterThanOrEqual(title.AbsolutePosition.Y);
			expect(arrow.AbsolutePosition.Y + arrow.AbsoluteSize.Y).toBeLessThanOrEqual(title.AbsolutePosition.Y + title.AbsoluteSize.Y);
			if (width < 540) return;
			const search = button("docs-search");
			const hint = findGuiByTextSubstring(search, "Ctrl K")!;
			expect(hint.AbsolutePosition.Y).toBeGreaterThanOrEqual(search.AbsolutePosition.Y);
			expect(hint.AbsolutePosition.Y + hint.AbsoluteSize.Y).toBeLessThanOrEqual(search.AbsolutePosition.Y + search.AbsoluteSize.Y);
		});
	}
});

test("Docs renders the index at desktop and phone widths, then opens every preview in order", () => {
	for (const width of [320, 1440]) {
		withDocs(width, ({ click, target, snapshot, text }) => {
			snapshot("index");
			if (width === 320) {
				click("docs-theme");
				snapshot("dark");
				click("docs-search");
				snapshot("search");
				return;
			}
			for (const entry of catalog.entries) {
				click("docs-next");
				expect(text()).toContain(entry.description);
				expect(target("docs-example")).toBeDefined();
				snapshot(entry.slug, ["sidebar", "accordion", "chart", "trace"].includes(entry.slug));
			}
			expect(target("docs-next")).toBeUndefined();
		});
	}
});

function withDocs(width: number, run: (ui: ReturnType<typeof controls>) => void) {
	const parent = new Folder("PlayerGui");
	game.Workspace.CurrentCamera.ViewportSize = new Vector2(width, 800);
	let doc!: DocsRegistry;
	const handle = coreModule.mount(docs.App, {
		parent: parent as unknown as Instance, css, className: "dark", scale: 1, onDocument: current => { doc = current; },
	});
	try {
		act(() => solveRobloxTree(parent, width, 800));
		solveRobloxTree(parent, width, 800);
		run(controls(parent, doc, width));
	} finally {
		act(() => handle.unmount());
	}
	expect(parent.Children).toHaveLength(0);
	expect(doc.presence.listTargets()).toHaveLength(0);
	expect(doc.controls.has("docs-search")).toBe(false);
	expect(doc.handles.has("docs-query")).toBe(false);
	expect(UserInputService.MouseIcon).toBe("");
}

function controls(root: Folder, doc: DocsRegistry, width: number) {
	const target = (id: string) => doc.presence.getTarget(id) as unknown as GuiObject | undefined;
	function button(id: string) {
		const node = target(id);
		if (!(node instanceof TextButton) || !node.Active || !node.Selectable || !node.Visible) {
			throw new Error(`Missing usable button #${id}`);
		}
		return node;
	}
	function query() {
		const host = target("docs-query");
		if (!host) throw new Error("Search is closed");
		const fields = collectInstances(host, (node): node is TextBox => node instanceof TextBox);
		expect(fields).toHaveLength(1);
		return fields[0]!;
	}
	return {
		target, button, query,
		snapshot(name: string, save = true) {
			act(() => solveRobloxTree(root, width, 800, 5));
			solveRobloxTree(root, width, 800, 5);
			const screen = root.Children[0]!;
			if (save) exportSnapshotHtml(screen as unknown as SnapshotInstance,
				path.join(ROOT_DIR, "packages/core/tests/out", `docs-${name}-${width}.html`), name);
			expect(auditRobloxTree(screen).errors, name).toEqual([]);
		},
		ids: (prefix: string) => doc.presence.listTargets().filter(id => id.startsWith(prefix)),
		text: () => findAllText(root),
		click: (id: string) => act(() => button(id).Activated.Fire()),
		type(value: string) {
			const field = query();
			act(() => field.CaptureFocus());
			act(() => { field.Text = value; });
		},
	};
}

function searchShortcut(processed: boolean) {
	UserInputService.setKeyDown(Enum.KeyCode.LeftControl, true);
	try {
		press("K", processed);
	} finally {
		UserInputService.setKeyDown(Enum.KeyCode.LeftControl, false);
	}
}

function press(key: "K" | "Escape" | "Return" | "Down", processed = false) {
	const input = { KeyCode: Enum.KeyCode[key] };
	act(() => UserInputService.fireInputBegan(input, processed));
	act(() => UserInputService.fireInputEnded(input, processed));
}
