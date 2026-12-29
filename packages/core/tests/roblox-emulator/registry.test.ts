// Exercise the installed components through their starter fixtures and real styles.
import { beforeAll, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
	act, advanceTasks, auditRobloxTree, Enum, exportSnapshotHtml, Folder, game, GuiObject, type SnapshotInstance,
	solveRobloxTree, TextBox, TextButton, UserInputService, Vector2,
} from "../../../emulator/index";
import { collectInstances, coreModule, findAllText, findButtonByText, findGuiByTextSubstring, ROOT_DIR, useCore } from "./host-setup";

type Registry = InstanceType<typeof coreModule.DocumentRegistry>;
let library: typeof import("../../../../examples/starter/src/client/Library.tsx");
const styles = path.join(ROOT_DIR, "examples/starter/src/shared/styles");
const css = ["theme.css", "site.css", ...fs.readdirSync(path.join(styles, "components"))
	.filter(file => file.endsWith(".css")).map(file => `components/${file}`)]
	.map(file => fs.readFileSync(path.join(styles, file), "utf8"));

useCore();
beforeAll(async () => {
	library = await import("../../../../examples/starter/src/client/Library.tsx");
});

function fixture(
	name: keyof typeof library.Previews,
	run: (ui: ReturnType<typeof controls>, doc: Registry, snapshot: (state: string) => void) => void,
	width = 640,
) {
	const parent = new Folder("PlayerGui");
	game.Workspace.CurrentCamera.ViewportSize = new Vector2(width, 440);
	let doc!: Registry;
	const handle = coreModule.mount(library.Previews[name], {
		parent: parent as unknown as Instance, css, scale: 1, onDocument: current => { doc = current; },
	});
	const screen = handle.screenGui;
	function snapshot(state = "") {
		const label = state ? `${name}-${state}` : name;
		act(() => { solveRobloxTree(screen, width, 440, 6); });
		solveRobloxTree(screen, width, 440, 6);
		exportSnapshotHtml(screen as unknown as SnapshotInstance,
			path.join(ROOT_DIR, "packages/core/tests/out", `library-${label}-${width}.html`), `Hula • ${label}`);
		expect(auditRobloxTree(screen).errors).toEqual([]);
	}
	try {
		snapshot();
		run(controls(parent), doc, snapshot);
	} finally {
		act(() => handle.unmount());
	}
	expect(parent.Children).toHaveLength(0);
}

function controls(root: Folder) {
	return {
		root,
		text: () => findAllText(root),
		click(label: string) {
			const button = findButtonByText(root, label);
			if (!button) throw new Error(`Can't find "${label}" in ${findAllText(root)}`);
			act(() => button.Activated.Fire());
		},
		type(value: string) {
			const field = collectInstances(root, (node): node is TextBox => node instanceof TextBox)[0]!;
			act(() => {
				field.Text = value;
				field._notifyPropertyChanged("Text");
			});
		},
	};
}

function sidebarControls(doc: Registry) {
	function target(id: string) {
		const node: unknown = doc.presence.getTarget(id);
		if (!(node instanceof GuiObject) || !node.Visible) throw new Error(`Missing visible target #${id}`);
		return node;
	}
	function button(id: string) {
		const node = target(id);
		if (!(node instanceof TextButton) || !node.Active || !node.Selectable) throw new Error(`Unusable button #${id}`);
		return node;
	}
	return {
		target, button,
		click(id: string) {
			act(() => button(id).Activated.Fire());
			act(() => { advanceTasks(0.4); });
		},
		checkRows() {
			for (const id of ["sb-demo-playground", "sb-demo-models", "sb-demo-docs", "sb-demo-settings"]) {
				expect(Math.round(button(id).AbsoluteSize.Y), id).toBe(32);
			}
		},
	};
}

function openSidebarWithShortcut(text: () => string) {
	UserInputService.setKeyDown(Enum.KeyCode.LeftControl, true);
	try {
		act(() => UserInputService.fireInputBegan({ KeyCode: Enum.KeyCode.B }, true));
		expect(text()).not.toContain("Platform");
		act(() => UserInputService.fireInputBegan({ KeyCode: Enum.KeyCode.B }));
		expect(text()).toContain("Platform");
	} finally {
		UserInputService.setKeyDown(Enum.KeyCode.LeftControl, false);
	}
}

const accountItems = ["Upgrade to Pro", "Account", "Billing", "Notifications", "Log out"];

