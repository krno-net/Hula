// Live Interactive Roblox UI Emulator Server for Hula.
// Mounts the real @hula/core + <Site /> (Components, Stress Test, Live Browser) on our Roblox runtime/layout solver
// and streams live interactive frames over HTTP so you can click, hover, right-click, type, resize, and inspect
// Roblox GUI instances directly in your browser without Roblox Studio.
// Run with: pnpm emulator

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	Enum,
	Folder,
	Frame,
	GuiObject,
	GuiService,
	Instance,
	Lighting,
	Players,
	ReplicatedStorage,
	RunService,
	ScreenGui,
	StarterGui,
	StringValue,
	TextBox,
	TextButton,
	TweenService,
	UserInputService,
	Vector2,
	Workspace,
	advanceTasks,
} from "./roblox-runtime";
import { solveRobloxTree } from "./roblox-layout";
import { ReactMock, ReactRobloxMock, act, createRoot } from "./react-host";
import { renderLiveTreeHtml, type SnapshotInstance } from "./visual-snapshot";

// Luau compatibility shim for Hula.createElement's 1-based pairs/get on rest arrays.
const origPairs = (globalThis as Record<string, unknown>).pairs as (obj: unknown) => Array<[unknown, unknown]>;
(globalThis as Record<string, unknown>).pairs = (obj: unknown): Array<[unknown, unknown]> => {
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

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const STYLES_DIR = path.join(ROOT_DIR, "examples/starter/src/shared/styles");

const SERVICES_MOCK = { UserInputService, TweenService, RunService, GuiService, Players, ReplicatedStorage, StarterGui, Lighting, Workspace };

let coreModule: typeof import("../../src/index");

Bun.plugin({
	name: "hula-live-emulator",
	setup(build) {
		build.onResolve({ filter: /^@hula\/core$/ }, () => ({
			path: path.join(ROOT_DIR, "packages/core/src/index.ts"),
		}));
		build.onLoad({ filter: /packages\/core\/out\/init\.luau$/ }, () => ({
			exports: coreModule as unknown as Record<string, unknown>,
			loader: "object",
		}));
		build.onResolve({ filter: /^@rbxts\/react-roblox$/ }, () => ({
			path: "react-roblox",
			namespace: "hula-mock",
		}));
		build.onResolve({ filter: /^@rbxts\/react$/ }, () => ({
			path: "react",
			namespace: "hula-mock",
		}));
		build.onResolve({ filter: /^@rbxts\/services$/ }, () => ({
			path: "services",
			namespace: "hula-mock",
		}));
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
			const isStarter = args.path.includes("/examples/starter/");
			const transpiler = new Bun.Transpiler({
				loader: "tsx",
				tsconfig: {
					compilerOptions: {
						jsx: "react",
						jsxFactory: isStarter ? "Hula.createElement" : "React.createElement",
						jsxFragmentFactory: isStarter ? "Hula.Fragment" : "React.Fragment",
					},
				},
			});
			return { contents: transpiler.transformSync(src), loader: "js" };
		});
	},
});

coreModule = await import("../../src/index");
const SiteMod = await import("../../../../examples/starter/src/client/site/Site.tsx");

function loadStyles(): Folder {
	const folder = new Folder("styles");
	const walk = (dir: string, parent: Folder) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				const sub = new Folder(entry.name);
				sub.Parent = parent;
				walk(full, sub);
			} else if (entry.name.endsWith(".css")) {
				const sv = new StringValue(entry.name.replace(/\.css$/, ""), fs.readFileSync(full, "utf8"));
				sv.Parent = parent;
			}
		}
	};
	walk(STYLES_DIR, folder);
	return folder;
}

// Mount live <HulaProvider> + <Site /> into a real simulated ScreenGui
let viewportW = 1440;
let viewportH = 900;
const stylesFolder = loadStyles();
const screenGui = new ScreenGui("HulaLiveEmulator");
screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;

function AppShell() {
	const [dark, setDark] = ReactMock.useState(true);
	const [scale, setScale] = ReactMock.useState<number | "auto">(1);
	const cycleScale = () => setScale((s) => (s === "auto" ? 1 : s === 1 ? 1.25 : s === 1.25 ? 1.5 : "auto"));
	return ReactMock.createElement(
		coreModule.HulaProvider,
		{ styles: stylesFolder, className: dark ? "dark" : "", scale },
		ReactMock.createElement(SiteMod.Site, {
			dark,
			onToggleTheme: () => setDark((d) => !d),
			scale,
			onCycleScale: cycleScale,
		}),
	);
}

const root = createRoot(screenGui);
act(() => {
	root.render(ReactMock.createElement(AppShell, {}));
});
solveRobloxTree(screenGui, viewportW, viewportH, 6);
act(() => advanceTasks(0.5));
solveRobloxTree(screenGui, viewportW, viewportH, 6);

const idMap = new Map<SnapshotInstance, number>();
let byId = new Map<number, GuiObject>();
let hoveredNode: GuiObject | undefined;
let focusedTextBox: TextBox | undefined;

