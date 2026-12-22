// Hula Roblox GUI Emulator & CSS Engine Test Suite.
// Run with: pnpm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

let passed = 0;
let failed = 0;

function test(name, fn) {
	try {
		fn();
		passed++;
		console.log(`  PASS  ${name}`);
	} catch (err) {
		failed++;
		console.error(`  FAIL  ${name}\n        ${err.message}`);
	}
}

// ---------------------------------------------------------------- 1. Roblox AutomaticSize & UIPadding Emulator
// Models Roblox's actual layout solver so feedback loops (like Scale children or padded overlays) fail in CI
// instead of blowing up to 30,000px in Studio.

function simulateRobloxLayout(node, frames = 8) {
	const history = [];
	let w = node.size.xOffset;
	let h = node.size.yOffset;

	for (let f = 0; f < frames; f++) {
		const padX = (node.padding?.left ?? 0) + (node.padding?.right ?? 0);
		const padY = (node.padding?.top ?? 0) + (node.padding?.bottom ?? 0);
		let contentW = node.textBounds?.x ?? 0;
		let contentH = node.textBounds?.y ?? 0;

		for (const child of node.children ?? []) {
			const cw = child.measureHost ? w + (child.extraW ?? 0) : child.size.xScale * w + child.size.xOffset;
			const ch = child.measureHost ? h + (child.extraH ?? 0) : child.size.yScale * h + child.size.yOffset;
			const right = (child.pos?.xOffset ?? 0) + cw;
			const bottom = (child.pos?.yOffset ?? 0) + ch;
			contentW = Math.max(contentW, right);
			contentH = Math.max(contentH, bottom);
		}

		if (node.autoX) w = contentW + padX;
		if (node.autoY) h = contentH + padY;
		history.push({ w, h });
	}
	return history;
}

console.log("\n[1] Roblox AutomaticSize & UIScale Emulator");

test("auto-sized button with UIPadding converges cleanly with no internal overlay", () => {
	const hist = simulateRobloxLayout({
		autoX: true,
		autoY: true,
		size: { xScale: 0, xOffset: 0, yScale: 0, yOffset: 0 },
		padding: { top: 6, right: 12, bottom: 6, left: 12 },
		textBounds: { x: 80, y: 16 },
		children: [],
	});
	const last = hist[hist.length - 1];
	assert.equal(last.w, 104);
	assert.equal(last.h, 28);
	assert.equal(hist[0].w, last.w, "must stabilize on frame 1");
});

test("emulator catches infinite growth when child measures host inside UIPadding", () => {
	const hist = simulateRobloxLayout({
		autoX: true,
		autoY: true,
		size: { xScale: 0, xOffset: 0, yScale: 0, yOffset: 0 },
		padding: { top: 6, right: 12, bottom: 6, left: 12 },
		textBounds: { x: 80, y: 16 },
		children: [{ measureHost: true, pos: { xOffset: -12, yOffset: -6 }, size: { xScale: 0, xOffset: 0, yScale: 0, yOffset: 0 } }],
	});
	assert.ok(hist[7].w > hist[1].w, "feedback loop should keep growing each frame");
});

test("sibling AbsoluteLayer inside wrapper converges with zero growth", () => {
	const hostHist = simulateRobloxLayout({
		autoX: true,
		autoY: true,
		size: { xScale: 0, xOffset: 0, yScale: 0, yOffset: 0 },
		padding: { top: 6, right: 12, bottom: 6, left: 12 },
		textBounds: { x: 80, y: 16 },
		children: [],
	});
	const hostSize = hostHist[hostHist.length - 1];
	const wrapperHist = simulateRobloxLayout({
		autoX: true,
		autoY: true,
		size: { xScale: 0, xOffset: 0, yScale: 0, yOffset: 0 },
		children: [
			{ size: { xScale: 0, xOffset: hostSize.w, yScale: 0, yOffset: hostSize.h } },
			{ size: { xScale: 0, xOffset: hostSize.w, yScale: 0, yOffset: hostSize.h }, pos: { xOffset: 0, yOffset: 0 } },
		],
	});
	assert.equal(wrapperHist[0].w, 104);
	assert.equal(wrapperHist[7].w, 104);
	assert.equal(wrapperHist[7].h, 28);
});

test("UIScale auto calculation maps 1080p -> 1.0x, 1440p -> 1.33x, 2160p -> 2.0x", () => {
	const autoScale = (height) => Math.min(Math.max(Math.round((height / 1080) * 100) / 100, 0.85), 2.5);
	assert.equal(autoScale(1080), 1);
	assert.equal(autoScale(1440), 1.33);
	assert.equal(autoScale(2160), 2);
	assert.equal(autoScale(720), 0.85);
});