test("Sidebar groups toggle and the icon rail keeps the selected page", () => {
	fixture("Sidebar", ({ text }, doc, snapshot) => {
		const { button, click, checkRows } = sidebarControls(doc);
		for (const label of ["Platform", "Acme Inc", "History"]) expect(text()).toContain(label);
		expect(text()).not.toContain("Genesis");
		checkRows();
		const expandedWidth = button("sb-demo-playground").AbsoluteSize.X;

		click("sb-demo-playground");
		expect(text()).not.toContain("History");
		click("sb-demo-playground");
		expect(text()).toContain("History");
		click("sb-demo-models");
		expect(text()).toContain("Genesis");
		click("sb-demo-models-genesis");

		// The rail hides the submenu, so Genesis can only come from the content here.
		click("sb-demo-toggle");
		snapshot("rail");
		for (const label of ["Platform", "History"]) expect(text()).not.toContain(label);
		expect(text()).toContain("Genesis");
		checkRows();
		expect(button("sb-demo-playground").AbsoluteSize.X).toBeLessThan(expandedWidth);

		openSidebarWithShortcut(text);
		expect(text()).toContain("Genesis");
		click("sb-demo-toggle");
		expect(text()).not.toContain("Platform");
		click("sb-demo-toggle");
		expect(text()).toContain("Platform");
	}, 700);
});

test("Sidebar switches workspaces and expands the selected section from the icon rail", () => {
	fixture("Sidebar", ({ text }, doc, snapshot) => {
		const { click } = sidebarControls(doc);
		click("sb-demo-team");
		snapshot("teams");
		expect(text()).toContain("Startup");
		click("sb-demo-team-1");
		expect(text()).toContain("Acme Corp");
		expect(text()).not.toContain("Acme Inc");
		expect(text()).not.toContain("Free");
		click("sb-demo-toggle");
		expect(text()).not.toContain("Acme Corp");
		click("sb-demo-docs");
		expect(text()).toContain("Acme Corp");
		expect(text()).toContain("Tutorials");
		expect(text()).not.toContain("History");
	}, 700);
});

test("Sidebar account popup lists its actions and closes after Billing is selected", () => {
	fixture("Sidebar", ({ text }, doc, snapshot) => {
		const { click } = sidebarControls(doc);
		for (const label of accountItems) expect(text()).not.toContain(label);
		click("sb-demo-profile");
		snapshot("account");
		for (const label of accountItems) expect(text()).toContain(label);
		click("sb-demo-billing");
		expect(text()).toContain("Billing");
		for (const label of ["Upgrade to Pro", "Log out"]) expect(text()).not.toContain(label);
		expect(text()).toContain("Platform");
	}, 700);
});

test("Sidebar opens a separate narrow menu and dismisses it on selection", () => {
	fixture("Sidebar", ({ text }, doc, snapshot) => {
		const { click, checkRows, target } = sidebarControls(doc);
		expect(text()).not.toContain("Platform");
		openSidebarWithShortcut(text);
		click("sb-demo-toggle");
		expect(text()).not.toContain("Platform");
		click("sb-demo-toggle");
		snapshot("mobile");
		for (const label of ["Platform", "Acme Inc", "History"]) expect(text()).toContain(label);
		checkRows();

		// Toggling a group must leave the drawer open. Choosing a page closes it.
		click("sb-demo-playground");
		expect(text()).toContain("Platform");
		expect(text()).not.toContain("History");
		click("sb-demo-models");
		expect(text()).toContain("Genesis");
		click("sb-demo-models-genesis");
		expect(text()).not.toContain("Platform");
		expect(text()).toContain("Genesis");

		click("sb-demo-toggle");
		click("sb-demo-profile");
		snapshot("mobile-account");
		const profile = target("sb-demo-profile");
		const menu = target("sb-demo-account-menu");
		const drawer = profile.FindFirstAncestor("modal");
		if (!(drawer instanceof GuiObject)) throw new Error("Expected a modal drawer");
		expect(menu.Parent).toBe(drawer.Parent);
		expect(menu.ZIndex).toBeGreaterThan(drawer.ZIndex);
		expect(menu.AbsolutePosition.Y).toBeGreaterThanOrEqual(0);
		expect(menu.AbsolutePosition.Y + menu.AbsoluteSize.Y).toBeLessThanOrEqual(profile.AbsolutePosition.Y);
		expect(menu.AbsolutePosition.X + menu.AbsoluteSize.X).toBeLessThanOrEqual(360);
		for (const label of accountItems) expect(text()).toContain(label);
		click("sb-demo-billing");
		expect(text()).toContain("Billing");
		for (const label of ["Upgrade to Pro", "Platform"]) expect(text()).not.toContain(label);
	}, 360);
});

