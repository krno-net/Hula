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
	Enum,
	Folder,
	GuiObject,
	GuiService,
	Instance,
	Players,
	ReplicatedStorage,
	RunService,
	ScreenGui,
	StringValue,
	TweenService,
	UserInputService,
	Vector2,
	advanceTasks,
} from "../../core/tests/roblox-emulator/roblox-runtime";
import { solveRobloxTree } from "../../core/tests/roblox-emulator/roblox-layout";
import { ReactMock, ReactRobloxMock, act } from "../../core/tests/roblox-emulator/react-host";
import { renderSnapshotHtml, type SnapshotInstance } from "../../core/tests/roblox-emulator/visual-snapshot";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dir, "../../..");
const CHROMIUM_BIN = process.env.CHROMIUM_BIN ?? "/usr/bin/chromium";

// Luau compatibility shims matching dev-server.ts
const origPairs = (globalThis as Record<string, unknown>).pairs as (obj: unknown) => Array<[unknown, unknown]>;
(globalThis as Record<string, unknown>).pairs = (obj: unknown): Array<[number, unknown]> => {
	if (Array.isArray(obj)) {
		const out: Array<[number, unknown]> = [];
		for (let i = 0; i < obj.length; i++) if (obj[i] !== undefined) out.push([i + 1, obj[i]]);
		return out;
	}
	return origPairs(obj);
};
if (typeof (Array.prototype as unknown as Record<string, unknown>).get !== "function") {
	(Array.prototype as unknown as Record<string, unknown>).get = function (this: unknown[], oneBasedIndex: number) {
		return this[oneBasedIndex - 1];
	};
}

const StarterGui = new Folder();
StarterGui.Name = "StarterGui";
const Lighting = new Folder();
Lighting.Name = "Lighting";
const Workspace = (globalThis as Record<string, unknown>).game
	? ((globalThis as Record<string, unknown>).game as { Workspace: unknown }).Workspace
	: new Folder();

const SERVICES_MOCK = {
	UserInputService,
	TweenService,
	RunService,
	GuiService,
	Players,
	ReplicatedStorage,
	StarterGui,
	Lighting,
	Workspace,
};

let coreModule: typeof import("../../core/src/index");

Bun.plugin({
	name: "hula-cloud-snapshot",
	setup(build) {
		build.onResolve({ filter: /^@hula\/core$/ }, () => ({
			path: path.join(REPO_ROOT, "packages/core/src/index.ts"),
		}));
		build.onLoad({ filter: /packages\/core\/out\/init\.luau$/ }, () => ({
			exports: coreModule as unknown as Record<string, unknown>,
			loader: "object",
		}));
		build.onResolve({ filter: /^@rbxts\/react-roblox$/ }, () => ({ path: "react-roblox", namespace: "hula-mock" }));
		build.onResolve({ filter: /^@rbxts\/react$/ }, () => ({ path: "react", namespace: "hula-mock" }));
		build.onResolve({ filter: /^@rbxts\/services$/ }, () => ({ path: "services", namespace: "hula-mock" }));
		build.onLoad({ filter: /.*/, namespace: "hula-mock" }, (args) => {
			if (args.path === "react-roblox") return { exports: ReactRobloxMock as unknown as Record<string, unknown>, loader: "object" };
			if (args.path === "react") return { exports: ReactMock as unknown as Record<string, unknown>, loader: "object" };
			return { exports: SERVICES_MOCK, loader: "object" };
		});
		build.onLoad({ filter: /@rbxts[+/]react-roblox/ }, () => ({
			exports: ReactRobloxMock as unknown as Record<string, unknown>,
			loader: "object",
		}));
		build.onLoad({ filter: /@rbxts[+/]react[^-]/ }, () => ({
			exports: ReactMock as unknown as Record<string, unknown>,
			loader: "object",
		}));
		build.onLoad({ filter: /@rbxts[+/]services/ }, () => ({
			exports: SERVICES_MOCK,
			loader: "object",
		}));
		build.onLoad({ filter: /\.tsx$/ }, async (args) => {
			const src = await Bun.file(args.path).text();
			const isCore = args.path.includes("/packages/core/src/");
			const transpiler = new Bun.Transpiler({
				loader: "tsx",
				tsconfig: {
					compilerOptions: {
						jsx: "react",
						jsxFactory: isCore ? "React.createElement" : "Hula.createElement",
						jsxFragmentFactory: isCore ? "React.Fragment" : "Hula.Fragment",
					},
				},
			});
			return { contents: transpiler.transformSync(src), loader: "js" };
		});
	},
});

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

	if (!projectDir || !outPng || !fs.existsSync(projectDir)) {
		console.log(JSON.stringify({ ok: false, error: "Invalid projectDir or outPng" }));
		process.exit(1);
	}

	// Set mock viewport size
	const cam = (globalThis as Record<string, unknown>).game as { Workspace?: { CurrentCamera?: { ViewportSize: Vector2 } } };
	if (cam?.Workspace?.CurrentCamera) {
		cam.Workspace.CurrentCamera.ViewportSize = new Vector2(width, height);
	}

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
		process.exit(1);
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
		console.log(JSON.stringify({ ok: false, error: `Entry did not mount a ScreenGui into PlayerGui (children: ${found.join(", ")})` }));
		process.exit(1);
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
		process.exit(1);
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

main();
