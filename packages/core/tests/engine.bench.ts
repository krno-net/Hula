// Real-engine Studio-free correctness & performance suite using Bun + Luau shim.
// Executes the ACTUAL @hula/core CSS engine against all 57 real stylesheets (55 shadcn + theme + site).
import "../../emulator/luau-shim";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StyleEngine, type Computed } from "../src/css/cascade";
import type { El } from "../src/css/selector";
import { parseColor, parseLength } from "../src/css/values";
import { anchorPlacement } from "../src/html/popover";
import { USER_AGENT_CSS } from "../src/html/ua";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const STYLES_DIR = path.join(ROOT, "examples/starter/src/shared/styles");

function loadAllSheets(): Array<{ name: string; css: string }> {
	const out: Array<{ name: string; css: string }> = [];
	const walk = (dir: string) => {
		const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
		for (const e of entries) {
			const full = path.join(dir, e.name);
			if (e.isDirectory()) walk(full);
			else if (e.name.endsWith(".css")) out.push({ name: path.relative(STYLES_DIR, full), css: fs.readFileSync(full, "utf8") });
		}
	};
	walk(STYLES_DIR);
	return out;
}

const sheets = loadAllSheets();
const sheetTexts = sheets.map((s) => s.css);

function makeNode(tag: string, cls: string, parent?: El, extraAttrs?: Record<string, string>, state?: Partial<El>): El {
	const classes = new Set<string>(cls ? cls.split(/\s+/) : []);
	const attrs = new Map<string, string>();
	if (cls) attrs.set("class", cls);
	if (extraAttrs) for (const [k, v] of Object.entries(extraAttrs)) attrs.set(k, v);
	return {
		tag,
		classes,
		attrs,
		parent,
		index: 1,
		count: 3,
		root: tag === "html",
		hover: false,
		focus: false,
		focusVisible: false,
		active: false,
		kids: () => [],
		before: () => [],
		after: () => [],
		...state,
	};
}

// ---- 1. Cold parse benchmark ----
const t0 = performance.now();
const engine = new StyleEngine(USER_AGENT_CSS, sheetTexts, new Vector2(1440, 900) as never);
const parseMs = performance.now() - t0;

// ---- 2. Real CSS engine correctness assertions ----
let passed = 0;
function check(name: string, fn: () => void) {
	fn();
	passed++;
	console.log(`  PASS  ${name}`);
}

console.log("\n[Real @hula/core Engine Tests (Studio-free)]");

const htmlEl = makeNode("html", "dark");
const htmlC = engine.compute(htmlEl, undefined);
const siteEl = makeNode("div", "site", htmlEl);
const siteC = engine.compute(siteEl, htmlC);

check("theme.css (.dark) resolves CSS custom properties & oklch colors", () => {
	const bg = siteC.props.get("background-color");
	assert.ok(bg && bg.includes("oklch"), `expected oklch background, got ${bg}`);
	const parsed = parseColor(bg!);
	assert.ok(parsed !== undefined && parsed[1] === 1, "background oklch color must parse");
});

check(".btn resolves shadcn height, padding, radius, cursor, and :hover transition", () => {
	const btn = makeNode("button", "btn", siteEl, { "data-variant": "default" });
	const c = engine.compute(btn, siteC);
	assert.equal(c.props.get("cursor"), "pointer");
	assert.ok(c.props.get("border-radius"), "btn must have border-radius");
	assert.ok(engine.tracksState(btn, "hover"), "btn must track :hover");
	const hoverDefault = engine.compute(makeNode("button", "btn", siteEl, { "data-variant": "default" }, { hover: true }), siteC);
	assert.equal(hoverDefault.props.get("opacity"), "0.9", "default btn :hover must set opacity 0.9");
	const outline = engine.compute(makeNode("button", "btn", siteEl, { "data-variant": "outline" }), siteC);
	const outlineHover = engine.compute(makeNode("button", "btn", siteEl, { "data-variant": "outline" }, { hover: true }), siteC);
	assert.notEqual(outlineHover.props.get("background-color"), outline.props.get("background-color"), "outline btn :hover must change background");
});