test("Command filters authored groups and reports an empty search", () => {
	fixture("Command", ({ type, click, text }) => {
		type("camp");
		expect(text()).not.toContain("East lookout");
		click("Willow camp Ctrl+J");
		type("unknown");
		expect(text()).toContain("No destinations found");
		expect(text()).toContain("Willow camp");
		type("");
		expect(text()).toContain("East lookout");
	});
});

test("Code Block numbers the diff and toggles wrapping", () => {
	fixture("CodeBlock", ({ click, text }) => {
		expect(text()).toContain("7 - local speed = 16");
		expect(text()).toContain("8 + local speed = 20");
		click("Wrap lines");
		expect(text()).toContain("Unwrap");
	});
});

test("Carousel controls wrap in both directions", () => {
	fixture("Carousel", ({ click, text }) => {
		expect(text()).toContain("1 / 3");
		click("‹");
		expect(text()).toContain("3 / 3");
		click("›");
		expect(text()).toContain("1 / 3");
	});
});

test("Attachment separates the card trigger from the remove action", () => {
	fixture("Attachment", ({ click, text }) => {
		click("");
		expect(text()).toContain("Routes from Willow camp");
		click("Remove");
		expect(text()).not.toContain("Expedition map");
		click("Restore map");
		expect(text()).toContain("Expedition map.pdf");
		expect(text()).not.toContain("Routes from Willow camp");
	});
});

test("Bubble reaction toggles without replacing the conversation", () => {
	fixture("Bubble", ({ click, text }) => {
		click("Like");
		expect(text()).toContain("Liked");
		click("Liked");
		expect(text()).toContain("Where should we meet?");
	});
});

test("Chart displays the selected group’s values and clears the tooltip", () => {
	fixture("Chart", ({ click, text }) => {
		const before = text();
		expect(before).toContain("Jun");
		click("Jan, Desktop 186, Mobile 80");
		expect(text()).not.toBe(before);
		expect(text()).toContain("Desktop 186 Mobile 80");
		click("Jan, Desktop 186, Mobile 80");
		expect(text()).toBe(before);
	});
});

test("Plain code uses one label and the copy callback receives the unmodified source", async () => {
	const { CodeBlock, CodeBlockContent, CodeBlockCopyButton } = await import("../../../../examples/starter/src/client/ui/code-block.tsx");
	const h = coreModule.Hula.createElement;
	const source = "local a = 1\r\n\r\nreturn a";
	const parent = new Folder("PlayerGui");
	let copied = "";
	const handle = coreModule.mount(() => h(CodeBlock, {},
		h(CodeBlockContent, {}, source),
		h(CodeBlockCopyButton, { value: source, onCopy: (value: string) => { copied = value; } }),
	), { parent: parent as unknown as Instance, css, scale: 1 });
	try {
		const { click, text } = controls(parent);
		expect(text()).toContain("local a = 1\n\nreturn a");
		click("Copy");
		expect(copied).toBe(source);
	} finally {
		act(() => handle.unmount());
	}
});

test("Resizable clamps both neighbors and stops tracking a released mouse", () => {
	fixture("Resizable", ({ root, text }) => {
		const handle = findButtonByText(root, "Resize panel, 40%")!;
		expect(handle).toBeDefined();
		act(() => handle.SelectionGained.Fire());
		act(() => UserInputService.fireInputBegan({ KeyCode: Enum.KeyCode.Right }));
		expect(text()).toContain("Map width: 45%");
		act(() => UserInputService.fireInputBegan({ KeyCode: Enum.KeyCode.Home }));
		expect(text()).toContain("Map width: 25%");
		act(() => handle.SelectionLost.Fire());
		const down = { UserInputType: Enum.UserInputType.MouseButton1, Position: new Vector2(160, 100) };
		const move = (x: number) => act(() => UserInputService.InputChanged.Fire({
			UserInputType: Enum.UserInputType.MouseMovement, Position: new Vector2(x, 100),
		} as never, false));
		act(() => handle.InputBegan.Fire(down as never));
		move(630);
		expect(text()).toContain("Map width: 75%");
		act(() => UserInputService.fireInputEnded({ UserInputType: Enum.UserInputType.MouseButton1 }));
		move(10);
		expect(text()).toContain("Map width: 75%");
	});
});

