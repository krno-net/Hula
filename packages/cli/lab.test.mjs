// The agent lab: step grammar, motion analysis, review rules, and one real project opened, used and filmed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { ignoredCss } from "./lab/css.mjs";
import { Lab, guide, topics } from "./lab/lab.mjs";
import { analyse } from "./lab/motion.mjs";
import { contrast, review } from "./lab/review.mjs";
import { filmSheet } from "./lab/sheet.mjs";
import { parseSize, parseSteps } from "./lab/steps.mjs";
import { argumentProblem, labTools } from "./lab/tools.mjs";

const node = (key, more = {}) => {
	const box = { x: 0, y: 0, w: 100, h: 40, ...more };
	return {
		key, parent: 0, kind: "Frame", tag: "div", id: "n" + key, opacity: 1, fill: "#202020", fillAlpha: 1, radius: 0, rotation: 0, scale: 1,
		visible: { x: box.x, y: box.y, w: box.w, h: box.h }, scrolls: false, paint: key, flows: true, active: false, ...box,
	};
};
const film = (frames, make) => ({ frames, samples: Array.from({ length: frames + 1 }, (_, frame) => ({ frame, nodes: make(frame) })), marks: [] });
const rules = (issues) => issues.map(({ rule }) => rule);

test("steps read targets with spaces, distances and times, and reject anything else", () => {
	assert.deepEqual(parseSteps('click Buy now; drag #knob by 40,-8 in 300; scroll .list -120; type "a to b"; key Escape; wait 50ms; resize mobile'), [
		{ do: "click", target: "Buy now" }, { do: "drag", target: "#knob", by: [40, -8], ms: 300 }, { do: "scroll", target: ".list", pixels: -120 },
		{ do: "type", text: "a to b" }, { do: "key", key: "Escape" }, { do: "wait", ms: 50 }, { do: "resize", width: 390, height: 844 },
	]);
	assert.deepEqual(parseSize("800x600"), [800, 600]);
	for (const bad of ["click", "fly away", "drag #a", "key Enter", "wait 99999", "resize 1x1", "scroll .list"]) assert.throws(() => parseSteps(bad), Error, bad);
	assert.throws(() => parseSteps(Array(41).fill("release")), /at most 40/);
});