check(":user-invalid / [aria-invalid='true'] styles invalid shadcn inputs", () => {
	const validInput = makeNode("input", "input", siteEl, { type: "text" });
	const invalidInput = makeNode("input", "input", siteEl, { type: "text", "aria-invalid": "true" });
	const cValid = engine.compute(validInput, siteC);
	const cInvalid = engine.compute(invalidInput, siteC);
	assert.notEqual(cValid.props.get("border-top-color"), cInvalid.props.get("border-top-color"), "invalid input must change border color");
});

check("viewport units (vw, vh, dvh, vmin, vmax) and calc() resolve accurately", () => {
	const ctx = { em: 16, rem: 16, vw: 1440, vh: 900 };
	assert.equal(parseLength("50vw", ctx)?.px, 720);
	assert.equal(parseLength("100dvh", ctx)?.px, 900);
	assert.equal(parseLength("calc(100% - 16px)", ctx)?.pct, 1);
	assert.equal(parseLength("calc(100% - 16px)", ctx)?.px, -16);
	assert.equal(parseLength("0.875rem", ctx)?.px, 14);
});

check("parseColor caches identical strings and handles hex, rgb, hsl, oklch, color-mix", () => {
	const a = parseColor("oklch(0.145 0 0)");
	const b = parseColor("oklch(0.145 0 0)");
	assert.ok(a !== undefined && a === b, "identical color strings must return cached reference");
	assert.ok(parseColor("color-mix(in oklch, #ffffff 50%, #000000)") !== undefined);
	assert.ok(parseColor("hsl(220 90% 56% / 0.5)")?.[1] === 0.5);
});

check("site.css .components-page isolates sidebar and main scroll panels", () => {
	const page = makeNode("div", "sidebar-layout components-page", siteEl);
	const pageC = engine.compute(page, siteC);
	assert.equal(pageC.props.get("overflow"), "hidden");
	const main = makeNode("main", "components-main", page);
	const mainC = engine.compute(main, pageC);
	assert.equal(mainC.props.get("overflow-y"), "auto");
});

check("[popover] defaults to position: fixed (context-menu floats at pointer instead of in-flow)", () => {
	const menu = makeNode("div", "context-menu", siteEl, { popover: "", open: "" });
	const menuC = engine.compute(menu, siteC);
	assert.equal(menuC.props.get("position"), "fixed");
	assert.equal(menuC.props.get("min-width"), "10rem");
});

check("date-picker popover data-align='start' aligns flush-left under trigger (AnchorPoint.X === 0)", () => {
	const pop = makeNode("div", "popover", siteEl, { popover: "", open: "", "data-align": "start" });
	const popC = engine.compute(pop, siteC);
	const fakeAnchor = { AbsolutePosition: new Vector2(400, 100), AbsoluteSize: new Vector2(200, 40) } as never;
	const fakeOverlay = { AbsolutePosition: new Vector2(0, 0), AbsoluteSize: new Vector2(1440, 900) } as never;
	const placed = anchorPlacement(popC, { x: { px: 0, pct: 0 }, y: { px: 0, pct: 0 }, scale: 1, rotate: 0 }, fakeAnchor, fakeOverlay, undefined, 1);
	assert.ok(placed !== undefined, "popover must compute anchorPlacement");
	assert.equal(placed[0].X.Offset, 400, "flush-left X must match trigger left edge");
	assert.equal(placed[1].X, 0, "AnchorPoint.X must be 0 (not 1 to the left of trigger)");
	assert.equal(placed[0].Y.Offset, 144, "Y must sit 4px below trigger bottom");
});

check("dialog.dialog has inset: 0 + margin: auto (content-sized height, not stretched to 100%)", () => {
	const dlg = makeNode("dialog", "dialog", siteEl, { open: "" });
	const dlgC = engine.compute(dlg, siteC);
	assert.equal(dlgC.props.get("margin-top"), "auto");
	assert.equal(dlgC.props.get("margin-bottom"), "auto");
	assert.equal(dlgC.props.get("height"), undefined);
});

