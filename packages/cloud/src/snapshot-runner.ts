// Headless Roblox UI Screenshot & Layout Auditor for @hula/cloud.
// Mounts a Hula project's real TSX + CSS through @hula/core and the headless Roblox layout solver,
// audits for parent/viewport overflow and collapsed controls, and snaps a PNG via headless Chromium.
// Usage: bun packages/cloud/src/snapshot-runner.ts <projectDir> <outPng> [width] [height]

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	registerEmulatorModules,
	startEmulatorSession,
	Workspace,
	StarterGui,
	Folder,
	GuiObject,
	Instance,
	Players,
	ReplicatedStorage,
	RunService,
	StringValue,
	Vector2,
	advanceTasks,
	solveRobloxTree,
	act,
	renderSnapshotHtml,
	type SnapshotInstance,
} from "../../emulator/index";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dir, "../../..");
const CHROMIUM_BIN = process.env.CHROMIUM_BIN ?? "/usr/bin/chromium";

const session = startEmulatorSession();
let coreModule: typeof import("../../core/src/index");

registerEmulatorModules(path.join(ROOT_DIR, "packages/core/src/index.ts"), () => coreModule);

function populateStylesFolder(stylesDir: string): Instance {
	const tsFolder = new Folder();
	tsFolder.Name = "TS";
	tsFolder.Parent = ReplicatedStorage;
	const stylesFolder = new Folder();
	stylesFolder.Name = "styles";
	stylesFolder.Parent = tsFolder;

	if (!fs.existsSync(stylesDir)) return stylesFolder;
	const walk = (dir: string, parentInst: Instance) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				const sub = new Folder();
				sub.Name = entry.name;
				sub.Parent = parentInst;
				walk(full, sub);
			} else if (entry.name.endsWith(".css")) {
				const sv = new StringValue();
				sv.Name = entry.name.replace(/\.css$/, "");
				sv.Value = fs.readFileSync(full, "utf8");
				sv.Parent = parentInst;
			}
		}
	};
	walk(stylesDir, stylesFolder);
	return stylesFolder;
}

interface LayoutIssue {
	kind: "overflow-x" | "overflow-y" | "offscreen" | "collapsed";
	node: string;
	detail: string;
}

function auditTree(root: Instance, width: number, height: number) {
	const issues: LayoutIssue[] = [];
	let guiObjects = 0;

	const walk = (node: Instance, parentGui: GuiObject | undefined, inScroll: boolean) => {
		const isGui = node instanceof GuiObject;
		if (isGui) {
			if (!node.Visible) return;
			guiObjects++;
			const pos = node.AbsolutePosition;
			const size = node.AbsoluteSize;
			const label = `${node.ClassName}("${node.Name}")`;

			// Flag overflow beyond parent container's right edge (catches e.g. width:100% <select> overflowing row)
			if (
				parentGui !== undefined &&
				parentGui.AbsoluteSize.X > 20 &&
				size.X > 0 &&
				size.Y > 0 &&
				parentGui.Name !== "shadow-layer" &&
				parentGui.Name !== "HulaPresenceOverlay"
			) {
				const pRight = parentGui.AbsolutePosition.X + parentGui.AbsoluteSize.X;
				const cRight = pos.X + size.X;
				if (cRight > pRight + 4 && !parentGui.ClipsDescendants) {
					issues.push({
						kind: "overflow-x",
						node: label,
						detail: `right edge ${Math.round(cRight)}px exceeds parent ${parentGui.Name} right ${Math.round(pRight)}px by ${Math.round(cRight - pRight)}px`,
					});
				}
				const pBottom = parentGui.AbsolutePosition.Y + parentGui.AbsoluteSize.Y;
				const cBottom = pos.Y + size.Y;
				if (!inScroll && cBottom > pBottom + 4 && !parentGui.ClipsDescendants) {
					issues.push({
						kind: "overflow-y",
						node: label,
						detail: `bottom edge ${Math.round(cBottom)}px exceeds parent ${parentGui.Name} bottom ${Math.round(pBottom)}px by ${Math.round(cBottom - pBottom)}px`,
					});
				}
			}

			// Viewport bounds check
			if (size.X > 4 && size.Y > 4 && (pos.X + size.X > width + 2 || pos.Y + size.Y > height + 2)) {
				issues.push({
					kind: "offscreen",
					node: label,
					detail: `rect (${Math.round(pos.X)},${Math.round(pos.Y)} ${Math.round(size.X)}x${Math.round(size.Y)}) extends past ${width}x${height} viewport`,
				});
			}

			// Zero-size visible interactive controls
			if ((node.ClassName === "TextButton" || node.ClassName === "TextBox") && (size.X < 2 || size.Y < 2)) {
				issues.push({
					kind: "collapsed",
					node: label,
					detail: `collapsed interactive control (${Math.round(size.X)}x${Math.round(size.Y)})`,
				});
			}
		}

		const nextInScroll = inScroll || node.ClassName === "ScrollingFrame";
		const nextParent = isGui ? node : parentGui;
		for (const child of node.GetChildren()) {
			walk(child, nextParent, nextInScroll);
		}
	};

	walk(root, undefined, false);
	return { guiObjects, issues: issues.slice(0, 40) };
}

