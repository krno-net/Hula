// Mount the starter component gallery and stress demo with their real stylesheets.
import { beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
	Enum,
	Folder,
	Frame,
	GuiObject,
	Instance,
	ScreenGui,
	ScrollingFrame,
	StringValue,
	TextBox,
	TextButton,
	UIPadding,
	UIScale,
	UserInputService,
	Vector2,
	advanceTasks,
	game,
	resetRobloxRuntime,
	auditRobloxTree,
	solveRobloxTree,
	ReactMock,
	act,
	createRoot,
	renderStats,
	resetRenderStats,
	type HostInstance,
	exportSnapshotHtml,
	type SnapshotInstance,
} from "../../../emulator/index";
import {
	ROOT_DIR, collectInstances, coreModule, findAllText, findButtonByText, findGuiByTextSubstring, useCore,
} from "./host-setup";

const STYLES_DIR = path.join(ROOT_DIR, "examples/starter/src/shared/styles");
const OUT_DIR = path.join(ROOT_DIR, "packages/core/tests/out");

let ComponentsMod: { Components: unknown };
let StressTestMod: { StressTest: unknown };

useCore();
beforeAll(async () => {
	ComponentsMod = await import("../../../../examples/starter/src/client/site/Components.tsx");
	StressTestMod = await import("../../../../examples/starter/src/client/site/StressTest.tsx");
});

function loadStylesFolder(dir: string, folderName = "styles"): { folder: Folder; count: number } {
	const folder = new Folder(folderName);
	let count = 0;
	const walk = (curDir: string, parent: Folder) => {
		const entries = fs.readdirSync(curDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) {
			const full = path.join(curDir, entry.name);
			if (entry.isDirectory()) {
				const sub = new Folder(entry.name);
				sub.Parent = parent;
				walk(full, sub);
			} else if (entry.name.endsWith(".css")) {
				const sv = new StringValue(entry.name.replace(/\.css$/, ""), fs.readFileSync(full, "utf8"));
				sv.Parent = parent;
				count++;
			}
		}
	};
	walk(dir, folder);
	return { folder, count };
}

function findFirstByName(root: Instance, name: string): Instance | undefined {
	if (root.Name === name) return root;
	for (const ch of root.Children) {
		const hit = findFirstByName(ch, name);
		if (hit) return hit;
	}
	return undefined;
}

function isEffectivelyVisible(node: Instance): boolean {
	let cur: Instance | undefined = node;
	while (cur) {
		if (cur instanceof GuiObject && !cur.Visible) return false;
		cur = cur.Parent;
	}
	return true;
}

function mountApp(component: unknown, viewportW = 2560, viewportH = 1440) {
	resetRobloxRuntime();
	resetRenderStats();
	game.Workspace.CurrentCamera.ViewportSize = new Vector2(viewportW, viewportH);

	const { folder: stylesFolder, count: sheetCount } = loadStylesFolder(STYLES_DIR);
	const screenGui = new ScreenGui("HulaTestGui");
	screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

	const root = createRoot(screenGui as unknown as HostInstance);
	const { HulaProvider } = coreModule;

	act(() => {
		root.render(
			ReactMock.createElement(
				HulaProvider,
				{ styles: stylesFolder as unknown as Instance, className: "dark", scale: "auto" },
				ReactMock.createElement(component as () => unknown),
			),
		);
	});

	// Initial layout pass + settle debounced viewport/AbsoluteSize effects + final layout pass
	solveRobloxTree(screenGui, viewportW, viewportH, 6);
	act(() => {
		advanceTasks(0.5);
	});
	solveRobloxTree(screenGui, viewportW, viewportH, 6);

	return { screenGui, sheetCount };
}