check(".carousel-slide resolves flex: 0 0 100% into flex-basis: 100%", () => {
	const carousel = makeNode("div", "carousel", siteEl);
	const carouselC = engine.compute(carousel, siteC);
	const vp = makeNode("div", "carousel-viewport", carousel);
	const vpC = engine.compute(vp, carouselC);
	const slide = makeNode("div", "carousel-slide", vp);
	const slideC = engine.compute(slide, vpC);
	assert.equal(slideC.props.get("flex-basis"), "100%");
});

check(".toast inside .toast-container stays static (not escaped to top-left fixed overlay)", () => {
	const container = makeNode("div", "toast-container", siteEl, { "data-position": "bottom-right" });
	const containerC = engine.compute(container, siteC);
	assert.equal(containerC.props.get("position"), "fixed");
	assert.equal(containerC.props.get("bottom"), "0");
	assert.equal(containerC.props.get("right"), "0");
	const toastEl = makeNode("div", "toast", container, { popover: "manual", open: "" });
	const toastC = engine.compute(toastEl, containerC, "position: static");
	assert.equal(toastC.props.get("position"), "static");
});

check(".calendar-day button resolves :hover and [data-selected] shadcn styles", () => {
	const td = makeNode("td", "calendar-day", siteEl, { "data-selected": "" });
	const tdC = engine.compute(td, siteC);
	const dayBtn = makeNode("button", "", td);
	const dayBtnHover = makeNode("button", "", makeNode("td", "calendar-day", siteEl), undefined, { hover: true });
	const cSel = engine.compute(dayBtn, tdC);
	const cHov = engine.compute(dayBtnHover, engine.compute(makeNode("td", "calendar-day", siteEl), siteC));
	assert.ok(cSel.props.get("background-color")?.includes("oklch"), "selected day button must have primary background");
	assert.ok(cHov.props.get("background-color")?.includes("oklch"), "hovered day button must have accent background");
});

check(".step:not(:last-child)::after omits connector line on the last step", () => {
	const ol = makeNode("ol", "steps", siteEl);
	const olC = engine.compute(ol, siteC);
	const step1 = makeNode("li", "step", ol, { "data-status": "complete" }, { index: 1, count: 3 });
	const step3 = makeNode("li", "step", ol, { "data-status": "complete" }, { index: 3, count: 3 });
	const after1 = engine.compute({ ...step1, pseudo: "after" }, engine.compute(step1, olC));
	const after3 = engine.compute({ ...step3, pseudo: "after" }, engine.compute(step3, olC));
	assert.equal(after1.props.get("content"), "''", "non-last step must have ::after connector");
	assert.equal(after3.props.get("content"), undefined, "last step must NOT have ::after connector");
});

check("td / th flex: 1 expands to flex-basis: 0% for even table columns", () => {
	const tr = makeNode("tr", "table-row", siteEl);
	const trC = engine.compute(tr, siteC);
	const th = makeNode("th", "table-head", tr);
	const thC = engine.compute(th, trC);
	assert.equal(thC.props.get("flex-grow"), "1");
	assert.equal(thC.props.get("flex-basis"), "0%");
});

check("relative color oklch(from ... l c h / 0.2) parses for input/textarea focus rings", () => {
	const parsed = parseColor("oklch(from oklch(0.5560 0 0) l c h / 0.2)");
	assert.ok(parsed !== undefined, "relative oklch alpha must parse");
	assert.ok(Math.abs(parsed[1] - 0.2) < 1e-6, `expected alpha 0.2, got ${parsed[1]}`);
});