async function main() {
	const t0 = performance.now();
	const projectDir = path.resolve(process.argv[2] ?? "");
	const outPng = path.resolve(process.argv[3] ?? "");
	const width = Number(process.argv[4] ?? "1280") || 1280;
	const height = Number(process.argv[5] ?? "720") || 720;

	if (!process.argv[2] || !process.argv[3] || !fs.existsSync(projectDir)) {
		console.log(JSON.stringify({ ok: false, error: "Invalid projectDir or outPng" }));
		process.exitCode = 1;
		return;
	}

	// Set mock viewport size
	Workspace.CurrentCamera.ViewportSize = new Vector2(width, height);

	coreModule = await import("../../core/src/index.ts");
	populateStylesFolder(path.join(projectDir, "src/shared/styles"));

	const entryCandidates = [
		path.join(projectDir, "src/shared/index.tsx"),
		path.join(projectDir, "src/client/main.client.tsx"),
		path.join(projectDir, "src/client/index.tsx"),
	];
	const entry = entryCandidates.find((p) => fs.existsSync(p));
	if (!entry) {
		console.log(JSON.stringify({ ok: false, error: "No TSX entry file found in project" }));
		process.exitCode = 1;
		return;
	}

	// Mount user TSX inside act()
	await act(async () => {
		await import(entry);
	});

	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui");
	const screenGui =
		playerGui.GetChildren().find((c) => c.ClassName === "ScreenGui") ??
		StarterGui.GetChildren().find((c) => c.ClassName === "ScreenGui");

	if (!screenGui) {
		const found = playerGui.GetChildren().map((c) => `${c.ClassName}(${c.Name})`);
		console.log(JSON.stringify({ ok: false, error: `Entry did not mount a ScreenGui into StarterGui or PlayerGui (PlayerGui children: ${found.join(", ")})` }));
		process.exitCode = 1;
		return;
	}

	// Solve layout + let mount effects (e.g. window centering, ResizeObservers) settle
	solveRobloxTree(screenGui, width, height);
	act(() => {
		advanceTasks(0.3);
		RunService.RenderStepped.Fire(0.016);
	});
	solveRobloxTree(screenGui, width, height);
	act(() => {
		RunService.RenderStepped.Fire(0.016);
	});
	solveRobloxTree(screenGui, width, height);

	const audit = auditTree(screenGui, width, height);

	// Render exact solved Roblox GUI to HTML and capture PNG via headless Chromium
	const rawHtml = renderSnapshotHtml(screenGui as unknown as SnapshotInstance, `Hula Snapshot (${width}x${height})`);
	// Make the HTML viewport fit exact WxH with a clean neutral Roblox-like backdrop (no extra margins)
	const cleanHtml = rawHtml.replace(
		"</head>",
		`<style>
			html, body { margin: 0 !important; padding: 0 !important; width: ${width}px; height: ${height}px; overflow: hidden !important; background: #9aa3ad !important; }
			.toolbar, .hud, h1, header.snap-header { display: none !important; }
			.stage, #stage, .viewport { margin: 0 !important; padding: 0 !important; border: none !important; box-shadow: none !important; border-radius: 0 !important; width: ${width}px !important; height: ${height}px !important; }
		</style></head>`,
	);

	const tmpHtml = path.join(os.tmpdir(), `hula-snap-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
	fs.writeFileSync(tmpHtml, cleanHtml, "utf8");
	fs.mkdirSync(path.dirname(outPng), { recursive: true });

	const tmpProfile = path.join(os.tmpdir(), `hula-snap-chrome-${process.pid}`);
	fs.mkdirSync(tmpProfile, { recursive: true });
	const chrome = spawnSync(
		CHROMIUM_BIN,
		[
			"--headless=new",
			"--no-sandbox",
			"--disable-gpu",
			"--disable-dev-shm-usage",
			"--disable-crash-reporter",
			`--user-data-dir=${tmpProfile}`,
			"--hide-scrollbars",
			`--window-size=${width},${height}`,
			`--screenshot=${outPng}`,
			`file://${tmpHtml}`,
		],
		{
			encoding: "utf8",
			timeout: 15000,
			env: {
				...process.env,
				XDG_CONFIG_HOME: path.join(tmpProfile, "cfg"),
				XDG_CACHE_HOME: path.join(tmpProfile, "cache"),
			},
		},
	);

	try {
		fs.unlinkSync(tmpHtml);
		fs.rmSync(tmpProfile, { recursive: true, force: true });
	} catch {}

	if (chrome.status !== 0 || !fs.existsSync(outPng)) {
		console.log(
			JSON.stringify({
				ok: false,
				error: `Chromium screenshot failed (code ${chrome.status}): ${chrome.stderr?.slice(0, 300)}`,
				audit,
			}),
		);
		process.exitCode = 1;
		return;
	}

	console.log(
		JSON.stringify({
			ok: true,
			pngPath: outPng,
			width,
			height,
			guiObjects: audit.guiObjects,
			issues: audit.issues,
			elapsedMs: Math.round(performance.now() - t0),
		}),
	);
}

await main().finally(session.dispose);