describe("Headless Full-App Integration: Component gallery", () => {
	test("mounts the registry gallery at 2560x1440 (1.33x auto-scale), passes all layout/GUI invariants with 0 errors, and exports HTML snapshot", () => {
		const t0 = performance.now();
		const { screenGui, sheetCount } = mountApp(ComponentsMod.Components, 2560, 1440);
		const mountMs = performance.now() - t0;

		expect(sheetCount).toBeGreaterThanOrEqual(50);
		const gallery = findAllText(screenGui);
		for (const name of ["sidebar", "resizable", "marker", "questionnaire", "context-menu", "bubble",
			"attachment", "code-block", "chart", "command", "carousel"]) {
			expect(gallery).toContain(`hula add ${name}`);
		}

		// Verify 1440p auto-scale -> 1.33x UIScale
		const scales = collectInstances(screenGui, (n): n is UIScale => n instanceof UIScale);
		expect(scales.length).toBeGreaterThanOrEqual(1);
		expect(scales[0].Scale).toBeCloseTo(1.33, 2);

		// Run full Roblox invariant audit
		const report = auditRobloxTree(screenGui);

		console.log(
			`[Components gallery mount] sheets=${sheetCount} mount+solve=${mountMs.toFixed(1)}ms ` +
				`guiObjects=${report.totalGuiObjects} visible=${report.visibleGuiObjects} canvasGroups=${report.canvasGroups} ` +
				`errors=${report.errors.length} warnings=${report.warnings.length}`,
		);
		if (report.errors.length > 0) {
			console.error("[Components Audit Errors]:\n  " + report.errors.join("\n  "));
		}

		// Export visual HTML snapshot before asserting so failures can also be inspected
		const snapshotPath = path.join(OUT_DIR, "components-preview.html");
		exportSnapshotHtml(
			screenGui as unknown as SnapshotInstance,
			snapshotPath,
			"Hula component gallery (2560x1440, 1.33x)",
		);
		expect(fs.existsSync(snapshotPath)).toBe(true);

		expect(report.totalGuiObjects).toBeGreaterThan(500);
		expect(report.errors).toEqual([]);
	});

	test("Hover & CursorManager: MouseEnter on .btn sets PointingHand, MouseLeave clears MouseIcon", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		const btn = findButtonByText(screenGui, "Delete account") ?? findButtonByText(screenGui, "Default");
		expect(btn).toBeDefined();

		expect(UserInputService.MouseIcon).toBe("");
		act(() => {
			btn!.MouseEnter.Fire(100, 100);
		});
		expect(UserInputService.MouseIcon).toBe("rbxasset://SystemCursors/PointingHand");

		act(() => {
			btn!.MouseLeave.Fire(0, 0);
		});
		expect(UserInputService.MouseIcon).toBe("");
	});

	test("Switch & Radio pseudos: .switch mounts ::after thumb in AbsoluteLayer and clicking toggles it; .radio toggles group", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		// Locate the "Airplane mode" switch via its sibling label
		const airplaneLabel = findGuiByTextSubstring(screenGui, "Airplane mode");
		expect(airplaneLabel).toBeDefined();
		const switchRow = airplaneLabel!.Parent?.Parent;
		const sw = switchRow ? collectInstances(switchRow, (n): n is TextButton => n instanceof TextButton)[0] : undefined;
		expect(sw).toBeDefined();

		const getThumb = (host: Instance) => {
			const absLayer = host.Children.find((c) => c.Name === "absolute-layer");
			// Filter out border-* lines to find the ::after thumb Frame
			return absLayer?.Children.find((c) => c instanceof Frame && !c.Name.startsWith("border-")) as Frame | undefined;
		};

		const thumbBefore = getThumb(sw!);
		expect(thumbBefore).toBeDefined();
		const bgBefore = sw!.BackgroundColor3.ToHex();
		const thumbPosBefore = `${thumbBefore!.Position.X.Scale}:${thumbBefore!.Position.X.Offset}`;

		act(() => {
			sw!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);

		const thumbAfter = getThumb(sw!);
		expect(thumbAfter).toBeDefined();
		const bgAfter = sw!.BackgroundColor3.ToHex();
		const thumbPosAfter = `${thumbAfter!.Position.X.Scale}:${thumbAfter!.Position.X.Offset}`;

		console.log(
			`[Switch Toggle] bg #${bgBefore} -> #${bgAfter}, thumb pos ${thumbPosBefore} -> ${thumbPosAfter}`,
		);
		expect(bgAfter !== bgBefore || thumbPosAfter !== thumbPosBefore).toBe(true);

		// Radio group test: locate the "Choose a plan" fieldset and click the "Pro" radio input
		const planLegend = findGuiByTextSubstring(screenGui, "Choose a plan");
		expect(planLegend).toBeDefined();
		const fieldset = planLegend!.Parent?.Parent;
		expect(fieldset).toBeDefined();
		const radioBtns = collectInstances(fieldset!, (n): n is TextButton => n instanceof TextButton).filter(
			(b) => b.Text.trim() === "" && findAllText(b) === "",
		);
		// 3 radio inputs: Free (defaultChecked), Pro, Enterprise
		expect(radioBtns.length).toBe(3);
		const freeRadio = radioBtns[0];
		const proRadio = radioBtns[1];
		expect(freeRadio.Children.find((c) => c.Name === "absolute-layer")?.Children.some((c) => c instanceof Frame)).toBe(true);

		act(() => {
			proRadio.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		// Checked "Pro" radio mounts its ::after dot inside absolute-layer, and "Free" unmounts its dot
		const proAbs = proRadio.Children.find((c) => c.Name === "absolute-layer");
		expect(proAbs?.Children.some((c) => c instanceof Frame)).toBe(true);
		const freeAbs = freeRadio.Children.find((c) => c.Name === "absolute-layer");
		expect(freeAbs?.Children.some((c) => c instanceof Frame) ?? false).toBe(false);
		const radioReport = auditRobloxTree(screenGui);
		expect(radioReport.errors).toEqual([]);
	});

	test("Dialog & AlertDialog: clicking trigger mounts modal in overlay with content-sized height (< 600px, not 100% viewport)", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		const overlay = findFirstByName(screenGui, "overlay") as Frame | undefined;
		expect(overlay).toBeDefined();

		// 1. Dialog ("Edit profile" trigger)
		const dialogTrigger = findButtonByText(screenGui, "Edit profile");
		expect(dialogTrigger).toBeDefined();

		act(() => {
			dialogTrigger!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 6);

		// Find the mounted dialog content in overlay
		const dialogTitle = findGuiByTextSubstring(overlay!, "Edit profile");
		expect(dialogTitle).toBeDefined();

		// Walk up from dialogTitle to the dialog box (direct child of backdrop or overlay with visible background)
		let dialogBox: GuiObject | undefined = dialogTitle;
		while (dialogBox && dialogBox.Parent && dialogBox.Parent !== overlay) {
			const p = dialogBox.Parent;
			if (p instanceof GuiObject && p.Parent === overlay) break;
			if (p instanceof GuiObject) dialogBox = p;
			else break;
		}
		expect(dialogBox).toBeDefined();
		// Dialog box height in scaled px must be content-sized (> 80px and < 600px), NOT 1440px viewport height!
		console.log(`[Dialog] mounted box "${dialogBox!.Name}" size=${Math.round(dialogBox!.AbsoluteSize.X)}x${Math.round(dialogBox!.AbsoluteSize.Y)}`);
		expect(dialogBox!.AbsoluteSize.Y).toBeGreaterThan(80);
		expect(dialogBox!.AbsoluteSize.Y).toBeLessThan(600);

		const dialogAudit = auditRobloxTree(screenGui);
		expect(dialogAudit.errors).toEqual([]);

		// Close Dialog via Cancel button in overlay and advance exit animation timer
		const cancelDialogBtn = findButtonByText(overlay!, "Cancel");
		expect(cancelDialogBtn).toBeDefined();
		act(() => {
			cancelDialogBtn!.Activated.Fire();
		});
		act(() => {
			advanceTasks(0.5);
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		expect(findGuiByTextSubstring(overlay!, "Make changes to your profile here.")).toBeUndefined();

		// 2. AlertDialog ("Delete account" trigger)
		const alertTrigger = findButtonByText(screenGui, "Delete account");
		expect(alertTrigger).toBeDefined();

		act(() => {
			alertTrigger!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 6);

		const alertTitle = findGuiByTextSubstring(overlay!, "Are you absolutely sure?");
		expect(alertTitle).toBeDefined();

		let alertBox: GuiObject | undefined = alertTitle;
		while (alertBox && alertBox.Parent && alertBox.Parent !== overlay) {
			const p = alertBox.Parent;
			if (p instanceof GuiObject && p.Parent === overlay) break;
			if (p instanceof GuiObject) alertBox = p;
			else break;
		}
		expect(alertBox).toBeDefined();
		console.log(`[AlertDialog] mounted box "${alertBox!.Name}" size=${Math.round(alertBox!.AbsoluteSize.X)}x${Math.round(alertBox!.AbsoluteSize.Y)}`);
		expect(alertBox!.AbsoluteSize.Y).toBeGreaterThan(60);
		expect(alertBox!.AbsoluteSize.Y).toBeLessThan(600);

		const alertAudit = auditRobloxTree(screenGui);
		expect(alertAudit.errors).toEqual([]);
	});

	test("Tabs & Accordion: clicking tab trigger switches panels; clicking accordion summary toggles open", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		// Tabs: Hula unmounts display:none / hidden panels
		expect(findGuiByTextSubstring(screenGui, "Make changes to your account here.")).toBeDefined();
		expect(findGuiByTextSubstring(screenGui, "Change your password here.")).toBeUndefined();

		const passwordTabBtn = findButtonByText(screenGui, "Password");
		expect(passwordTabBtn).toBeDefined();

		act(() => {
			passwordTabBtn!.Activated.Fire();
		});
		act(() => {
			advanceTasks(0.4);
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);

		expect(findGuiByTextSubstring(screenGui, "Make changes to your account here.")).toBeUndefined();
		expect(findGuiByTextSubstring(screenGui, "Change your password here.")).toBeDefined();

		// Accordion: first item starts open, second starts closed (unmounted)
		const styledSummaryBtn =
			collectInstances(screenGui, (n): n is TextButton => n instanceof TextButton).find((b) =>
				findAllText(b).includes("Is it styled?"),
			);
		expect(styledSummaryBtn).toBeDefined();

		expect(findGuiByTextSubstring(screenGui, "Yes. It is built on details and summary.")).toBeDefined();
		expect(findGuiByTextSubstring(screenGui, "Yes. It comes with styles that match the other components.")).toBeUndefined();

		act(() => {
			styledSummaryBtn!.Activated.Fire();
		});
		act(() => {
			advanceTasks(0.4);
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);

		expect(findGuiByTextSubstring(screenGui, "Yes. It comes with styles that match the other components.")).toBeDefined();
		// Single-mode accordion closes the first item when the second opens
		expect(findGuiByTextSubstring(screenGui, "Yes. It is built on details and summary.")).toBeUndefined();
	});

	test("Inputs & Textareas: mount TextBox inside padded Frame shell with 0 UIPadding on TextBox", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		const textBoxes = collectInstances(screenGui, (n): n is TextBox => n instanceof TextBox);
		expect(textBoxes.length).toBeGreaterThanOrEqual(5);

		// Verify textarea is present (MultiLine === true)
		const textareas = textBoxes.filter((tb) => tb.MultiLine);
		expect(textareas.length).toBeGreaterThanOrEqual(1);

		for (const tb of textBoxes) {
			// Parent must be a Frame shell
			expect(tb.Parent).toBeInstanceOf(Frame);
			// No non-zero UIPadding directly on TextBox
			const pad = tb.Children.find((c): c is UIPadding => c instanceof UIPadding);
			if (pad) {
				expect(pad.PaddingLeft.Offset).toBe(0);
				expect(pad.PaddingRight.Offset).toBe(0);
				expect(pad.PaddingTop.Offset).toBe(0);
				expect(pad.PaddingBottom.Offset).toBe(0);
			}
		}
	});

	test("ScrollManager isolation & Ctrl+Wheel zoom: inner ScrollingFrame disables outer; LeftControl disables all & zooms UIScale", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		const scrollers = collectInstances(screenGui, (n): n is ScrollingFrame => n instanceof ScrollingFrame);
		expect(scrollers.length).toBeGreaterThanOrEqual(2);

		// Find an outer and an inner ScrollingFrame (or two distinct ScrollingFrames)
		let outer = scrollers[0];
		let inner = scrollers[1];
		for (const cand of scrollers) {
			let p = cand.Parent;
			while (p) {
				if (p instanceof ScrollingFrame) {
					outer = p;
					inner = cand;
					break;
				}
				p = p.Parent;
			}
			if (inner === cand && outer !== inner) break;
		}
		expect(outer).not.toBe(inner);

		// Hover outer -> outer enabled, inner disabled
		act(() => {
			outer.MouseEnter.Fire(100, 100);
		});
		expect(outer.ScrollingEnabled).toBe(true);
		expect(inner.ScrollingEnabled).toBe(false);

		// Hover inner -> inner enabled, outer disabled
		act(() => {
			inner.MouseEnter.Fire(120, 120);
		});
		expect(inner.ScrollingEnabled).toBe(true);
		expect(outer.ScrollingEnabled).toBe(false);

		// Hold LeftControl -> ALL ScrollingFrames disabled
		act(() => {
			UserInputService.fireInputBegan({ KeyCode: Enum.KeyCode.LeftControl });
		});
		for (const sf of scrollers) {
			expect(sf.ScrollingEnabled).toBe(false);
		}

		// Ctrl + Wheel up -> zooms UIScale
		const scaleInst = collectInstances(screenGui, (n): n is UIScale => n instanceof UIScale)[0];
		expect(scaleInst).toBeDefined();
		const scaleBefore = scaleInst.Scale;

		act(() => {
			UserInputService.fireWheel(1);
		});
		solveRobloxTree(screenGui, 2560, 1440, 2);

		const scaleAfter = collectInstances(screenGui, (n): n is UIScale => n instanceof UIScale)[0].Scale;
		console.log(`[Ctrl+Wheel Zoom] UIScale ${scaleBefore} -> ${scaleAfter}`);
		expect(scaleAfter).toBeGreaterThan(scaleBefore);

		// Release LeftControl & leave scrollers -> ScrollingEnabled restored
		act(() => {
			UserInputService.fireInputEnded({ KeyCode: Enum.KeyCode.LeftControl });
			inner.MouseLeave.Fire(0, 0);
			outer.MouseLeave.Fire(0, 0);
		});
		for (const sf of scrollers) {
			expect(sf.ScrollingEnabled).toBe(true);
		}
	});

	test("Studio-reported regressions: Modal=true, Table Invoice header, Sheet non-CanvasGroup, Slider Active, NavMenu hover, Dropdown HorizontalFlex.Fill, DatePicker resize", () => {
		const { screenGui } = mountApp(ComponentsMod.Components, 2560, 1440);

		// 1. Table header "Invoice" must exist and have non-zero width (flex: 1 wrapper must not collapse)
		const invoiceHeader = findGuiByTextSubstring(screenGui, "Invoice");
		expect(invoiceHeader).toBeDefined();
		expect(invoiceHeader!.AbsoluteSize.X).toBeGreaterThan(20);

		// 1b. Auto-width column WITHOUT min-width (e.g. .demo-stack around "Open command menu") must NOT set HorizontalFlex.Fill
		const cmdBtn = findButtonByText(screenGui, "Open command menu");
		expect(cmdBtn).toBeDefined();
		const cmdParentList = cmdBtn!.Parent?.Children.find((c) => c.ClassName === "UIListLayout") as
			| { HorizontalFlex?: unknown }
			| undefined;
		expect(cmdParentList?.HorizontalFlex).toBe(Enum.UIFlexAlignment.None);
		expect(cmdBtn!.AbsoluteSize.X).toBeGreaterThan(cmdBtn!.TextBounds.X);

		// 2. ModalLayer backdrop sets Modal = true so first-person players can move/zoom cursor
		const openDialogBtn = findButtonByText(screenGui, "Edit profile");
		expect(openDialogBtn).toBeDefined();
		act(() => {
			openDialogBtn!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		const backdrop = collectInstances(screenGui, (n): n is TextButton => n instanceof TextButton && n.Name === "backdrop")[0];
		expect(backdrop).toBeDefined();
		expect((backdrop as unknown as { Modal?: boolean }).Modal).toBe(true);
		// Close dialog
		act(() => {
			backdrop!.Activated.Fire();
		});
		// It fades out first, and lets the pointer through while it does.
		expect((backdrop as unknown as { Modal?: boolean }).Modal).toBe(false);
		act(() => {
			advanceTasks(0.5);
		});
		expect(collectInstances(screenGui, (n): n is TextButton => n instanceof TextButton && n.Name === "backdrop")).toHaveLength(0);

		// 3. Top/Bottom Sheet must NOT use CanvasGroup (avoids 1024px VRAM blur)
		const topSheetBtn = findButtonByText(screenGui, "Top");
		expect(topSheetBtn).toBeDefined();
		act(() => {
			topSheetBtn!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		const overlay = collectInstances(screenGui, (n): n is Frame => n instanceof Frame && n.Name === "overlay")[0];
		const sheetModal = overlay?.Children.find((c) => c.Name === "modal");
		const sheetBox = sheetModal?.Children.find((c) => c.Name !== "backdrop");
		expect(sheetBox).toBeDefined();
		expect(sheetBox!.ClassName).toBe("Frame");
		const sheetBackdrop = sheetModal?.Children.find((c) => c.Name === "backdrop") as TextButton | undefined;
		act(() => {
			sheetBackdrop?.Activated.Fire();
		});

		// 4. Dropdown menu uses HorizontalFlex = Fill so items (including nested .dropdown-check) stretch full width
		const optionsBtn = findButtonByText(screenGui, "Options ▼");
		expect(optionsBtn).toBeDefined();
		act(() => {
			optionsBtn!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		const dropdownLists = collectInstances(overlay!, (n): n is Instance => n.ClassName === "UIListLayout");
		expect(dropdownLists.some((l) => (l as unknown as { HorizontalFlex?: unknown }).HorizontalFlex === Enum.UIFlexAlignment.Fill)).toBe(true);
		const profileItem = findButtonByText(overlay!, "Profile");
		const statusBarCheck = findButtonByText(overlay!, "Show status bar");
		const deleteItem = findButtonByText(overlay!, "Delete");
		expect(profileItem).toBeDefined();
		expect(statusBarCheck).toBeDefined();
		expect(deleteItem).toBeDefined();
		// All dropdown items (top-level & nested checkbox item) must stretch to the same full menu width
		expect(Math.abs(profileItem!.AbsoluteSize.X - deleteItem!.AbsoluteSize.X)).toBeLessThan(2);
		expect(Math.abs(statusBarCheck!.AbsoluteSize.X - deleteItem!.AbsoluteSize.X)).toBeLessThan(2);
		expect(profileItem!.AbsoluteSize.X).toBeGreaterThan(180);

		// Export interactive snapshot with Dropdown open so we can visually inspect it in Chromium
		exportSnapshotHtml(
			screenGui as unknown as SnapshotInstance,
			path.join(OUT_DIR, "interactive-preview.html"),
			"Hula — Interactive Dropdown Preview (2560x1440, 1.33x)",
		);

		// 5. Navigation Menu trigger opens popover on MouseEnter hover
		const navTrigger = findButtonByText(screenGui, "Products ▼");
		expect(navTrigger).toBeDefined();
		act(() => {
			navTrigger!.MouseEnter.Fire(200, 200);
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		const analyticsItem = findGuiByTextSubstring(overlay!, "Analytics");
		expect(analyticsItem).toBeDefined();

		// 6. DatePicker popover stays anchored (not jumping to (0,0)) after viewport resize
		const pickDateBtn = findButtonByText(screenGui, "Pick a date");
		expect(pickDateBtn).toBeDefined();
		act(() => {
			pickDateBtn!.Activated.Fire();
		});
		solveRobloxTree(screenGui, 2560, 1440, 4);
		const outerHost = screenGui.Children[0] as Frame;
		act(() => {
			outerHost.AbsoluteSize = new Vector2(1920, 1080);
			outerHost.GetPropertyChangedSignal("AbsoluteSize").Fire();
			advanceTasks(0.6);
		});
		solveRobloxTree(screenGui, 1920, 1080, 4);
		const calPopup = overlay!.Children.find((c) => c instanceof GuiObject && c.Visible) as GuiObject | undefined;
		expect(calPopup).toBeDefined();
		// Must not collapse to (0, 0) after resize
		expect(calPopup!.Position.X.Offset + calPopup!.Position.Y.Offset).toBeGreaterThan(0);

		// 7. Export dark-themed per-tab snapshots for visual inspection (Carousel, Dropdown, NavMenu, NumberInput, Table, Toast)
		const verifyDir = path.join(OUT_DIR, "verify");
		for (const tab of ["Carousel", "Dropdown", "Navigation Menu", "Number Input", "Table", "Toast"]) {
			const navBtn = findButtonByText(screenGui, tab);
			expect(navBtn).toBeDefined();
			act(() => {
				navBtn!.Activated.Fire();
			});
			solveRobloxTree(screenGui, 1920, 1080, 4);
			if (tab === "Dropdown") {
				const btn = findButtonByText(screenGui, "Options ▼");
				if (btn) act(() => btn.Activated.Fire());
				solveRobloxTree(screenGui, 1920, 1080, 4);
			} else if (tab === "Navigation Menu") {
				const btn = findButtonByText(screenGui, "Products ▼");
				if (btn) act(() => btn.MouseEnter.Fire(300, 300));
				solveRobloxTree(screenGui, 1920, 1080, 4);
			}
			const slug = tab.toLowerCase().replace(/\s+/g, "-");
			exportSnapshotHtml(screenGui as unknown as SnapshotInstance, path.join(verifyDir, `${slug}.html`), `Hula — ${tab}`);
		}
	});
});

describe("Headless Full-App Integration: StressTest (120 buttons + 24 churn cards)", () => {
	test("mounts StressTest, exports HTML snapshot, and audits Roblox GUI invariants", () => {
		const t0 = performance.now();
		const { screenGui } = mountApp(StressTestMod.StressTest, 2560, 1440);
		const mountMs = performance.now() - t0;

		const report = auditRobloxTree(screenGui);
		console.log(
			`[StressTest mount] mount+solve=${mountMs.toFixed(1)}ms ` +
				`guiObjects=${report.totalGuiObjects} visible=${report.visibleGuiObjects} canvasGroups=${report.canvasGroups} ` +
				`errors=${report.errors.length}`,
		);
		if (report.errors.length > 0) {
			console.error("[StressTest Audit Errors]:\n  " + report.errors.join("\n  "));
		}

		const snapshotPath = path.join(OUT_DIR, "stress-preview.html");
		exportSnapshotHtml(
			screenGui as unknown as SnapshotInstance,
			snapshotPath,
			"Hula — StressTest (120 Buttons + 24 Churn Cards, 2560x1440)",
		);
		expect(fs.existsSync(snapshotPath)).toBe(true);
		expect(report.errors).toEqual([]);
	});

	test("Hover memoization & 60 FPS budget: sweeps 20 buttons in 120-button HoverGrid", () => {
		const { screenGui } = mountApp(StressTestMod.StressTest, 2560, 1440);

		// Find the 120 buttons in HoverGrid ("Item 1" .. "Item 120")
		const gridButtons = collectInstances(screenGui, (n): n is TextButton => n instanceof TextButton).filter((b) =>
			/^Item \d+$/.test(b.Text.trim() || findAllText(b)),
		);
		expect(gridButtons.length).toBe(120);

		// Sweep MouseEnter + MouseLeave across 20 buttons (40 toggles)
		resetRenderStats();
		const sweepStart = performance.now();
		const SWEEP_COUNT = 20;
		for (let i = 0; i < SWEEP_COUNT; i++) {
			const btn = gridButtons[i];
			act(() => {
				btn.MouseEnter.Fire(100 + i * 10, 200);
			});
			act(() => {
				btn.MouseLeave.Fire(0, 0);
			});
		}
		const sweepMs = performance.now() - sweepStart;
		const toggles = SWEEP_COUNT * 2;
		const rendersPerToggle = renderStats.componentRenders / toggles;
		const msPerToggle = sweepMs / toggles;

		console.log(
			`[StressTest Hover Sweep] ${SWEEP_COUNT} buttons (${toggles} toggles): ` +
				`total=${sweepMs.toFixed(2)}ms avg=${msPerToggle.toFixed(3)}ms/toggle ` +
				`componentRenders=${renderStats.componentRenders} (${rendersPerToggle.toFixed(2)}/toggle) ` +
				`memoBailouts=${renderStats.memoBailouts} hostUpdates=${renderStats.hostUpdates}`,
		);

		// Memoization must isolate hover to the single hovered button (not the 120-button tree!)
		expect(rendersPerToggle).toBeLessThanOrEqual(4);
		// Wall-clock time per hover toggle must be well under 16.6ms (60 FPS budget)
		expect(msPerToggle).toBeLessThan(16.6);
	});
});