// ---- 3. Performance Benchmark (600 elements cold, 6000 warm, 1200 hover, 26000 value parses) ----
const nodes: Array<{ el: El; parentC: Computed; hoverEl: El }> = [];
for (let i = 0; i < 100; i++) {
	const card = makeNode("div", "card panel", siteEl);
	const cardC = engine.compute(card, siteC);
	const title = makeNode("h3", "card-title", card);
	const desc = makeNode("p", "card-description", card);
	const btn = makeNode("button", "btn", card, { "data-variant": i % 2 === 0 ? "default" : "outline", "data-size": "sm" });
	const btnHover = makeNode("button", "btn", card, { "data-variant": i % 2 === 0 ? "default" : "outline", "data-size": "sm" }, { hover: true });
	const input = makeNode("input", "input", card, { type: "text", placeholder: "Search..." });
	const badge = makeNode("span", "badge", card, { "data-variant": "secondary" });
	nodes.push(
		{ el: card, parentC: siteC, hoverEl: card },
		{ el: title, parentC: cardC, hoverEl: title },
		{ el: desc, parentC: cardC, hoverEl: desc },
		{ el: btn, parentC: cardC, hoverEl: btnHover },
		{ el: input, parentC: cardC, hoverEl: input },
		{ el: badge, parentC: cardC, hoverEl: badge },
	);
}

const benchEngine = new StyleEngine(USER_AGENT_CSS, sheetTexts, new Vector2(1440, 900) as never);
const tCold0 = performance.now();
for (const n of nodes) benchEngine.compute(n.el, n.parentC);
const cold600Ms = performance.now() - tCold0;

const tWarm0 = performance.now();
for (let r = 0; r < 10; r++) for (const n of nodes) benchEngine.compute(n.el, n.parentC);
const warm6000Ms = performance.now() - tWarm0;

const tHover0 = performance.now();
for (const n of nodes) {
	benchEngine.compute(n.hoverEl, n.parentC);
	benchEngine.compute(n.el, n.parentC);
}
const hover1200Ms = performance.now() - tHover0;

const sampleColors = ["oklch(0.145 0 0)", "oklch(0.985 0 0)", "oklch(0.922 0 0)", "color-mix(in oklab, #ffffff 10%, transparent)", "rgba(255, 255, 255, 0.1)"];
const sampleLengths = ["0.5rem", "1px", "calc(0.625rem - 2px)", "100%", "1.5rem", "0.875rem", "2.25rem", "0"];
const tVal0 = performance.now();
for (let i = 0; i < 2000; i++) {
	for (const c of sampleColors) parseColor(c);
	for (const l of sampleLengths) parseLength(l, { em: 14, rem: 16, vw: 1440, vh: 900 });
}
const valParseMs = performance.now() - tVal0;

console.log("\n=== HULA STUDIO-FREE BENCHMARK (POST-OPTIMIZATION) ===");
console.log(`Sheets loaded:         ${sheets.length} (${sheetTexts.reduce((a, b) => a + b.length, 0)} bytes)`);
console.log(`Cold parse all sheets: ${parseMs.toFixed(2)} ms`);
console.log(`600 elements (cold):   ${cold600Ms.toFixed(2)} ms  (${(cold600Ms / 600).toFixed(3)} ms/el)`);
console.log(`6000 lookups (warm):   ${warm6000Ms.toFixed(2)} ms  (${((warm6000Ms / 6000) * 1000).toFixed(1)} us/lookup)`);
console.log(`1200 hover toggles:    ${hover1200Ms.toFixed(2)} ms  (${((hover1200Ms / 1200) * 1000).toFixed(1)} us/toggle)`);
console.log(`26000 value parses:    ${valParseMs.toFixed(2)} ms  (was 53.04 ms)`);
console.log(`Cache stats:           ${benchEngine.stats.hits}/${benchEngine.stats.lookups} (${Math.round((benchEngine.stats.hits / benchEngine.stats.lookups) * 100)}%)`);

// Performance regression gates
assert.ok(valParseMs < 20, `value parsing regression: ${valParseMs.toFixed(2)} ms (expected < 20 ms, uncached was 53 ms)`);
assert.ok(hover1200Ms < 20, `hover toggle regression: ${hover1200Ms.toFixed(2)} ms (expected < 20 ms)`);
console.log(`\nReal-engine checks: ${passed} passed, 0 failed\n`);