function rebuildIndex() {
	const { html, stats } = renderLiveTreeHtml(screenGui as unknown as SnapshotInstance, idMap);
	byId = new Map();
	for (const [inst, id] of idMap) {
		if (inst instanceof GuiObject) byId.set(id, inst);
	}
	const icon = UserInputService.MouseIcon;
	const cursor = icon.includes("PointingHand")
		? "pointer"
		: icon.includes("IBeam")
			? "text"
			: icon.includes("Forbidden")
				? "not-allowed"
				: "default";
	return { html, stats, cursor, viewport: { w: viewportW, h: viewportH } };
}

function inspectNode(node: GuiObject | undefined) {
	if (!node) return null;
	const list = node.Children.find((c) => c.ClassName === "UIListLayout") as
		| { FillDirection?: { Name?: string }; HorizontalFlex?: { Name?: string }; ItemLineAlignment?: { Name?: string } }
		| undefined;
	return {
		className: node.ClassName,
		name: node.Name,
		pos: `${Math.round(node.AbsolutePosition.X)}, ${Math.round(node.AbsolutePosition.Y)}`,
		size: `${Math.round(node.AbsoluteSize.X)} x ${Math.round(node.AbsoluteSize.Y)}`,
		udimSize: `(${node.Size.X.Scale.toFixed(2)}, ${node.Size.X.Offset}) x (${node.Size.Y.Scale.toFixed(2)}, ${node.Size.Y.Offset})`,
		autoSize: (node.AutomaticSize as { Name?: string })?.Name ?? "None",
		zIndex: node.ZIndex,
		modal: (node as unknown as { Modal?: boolean }).Modal ?? false,
		listLayout: list
			? `${list.FillDirection?.Name ?? ""} | HFlex=${list.HorizontalFlex?.Name ?? "None"} | Align=${list.ItemLineAlignment?.Name ?? ""}`
			: null,
	};
}