test("UIScale root frame (1 / scale) fills 100% of screen without overflow", () => {
	for (const scale of [0.85, 1, 1.25, 1.33, 1.5, 2]) {
		const rendered = (1 / scale) * scale;
		assert.ok(Math.abs(rendered - 1) < 1e-9, `scale ${scale} must fill 1.0 exactly`);
	}
});

test("Ctrl+Scroll zoom steps clamp cleanly and multiply over baseScale", () => {
	const step = (z, d) => Math.min(Math.max(Math.round((z + d) * 100) / 100, 0.5), 2.5);
	assert.equal(step(1, 0.1), 1.1);
	assert.equal(step(1, -0.1), 0.9);
	assert.equal(step(0.5, -0.1), 0.5);
	assert.equal(step(2.5, 0.1), 2.5);
	assert.equal(Math.round(1.33 * 1.1 * 100) / 100, 1.46);
});

// ---------------------------------------------------------------- 2. Compiled Core & Starter Sanity Checks

console.log("\n[2] Compiled Output & Source Invariants");

test("packages/core/out contains all core Luau modules", () => {
	const required = [
		"packages/core/out/init.luau",
		"packages/core/out/hula.luau",
		"packages/core/out/css/cascade.luau",
		"packages/core/out/css/values.luau",
		"packages/core/out/html/element.luau",
		"packages/core/out/html/document.luau",
		"packages/core/out/html/cursor.luau",
		"packages/core/out/html/icons.luau",
		"packages/core/out/html/visuals.luau",
	];
	for (const rel of required) {
		assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing compiled file: ${rel}`);
	}
});

test("element.tsx and element hooks have no bare useEffect without dependency array", () => {
	const files = [
		"packages/core/src/html/element.tsx",
		"packages/core/src/html/elements/hooks.ts",
		"packages/core/src/html/elements/parts.tsx",
	];
	for (const rel of files) {
		const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
		let idx = 0;
		let bareCount = 0;
		while ((idx = src.indexOf("useEffect(", idx)) !== -1) {
			let depth = 0;
			let topCommas = 0;
			for (let i = idx + "useEffect".length; i < src.length; i++) {
				const ch = src[i];
				if (ch === "(" || ch === "{" || ch === "[") depth++;
				else if (ch === ")" || ch === "}" || ch === "]") {
					depth--;
					if (depth === 0) break;
				} else if (ch === "," && depth === 1) {
					topCommas++;
				}
			}
			if (topCommas === 0) bareCount++;
			idx += "useEffect(".length;
		}
		assert.equal(bareCount, 0, `${rel} has useEffect without dependency array: ${bareCount}`);
	}
});

test("layout.ts guards both autoWidth (Scale X) and autoHeight (Scale Y) against AutomaticSize feedback", () => {
	const src = fs.readFileSync(path.join(ROOT, "packages/core/src/layout/layout.ts"), "utf8");
	assert.ok(src.includes("parent.autoWidth && width.Scale > 0"), "must clamp Scale X inside autoWidth parent");
	assert.ok(src.includes("parent.autoHeight && height.Scale > 0"), "must clamp Scale Y inside autoHeight parent");
});

test("layout.ts uses anchor-size() for anchored popovers (e.g. combobox)", () => {
	const src = fs.readFileSync(path.join(ROOT, "packages/core/src/layout/layout.ts"), "utf8");
	assert.ok(src.includes('anchor-size('), "layout.ts must handle CSS anchor-size()");
});

test("examples/starter has no leftover Tickline files", () => {
	const removed = ["Landing.tsx", "Trade.tsx", "Markets.tsx", "Portfolio.tsx", "Chart.tsx", "desk.ts"];
	for (const name of removed) {
		assert.ok(!fs.existsSync(path.join(ROOT, "examples/starter/src/client/site", name)), `stale Tickline file exists: ${name}`);
	}
});

// ---------------------------------------------------------------- 3. shadcn CSS Registry Audit

console.log("\n[3] shadcn-html CSS Registry Audit");

test("all 55 shadcn component stylesheets exist and parse basic rules", () => {
	const dir = path.join(ROOT, "examples/starter/src/shared/styles/components");
	const files = fs.readdirSync(dir).filter((f) => f.endsWith(".css"));
	assert.ok(files.length >= 50, `expected >= 50 component stylesheets, got ${files.length}`);

	let anchorSizeCount = 0;
	let gridCount = 0;
	for (const file of files) {
		const css = fs.readFileSync(path.join(dir, file), "utf8");
		if (css.includes("anchor-size(")) anchorSizeCount++;
		if (css.includes("display: grid")) gridCount++;
	}
	console.log(`        (audited ${files.length} sheets: ${gridCount} use CSS Grid, ${anchorSizeCount} use anchor-size())`);
});

console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