test("a film report names easing, overshoot, loops and slow or stepping motion", () => {
	const slide = (length, distance, curve) => analyse(film(length + 4, (frame) => [node(1, { x: distance * curve(Math.min(frame / length, 1)) })]));
	const out = slide(12, 60, (t) => 1 - (1 - t) ** 2).elements[0].changes[0];
	assert.equal(out.easing, "ease-out");
	assert.equal(out.durationMs, 200);
	assert.match(slide(20, 60, (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2).elements[0].changes[0].overshoot, /^\d+%$/);
	assert.deepEqual(rules(slide(60, 5, (t) => t).issues).sort(), ["slow", "stepping"]);
	const loop = analyse(film(60, (frame) => [node(1, { opacity: 0.5 + Math.sin(frame / 4) / 2 })]));
	assert.equal(loop.elements[0].changes[0].repeats, true);
	assert.deepEqual(rules(loop.issues), []);
});

test("centered text that gets longer does not jump, and text that moves does", () => {
	const words = (more) => rules(analyse(film(30, (frame) => [
		node(1, { x: 60 * Math.min(frame / 10, 1) }), node(2, { text: "Ready", ...(frame > 4 ? { x: 80, ...more } : { x: 100 }) }),
	])).issues);
	assert.deepEqual(words({ w: 140 }), []);
	assert.deepEqual(words(), ["jumps"]);
});

test("a film report keeps separate moves apart and leaves decoration alone", () => {
	const one = (frames, make, more) => analyse({ ...film(frames, (frame) => [node(1, make(frame))].flat()), ...more });
	const ramp = (frame, start, length) => Math.min(Math.max((frame - start) / length, 0), 1);
	// Two short moves with a rest between them are not one slow move.
	const twice = one(70, (frame) => ({ x: 40 * ramp(frame, 2, 10) + 40 * ramp(frame, 50, 10) }));
	assert.deepEqual(twice.elements[0].changes.map(({ from, to, durationMs }) => [from, to, durationMs]), [[0, 40, 167], [40, 80, 167]]);
	assert.deepEqual(twice.issues, []);
	const pressed = one(40, (frame) => ({ scale: 1 - 0.04 * (ramp(frame, 2, 6) - ramp(frame, 8, 6)) }));
	assert.equal(pressed.elements[0].changes[0].back, 0.96);
	assert.equal(pressed.elements[0].changes[0].repeats, undefined);
	assert.deepEqual(pressed.issues, []);
	const drift = (frame) => ({ x: 100 * ramp(frame, 0, 60) });
	assert.deepEqual(rules(one(80, drift).issues), ["slow"]);
	assert.deepEqual(one(80, (frame) => ({ ...drift(frame), hidden: true })).issues, []);
	assert.deepEqual(one(80, (frame) => ({ ...drift(frame), opacity: 0 })).elements, []);
	const loop = one(40, drift, { moving: [{ key: 1, endless: true }] });
	assert.equal(loop.elements[0].changes[0].repeats, true);
	assert.deepEqual(loop.issues, []);
	const swap = (key) => analyse(film(20, (frame) => [frame < 10 ? node(1, { w: 200 }) : node(key, { w: 200, y: key === 2 ? 4 : 300 })]));
	assert.deepEqual(rules(swap(2).issues), []);
	assert.deepEqual(rules(swap(3).issues), ["vanishes"]);
});

test("zoomed film frames keep their exact scale, and a picture that is too large is refused", () => {
	const sheet = (zoom, count) => filmSheet({ painted: [[0, "x"]], picked: Array.from({ length: count }, (_, i) => i), area: { x: 0, y: 0, width: 100, height: 50 }, viewport: { width: 640, height: 480 }, report: { elements: [] }, zoom });
	assert.match(sheet(6, 4).html, /scale\(6\)/);
	assert.throws(() => sheet(8, 24), /Show fewer frames/);
});

test("children that only follow a moving parent are not reported on their own", () => {
	const report = analyse(film(12, (frame) => [node(1, { x: frame * 5 }), node(2, { parent: 1, x: 10 + frame * 5, w: 20 })]));
	assert.deepEqual(report.elements.map(({ key }) => key), [1]);
	assert.equal(report.followers, 1);
});

test("the review finds contrast, tiny targets, uneven gaps and off-center icons, and passes a clean screen", () => {
	const screen = (nodes) => rules(review({ nodes, width: 1280, height: 720 }));
	const text = { text: "Hello", size: 16, weight: 400, ink: "#ffffff", inkAlpha: 1, fits: true };
	assert.equal(contrast([0, 0, 0], [255, 255, 255]), 21);
	assert.deepEqual(screen([node(1, text)]), []);
	assert.deepEqual(screen([node(1, { ...text, ink: "#555555" })]), ["low-contrast"]);
	assert.deepEqual(screen([node(1, { active: true, h: 16 })]), ["small-target"]);
	assert.deepEqual(screen([node(1, { x: 0 }), node(2, { x: 108 }), node(3, { x: 218 })]), ["uneven-gaps"]);
	const icon = (w) => [node(1, { w: 36, h: 36 }), node(2, { parent: 1, x: (36 - w) / 2, y: (36 - w) / 2, w, h: w, fillAlpha: 0, image: "rbxassetid://1" })];
	assert.deepEqual(screen(icon(16)), []);
	assert.ok(screen(icon(15)).includes("off-centre"));
	const row = (more) => [node(1, { x: 0.5, w: 20, ...more }), node(2, { x: 28.5, w: 20, ...more }), node(3, { x: 58.5, w: 20, ...more })];
	assert.deepEqual(screen(row()), ["uneven-gaps", "between-pixels"]);
	assert.deepEqual(screen(row({ hidden: true })), []);
	assert.deepEqual(screen([node(9, { rotation: 8, fillAlpha: 0 }), ...row({ parent: 9 })]), []);
	// The panel ends before the text box does, but not before its letters.
	const panel = node(1, { w: 200, fill: "#ffffff" });
	assert.deepEqual(screen([panel, node(2, { ...text, w: 300, ink: "#111111", fillAlpha: 0, align: "Left" })]), []);
	assert.deepEqual(screen([panel, node(2, { ...text, w: 300, ink: "#111111", fillAlpha: 0, align: "Right" })]), ["low-contrast"]);
	// Two boxes that make up one panel, and a panel that ends halfway through the word.
	const halves = (second) => [node(1, { x: 0, w: 20, fill: "#ffffff" }), node(2, { x: 20, w: 80, fill: second }), node(3, { ...text, x: 0, w: 48, ink: "#111111", fillAlpha: 0, align: "Left" })];
	assert.deepEqual(screen(halves("#eeeeee")), []);
	assert.deepEqual(screen(halves("#222222")), ["low-contrast"]);
	// Text that is still fading in is not finished.
	assert.deepEqual(rules(review({ nodes: [node(1, { ...text, ink: "#555555" })], width: 1280, height: 720, moving: [{ key: 1 }] })), []);
});

test("the review finds content that is hidden, stacked, collapsed or off screen", () => {
	const screen = (nodes) => rules(review({ nodes, width: 1280, height: 720 }));
	const text = { text: "Hello", size: 16, weight: 400, ink: "#ffffff", inkAlpha: 1, fits: true, fillAlpha: 0 };
	const root = node(1, { w: 1280, h: 720 }), card = node(2, { parent: 1, w: 400, h: 200 });
	assert.deepEqual(screen([root, card, node(3, { ...text, parent: 2 }), node(4, { parent: 2, flows: false })]), ["covered"]);
	assert.deepEqual(screen([root, card, node(3, { ...text, parent: 2, paint: 9 }), node(4, { parent: 2, flows: false })]), []);
	assert.deepEqual(screen([root, node(2, { parent: 1, x: 8 }), node(3, { parent: 1, x: 10 })]), ["stacked"]);
	assert.deepEqual(screen([root, node(2, { parent: 1, h: 0 }), node(3, { ...text, parent: 2, visible: { x: 0, y: 0, w: 0, h: 0 } })]), ["collapsed"]);
	assert.deepEqual(screen([root, node(2, { ...text, parent: 1, y: 900, visible: { x: 0, y: 900, w: 0, h: 0 } })]), ["off-screen"]);
	assert.deepEqual(screen([root, node(2, { ...text, parent: 1, fits: false, truncates: true })]), []);
	assert.deepEqual(screen([root, node(2, { ...text, parent: 1, tag: "svg", text: "◆" })]), ["unknown-icon"]);
	// Dark on a light gradient reads well, although the plain fill below it is dark.
	const gradient = node(2, { parent: 1, gradient: ["#ffffff", "#dddddd"] });
	assert.deepEqual(screen([root, gradient, node(3, { ...text, parent: 2, ink: "#111111" })]), []);
	assert.deepEqual(screen([root, gradient, node(3, { ...text, parent: 2, ink: "#eeeeee" })]), ["low-contrast"]);
});

test("CSS without an effect is named with its line, and comments and strings are left alone", () => {
	const known = { properties: ["color", "content", "font-family"], selectors: [":hover", "::before"], fonts: ["Fredoka One"] };
	assert.deepEqual(ignoredCss([{ path: "a", css: '.x { color: red; }\n/* filter: none; */\n.x::before { content: "zoom: 1;"; }\n.x:hover { zoom: 2; }\n.x:target { --a: 1; }' }], known),
		["- zoom (a.css:4)", "- :target (a.css:5)"]);
	assert.deepEqual(ignoredCss([{ path: "a", css: '.x { font-family: "Fredoka One"; } .y { font-family: Geist, "Inter Display", sans-serif; } .z { font-family: Papyrus; }' }], known).map((line) => line.split(":")[1].trim()), ["Papyrus (a.css"]);
});

test("tool arguments are checked and every guide opens", () => {
	const act = labTools.find(({ name }) => name === "lab_act");
	assert.equal(argumentProblem(act, { steps: ["click Save"] }), undefined);
	for (const bad of [{}, { steps: "click" }, { steps: [1] }, { steps: [], extra: 1 }, []]) assert.ok(argumentProblem(act, bad));
	for (const topic of topics) assert.ok(guide(topic).text.length > 1500, topic);
	assert.throws(() => guide("../package.json"), /Choose/);
	for (const { name, description } of labTools) assert.ok(description.length > 80, name);
});

const starter = fileURLToPath(new URL("../../examples/starter", import.meta.url));
let project, lab;
const write = (path, text) => writeFileSync(join(project, path), text);

before(() => {
	project = mkdtempSync(join(tmpdir(), "hula-lab-"));
	for (const dir of ["src/client", "src/shared/styles"]) mkdirSync(join(project, dir), { recursive: true });
	symlinkSync(join(starter, "node_modules"), join(project, "node_modules"), "dir");
	write("package.json", "{}");
	write("hula.json", "{}");
	write("src/client/App.tsx", `import { Hula } from "@hula/core";
import { useState } from "@rbxts/react";
export function App() {
	const [name, setName] = useState("");
	const [open, setOpen] = useState(false);
	return <main class="page">
		<input id="name" value={name} onChange={(event) => setName(event.target.value)} />
		<button id="go" class="go" onClick={() => { print("pressed"); task.spawn(() => { task.wait(0.1); setOpen(true); }); }}>Go</button>
		{open && <p id="hello" class="hello">Hello {name}</p>}
		<div class="corner"><button id="under" class="fill">Under</button><button id="over" class="fill">Over</button></div>
	</main>;
}`);
	write("src/shared/styles/app.css", `.page { width: 100%; height: 100%; padding: 24px; display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.corner { position: absolute; right: 0; bottom: 0; width: 60px; height: 40px; } .fill { position: absolute; inset: 0; }
.go { width: 120px; height: 40px; background: #2255cc; color: #ffffff; transition: background-color 150ms linear; } .go:hover { background: #3366ee; }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
.hello { color: #ffffff; animation: rise 200ms ease-out both; }`);
	lab = new Lab(project);
});
after(() => lab.close());

test("a project opens, takes typing and clicks, films its entry and keeps state across a CSS edit", { timeout: 60000 }, async () => {
	const opened = await lab.open({ size: "640x480", picture: false });
	assert.match(opened.text, /Screen 640 x 480/);

	const acted = await lab.act({ steps: ["click #name", "type Ada", "click Go"], picture: false });
	assert.match(acted.text, /Appeared: p#hello\.hello "Hello Ada"/);
	assert.match(acted.text, /print: pressed/);
	assert.match((await lab.inspect({ target: "#go" })).text, /120x40, fill #3366ee/);

	const filmed = await lab.film({ steps: ["remount", "click Go"], ms: 700 });
	assert.match(filmed.text, /p#hello\.hello[^\n]*appears at \d+ ms[^\n]*\n\s+y [\d.]+ -> [\d.]+, [^\n]*ease-out/);

	await lab.act({ steps: ["click #name", "type Bo", "click Go"], picture: false });
	write("src/shared/styles/late.css", ".hello { color: #ffcc00; zoom: 2; }");
	const restyled = await lab.inspect({ target: "#hello" });
	assert.match(restyled.text, /without losing state/);
	assert.match(restyled.text, /"Hello Bo".*#ffcc00/);

	assert.match((await lab.film({ steps: ["remount", "click Go"], ms: 500, target: "#hello" })).text, /p#hello/);
	const focused = await lab.act({ steps: ["focus .page #go", "key Return"], picture: false });
	assert.match(focused.text, /Did: focus button#go[^\n]*\nDid: key Return[^]*print: pressed/);
	await assert.rejects(lab.look({ target: ".page .go [2]" }), /has 1 match/);

	const failed = await lab.act({ steps: ["click #missing", "click Go"], picture: false });
	assert.match(failed.text, /Step 1 failed and the rest were skipped/);
	const covered = await lab.act({ steps: ["click #under"], picture: false });
	assert.match(covered.text, /button#under[^\n]* cannot be reached: button#over/);
	assert.match((await lab.act({ steps: ["scroll #go 50"], picture: false })).text, /Nothing at the center of button#go[^\n]* scrolls/);
	assert.match((await lab.check({ sizes: ["mobile"] })).text, /mobile \(390 x 844\)/);
	await assert.rejects(lab.open({ entry: "../../secret" }), /No \.\.\/\.\.\/secret/);
});

test("broken code and endless loops end with an error, and the next open works", { timeout: 60000 }, async () => {
	write("src/client/Waits.tsx", `import { Hula } from "@hula/core";
import { useEffect, useState } from "@rbxts/react";
export function App() {
	const [text, setText] = useState("start");
	useEffect(() => {
		task.spawn(() => {
			const [ok, value] = pcall(() => { task.wait(0.2); return "done"; });
			setText(ok ? tostring(value) : "failed");
		});
	}, []);
	return <p id="text">{text}</p>;
}`);
	assert.match((await lab.open({ entry: "Waits", picture: false })).text, /Screen/);
	assert.match((await lab.inspect({ target: "#text" })).text, /"done"/);
	write("src/client/Broken.tsx", "export function App() { return missingThing.value; }");
	await assert.rejects(lab.open({ entry: "Broken", picture: false }), /missingThing/);
	await assert.rejects(lab.look({}), /missingThing/);
	await assert.rejects(lab.open({ entry: "../../hula.json" }), /No /);
	assert.match((await lab.open({ entry: "App", picture: false })).text, /Screen 1280 x 720/);
});

test("waits pause through props, pcall and other files, and promises follow the lab clock", { timeout: 60000 }, async () => {
	write("src/client/parts.tsx", `import { Hula } from "@hula/core";
import { useState } from "@rbxts/react";
export function pay(price: number) { return settle(price); }
function settle(price: number) { task.wait(0.3); return price > 0; }
export async function load(name: string) {
	await Promise.delay(0.2);
	task.wait(0.1);
	return name.upper();
}
export function Buy({ id, onBuy, onDone }: { id: string; onBuy: (price: number) => boolean; onDone?: () => void }) {
	const [text, setText] = useState("Buy");
	return <button id={id} class="go" onClick={() => {
		setText("Wait");
		const [ok, bought] = pcall(() => onBuy(5));
		setText(ok && bought ? "Fitted" : "Failed");
		onDone?.();
	}}>{text}</button>;
}`);
	write("src/client/Shop.tsx", `import { Hula } from "@hula/core";
import { useState } from "@rbxts/react";
import { Buy, load, pay } from "./parts";
export function App() {
	const [log, setLog] = useState("none");
	return <main class="page">
		<Buy id="paid" onBuy={(price) => pay(price)} />
		<Buy id="plain" onBuy={() => true} />
		<Buy id="broken" onBuy={() => { task.wait(0.1); error("no money"); return true; }} />
		<button id="load" onClick={async () => setLog(await load("tires"))}>Load</button>
		<button id="chain" onClick={() => {
			new Promise<string>((resolve, reject) => { task.delay(0.1, () => reject("late")); })
				.catch((reason) => Promise.all([Promise.delay(0.1).then(() => reason), Promise.race([Promise.delay(5), Promise.resolve("first")])]))
				.then((both) => setLog((both as string[]).join(" ")))
				.finally(() => print("over"));
		}}>Chain</button>
		<button id="arrays" onClick={() => setLog("abc".reverse() + [1, 2, 3].mapFiltered((n) => n > 1 ? n * 2 : undefined).join(","))}>Arrays</button>
		<p id="log">{log}</p>
	</main>;
}`);
	await lab.open({ entry: "Shop", size: "640x480", picture: false });
	const run = async (...steps) => (await lab.act({ steps, picture: false })).text;
	const text = async (target) => /"(.*?)"/.exec((await lab.inspect({ target })).text.split("\n").at(-1))[1];
	// The wait is exact, so the second click lands while the first purchase still runs.
	await run("click #paid", "wait 100", "click #plain", "wait 50");
	assert.deepEqual([await text("#paid"), await text("#plain")], ["Wait", "Fitted"]);
	await run("wait 300");
	assert.equal(await text("#paid"), "Fitted");
	await run("click #broken");
	assert.equal(await text("#broken"), "Failed");
	await run("click #load", "wait 100");
	assert.equal(await text("#log"), "none");
	await run("wait 300");
	assert.equal(await text("#log"), "TIRES");
	assert.match(await run("click #chain"), /print: over/);
	assert.equal(await text("#log"), "late first");
	await run("click #arrays");
	assert.equal(await text("#log"), "cba4,6");
	assert.doesNotMatch(await run("wait 10"), /cannot resume/);
});

test("a film can follow an element that is gone by the end", { timeout: 60000 }, async () => {
	write("src/client/Gone.tsx", `import { Hula } from "@hula/core";
import { useState } from "@rbxts/react";
export function App() {
	const [open, setOpen] = useState(true);
	return <main class="page"><button id="close" onClick={() => setOpen(false)}>Close</button>{open && <p class="hello toast">Saved</p>}</main>;
}`);
	await lab.open({ entry: "Gone", picture: false });
	assert.match((await lab.film({ steps: ["wait 50", "click #close"], ms: 300, target: ".toast" })).text, /p\.hello\.toast "Saved" \(gone at \d+ ms\)/);
	await lab.open({ entry: "Gone", picture: false });
	await assert.rejects(lab.film({ steps: ["click #close"], target: ".nowhere" }), /Nothing on screen matches/);
});

test("the command prints its usage without a project", () => {
	const hula = fileURLToPath(new URL("./hula.mjs", import.meta.url));
	for (const args of [["--help"], ["film", "--help"]]) assert.match(execFileSync(process.execPath, [hula, "lab", ...args], { cwd: tmpdir(), encoding: "utf8" }), /50 to 5000/);
});