test("Questionnaire validates, restores answers, submits multiple choices and skips optional gear", () => {
	fixture("Questionnaire", ({ click, text, type }) => {
		click("Next");
		expect(text()).toContain("Choose an answer");
		click("Ridge");
		click("Next");
		expect(text()).toContain("What should we pack?");
		click("Lantern");
		click("Rope");
		click("Previous");
		click("Next");
		click("Submit");
		expect(text()).toContain("Ridge · Lantern, Rope");
		click("Plan again");
		type("Trailhead");
		click("Next");
		click("Skip");
		if (text().includes("Submit")) click("Submit");
		expect(text()).toContain("Trailhead · No extra gear");
	});
});

test("Marker combines a divider, a status and a separate action", () => {
	fixture("Marker", ({ click, text }) => {
		expect(text()).toContain("Today");
		expect(text()).toContain("Saved two waypoints");
		click("Show waypoints");
		expect(text()).toContain("East lookout and Willow camp");
		click("Hide waypoints");
		expect(text()).not.toContain("East lookout");
	});
});

test("Context Menu opens on secondary input and runs an action on the target", () => {
	fixture("ContextMenu", ({ root, text, click }) => {
		const target = findButtonByText(root, "Right click here")!;
		expect(target).toBeDefined();
		act(() => target.InputBegan.Fire({
			UserInputType: Enum.UserInputType.MouseButton2, Position: new Vector2(240, 180),
		} as never));
		click("Pin waypoint");
		expect(text()).toContain("Pinned");
		if (!text().includes("Set destination")) click("Right click here");
		click("Set destination");
		expect(text()).toContain("Route to east lookout");
	});
});

test("Controlled offcanvas sidebar requests a change without changing its parent's decision", async () => {
	const { SidebarProvider, Sidebar, SidebarTrigger, SidebarInset } = await import("../../../../examples/starter/src/client/ui/sidebar.tsx");
	const h = coreModule.Hula.createElement;
	const parent = new Folder("PlayerGui");
	const requests: boolean[] = [];
	const handle = coreModule.mount(() => h(SidebarProvider, {
		open: false, breakpoint: 0, onOpenChange: (open: boolean) => requests.push(open),
	}, h(Sidebar, { side: "right" }, "Private navigation"), h(SidebarInset, {}, h(SidebarTrigger, {}, "Show navigation"))),
	{ parent: parent as unknown as Instance, css, scale: 1 });
	try {
		const { click, text } = controls(parent);
		expect(text()).not.toContain("Private navigation");
		click("Show navigation");
		expect(requests).toEqual([true]);
		expect(text()).not.toContain("Private navigation");
	} finally {
		act(() => handle.unmount());
	}
});

test("Narrow fixtures fit the emulator layout constraints and release their hosts", () => {
	for (const name of Object.keys(library.Previews) as (keyof typeof library.Previews)[]) {
		fixture(name, ({ root, text }, doc) => {
			if (name === "Sidebar") {
				// The closed drawer can leave only the icon trigger on screen.
				const toggle = sidebarControls(doc).button("sb-demo-toggle");
				expect(toggle.AbsolutePosition.X + toggle.AbsoluteSize.X).toBeLessThanOrEqual(320);
				return;
			}
			expect(text().length).toBeGreaterThan(0);
			if (name === "Carousel") {
				const line = findGuiByTextSubstring(root, "Find a route")!;
				expect(line.TextWrapped).toBe(true);
				expect(line.AbsolutePosition.X + line.AbsoluteSize.X).toBeLessThanOrEqual(320);
			}
		}, 320);
	}
});

test("Custom slot elements retain the supplied action and the caller's content", async () => {
	const { BubbleContent } = await import("../../../../examples/starter/src/client/ui/bubble.tsx");
	const { AttachmentTrigger } = await import("../../../../examples/starter/src/client/ui/attachment.tsx");
	const { Marker } = await import("../../../../examples/starter/src/client/ui/marker.tsx");
	const h = coreModule.Hula.createElement;
	const events: string[] = [];
	const parent = new Folder("PlayerGui");
	const handle = coreModule.mount(() => h("section", {},
		h(BubbleContent, { render: h("button", { onClick: () => events.push("reply") }) }, "Reply"),
		h(AttachmentTrigger, { render: h("button", { onClick: () => events.push("open") }, "Open") }),
		h(Marker, { render: (props: Record<string, unknown>) => h("button", props), onClick: () => events.push("retry") }, "Retry"),
	), { parent: parent as unknown as Instance, css, scale: 1 });
	try {
		const { click } = controls(parent);
		for (const label of ["Reply", "Open", "Retry"]) click(label);
		expect(events).toEqual(["reply", "open", "retry"]);
	} finally {
		act(() => handle.unmount());
	}
});