const CLIENT_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Hula — Live Roblox UI Emulator</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #09090b; color: #e5e7eb; font-family: Inter, system-ui, sans-serif; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
  .bar { display: flex; align-items: center; gap: 12px; padding: 8px 14px; background: #121216; border-bottom: 1px solid #27272a; font-size: 12px; user-select: none; }
  .bar strong { color: #fff; font-size: 13px; }
  .bar .meta { color: #a1a1aa; }
  .bar label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
  .main { flex: 1; display: flex; overflow: hidden; }
  .viewport { flex: 1; position: relative; overflow: auto; background: #0a0a0a; }
  #stage { position: relative; width: 100%; height: 100%; }
  .inspector { width: 280px; background: #121216; border-left: 1px solid #27272a; padding: 12px; font-size: 12px; overflow: auto; display: none; }
  body.inspect-open .inspector { display: block; }
  .inspector h4 { margin: 0 0 8px; color: #fff; font-size: 13px; }
  .kv { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px solid #1f1f23; }
  .kv span:first-child { color: #a1a1aa; }
  .kv span:last-child { color: #fafafa; font-family: monospace; text-align: right; }
  body.show-outlines .rbx-node { outline: 1px dashed rgba(59, 130, 246, 0.45); }
  body.show-outlines .rbx-canvasgroup { outline: 2px solid rgba(245, 158, 11, 0.85); }
  .cg-badge { display: none; position: absolute; top: 2px; right: 2px; padding: 1px 4px; font-size: 9px; font-weight: 700; border-radius: 3px; background: #f59e0b; color: #111827; z-index: 9999; pointer-events: none; }
  body.show-badges .cg-badge { display: inline-block; }
</style>
</head>
<body class="show-badges">
  <div class="bar">
    <strong>Hula Live Roblox Emulator</strong>
    <span class="meta" id="stats">Connecting...</span>
    <label><input type="checkbox" onchange="document.body.classList.toggle('show-outlines', this.checked)" /> Outlines</label>
    <label><input type="checkbox" checked onchange="document.body.classList.toggle('show-badges', this.checked)" /> CanvasGroup badges</label>
    <label><input type="checkbox" id="inspectToggle" onchange="document.body.classList.toggle('inspect-open', this.checked)" /> Inspector</label>
  </div>
  <div class="main">
    <div class="viewport" id="viewport"><div id="stage"></div></div>
    <aside class="inspector"><h4>Roblox Instance Inspector</h4><div id="inspBody">Click any element while Inspector is on.</div></aside>
  </div>
<script>
const stage = document.getElementById("stage");
const statsEl = document.getElementById("stats");
const inspEl = document.getElementById("inspBody");
const inspectToggle = document.getElementById("inspectToggle");
let lastHoverId = null;
let busy = false;

async function send(payload) {
  if (busy && payload.type === "hover") return;
  busy = true;
  try {
    const res = await fetch("/api/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json();
    stage.innerHTML = data.html;
    stage.style.cursor = data.cursor || "default";
    statsEl.textContent = data.viewport.w + "x" + data.viewport.h + " · " + data.stats.guiNodes + " Roblox GuiObjects · " + data.stats.canvasGroups + " CanvasGroups";
    if (data.inspected) {
      inspEl.innerHTML = Object.entries(data.inspected).filter(([,v]) => v !== null).map(([k,v]) => '<div class="kv"><span>' + k + '</span><span>' + v + '</span></div>').join("");
    }
  } finally {
    busy = false;
  }
}

function findRbxId(el) {
  const node = el && el.closest ? el.closest("[data-rbx-id]") : null;
  return node ? Number(node.getAttribute("data-rbx-id")) : null;
}

stage.addEventListener("click", (e) => {
  const id = findRbxId(e.target);
  const r = stage.getBoundingClientRect();
  send({ type: inspectToggle.checked ? "inspect" : "click", id, x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) });
});

stage.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const id = findRbxId(e.target);
  const r = stage.getBoundingClientRect();
  send({ type: "rightclick", id, x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) });
});

stage.addEventListener("mousemove", (e) => {
  const id = findRbxId(e.target);
  if (id === lastHoverId) return;
  lastHoverId = id;
  const r = stage.getBoundingClientRect();
  send({ type: "hover", id, x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) });
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") send({ type: "key", key: "Escape" });
  else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) send({ type: "type", text: e.key });
  else if (e.key === "Backspace") send({ type: "backspace" });
});

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const vp = document.getElementById("viewport").getBoundingClientRect();
    send({ type: "resize", w: Math.round(vp.width), h: Math.round(vp.height) });
  }, 150);
});

const vp = document.getElementById("viewport").getBoundingClientRect();
send({ type: "resize", w: Math.round(vp.width), h: Math.round(vp.height) });
</script>
</body>
</html>`;

const PORT = Number(process.env.PORT ?? 4173);

Bun.serve({
	port: PORT,
	async fetch(req) {
		const url = new URL(req.url);
		if (url.pathname === "/") {
			return new Response(CLIENT_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
		}
		if (url.pathname === "/api/event" && req.method === "POST") {
			const ev = (await req.json()) as {
				type: string;
				id?: number | null;
				x?: number;
				y?: number;
				w?: number;
				h?: number;
				key?: string;
				text?: string;
			};
			const target = ev.id ? byId.get(ev.id) : undefined;
			let inspected = null;

			act(() => {
				if (ev.type === "resize" && ev.w && ev.h) {
					viewportW = Math.max(ev.w, 320);
					viewportH = Math.max(ev.h, 240);
					const outerHost = screenGui.Children[0] as Frame | undefined;
					if (outerHost) {
						outerHost.AbsoluteSize = new Vector2(viewportW, viewportH);
						outerHost.GetPropertyChangedSignal("AbsoluteSize").Fire();
					}
					advanceTasks(0.35);
				} else if (ev.type === "hover") {
					if (hoveredNode && hoveredNode !== target) hoveredNode.MouseLeave.Fire(ev.x ?? 0, ev.y ?? 0);
					hoveredNode = target;
					if (target) target.MouseEnter.Fire(ev.x ?? 0, ev.y ?? 0);
				} else if (ev.type === "click") {
					UserInputService.fireInputBegan({
						UserInputType: Enum.UserInputType.MouseButton1,
						Position: new Vector2(ev.x ?? 0, ev.y ?? 0),
					});
					// Walk up to nearest TextButton or TextBox
					let cur: Instance | undefined = target;
					while (cur) {
						if (cur instanceof TextBox) {
							focusedTextBox = cur;
							cur.Focused.Fire();
							break;
						}
						if (cur instanceof TextButton) {
							cur.Activated.Fire();
							break;
						}
						cur = cur.Parent;
					}
				} else if (ev.type === "rightclick") {
					let cur: Instance | undefined = target;
					while (cur) {
						if (cur instanceof GuiObject) {
							cur.InputBegan.Fire({
								UserInputType: Enum.UserInputType.MouseButton2,
								Position: new Vector2(ev.x ?? 0, ev.y ?? 0),
							});
						}
						cur = cur.Parent;
					}
				} else if (ev.type === "inspect") {
					inspected = inspectNode(target);
				} else if (ev.type === "key" && ev.key === "Escape") {
					UserInputService.fireInputBegan({ KeyCode: Enum.KeyCode.Escape });
				} else if (ev.type === "type" && focusedTextBox && ev.text) {
					focusedTextBox.Text = focusedTextBox.Text + ev.text;
					focusedTextBox.GetPropertyChangedSignal("Text").Fire();
				} else if (ev.type === "backspace" && focusedTextBox) {
					focusedTextBox.Text = focusedTextBox.Text.slice(0, -1);
					focusedTextBox.GetPropertyChangedSignal("Text").Fire();
				}
				advanceTasks(0.05);
			});

			solveRobloxTree(screenGui, viewportW, viewportH, 4);
			const state = rebuildIndex();
			return Response.json({ ...state, inspected });
		}
		return new Response("Not found", { status: 404 });
	},
});

console.log(`Hula Live Roblox UI Emulator running at http://localhost:${PORT}`);
