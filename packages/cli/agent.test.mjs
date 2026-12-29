// Exercise the Studio agent through CLI commands, the MCP adapter and the local bridge.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { inflateSync } from "node:zlib";
import { exchange, openAgent } from "./studio/bridge/agent-bridge.mjs";
import { parseAction, runAgent } from "./studio/agent/agent.mjs";
import { respond } from "./studio/agent/agent-mcp.mjs";
import { validateLayout, audit } from "./studio/agent/agent-report.mjs";

const runFile = promisify(execFile);

function project(t) {
	const dir = mkdtempSync(join(tmpdir(), "hula-agent-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}
const button = { kind: "TextButton", parent: 0, target: "play", x: 0, y: 0, w: 2, h: 1,
	text: "Play", size: 14, fits: true, active: true, color: "#ffffff", background: "#000000", opacity: 1 };
const layout = { width: 2, height: 1, nodes: [button], truncated: false };
const bytes = Buffer.from([255, 0, 0, 255, 0, 255, 0, 255]);
const shot = { ...layout, rgba: bytes.toString("base64") };

async function packedStudio(t) {
	const dir = project(t);
	const archive = join(dir, "hula.tgz");
	await runFile("bun", ["pm", "pack", "--ignore-scripts", "--filename", archive], {
		cwd: new URL(".", import.meta.url), timeout: 10000,
	});
	await runFile("tar", ["-xzf", archive], { cwd: dir, timeout: 5000 });
	const studio = join(dir, "package", "studio");
	const { tree } = JSON.parse(readFileSync(join(studio, "plugin.project.json"), "utf8"));
	assert.equal(tree.Protocol?.$path, "protocol.json");
	return studio;
}

test("Packed CLI and MCP read the protocol embedded by the Studio plugin project", async (t) => {
	const studio = await packedStudio(t);
	const file = join(studio, "protocol.json");
	const protocol = JSON.parse(readFileSync(file, "utf8"));
	// Change only the unpacked fixture so hard-coded copies of the defaults cannot pass.
	protocol.limits.maxWheel = 3;
	writeFileSync(file, JSON.stringify(protocol));
	const agent = await import(pathToFileURL(join(studio, "agent/agent.mjs")));
	const mcp = await import(pathToFileURL(join(studio, "agent/agent-mcp.mjs")));
	const { tools } = (await mcp.respond({ id: 1, method: "tools/list" })).result;
	const { wheel } = tools.find((tool) => tool.name === "studio_scroll").inputSchema.properties;
	assert.equal(wheel.minimum, -3);
	assert.equal(wheel.maximum, 3);
	assert.equal(agent.parseAction(["scroll", "0", "1", "3"]).wheel, 3);
	assert.throws(() => agent.parseAction(["scroll", "0", "1", "4"]), /Usage/);
	const reply = await callTool("scroll", { x: 0, y: 1, wheel: -4 }, assert.fail, mcp.respond);
	assert.equal(reply.error.code, -32602);
});

test("Wider packed limits reach the Studio request adapter through CLI, MCP and replay", async (t) => {
	const dir = project(t);
	const studio = await packedStudio(t);
	const file = join(studio, "protocol.json");
	const protocol = JSON.parse(readFileSync(file, "utf8"));
	protocol.limits.maxWheel = 100;
	protocol.limits.maxDimension = 100001;
	writeFileSync(file, JSON.stringify(protocol));
	const agent = await import(pathToFileURL(join(studio, "agent/agent.mjs")));
	const { respond } = await import(pathToFileURL(join(studio, "agent/agent-mcp.mjs")));
	const { tools } = (await respond({ id: 1, method: "tools/list" })).result;
	const { x, wheel } = tools.find(tool => tool.name === "studio_scroll").inputSchema.properties;
	assert.equal(x.maximum, 100000);
	assert.deepEqual(rules(wheel), { type: "integer", minimum: -100, maximum: 100, not: { const: 0 } });

	const calls = [];
	const request = async (_, cmd) => { calls.push(cmd); return layout; };
	const cli = (...args) => agent.runAgent(dir, args, request);
	const mcp = (action, args) => callTool(action, args, (_, cmd) => agent.runCommand(dir, cmd, request), respond);
	await cli("record", "start");
	await cli("scroll", "100000", "0", "100");
	assert.equal((await mcp("scroll", { x: 0, y: 1, wheel: -100 })).result.isError, undefined);
	const expected = [{ action: "scroll", x: 100000, y: 0, wheel: 100 }, { action: "scroll", x: 0, y: 1, wheel: -100 }];
	assert.deepEqual(calls, expected);
	assert.equal((await cli("record", "stop")).count, 2);
	assert.equal((await mcp("replay", {})).result.isError, undefined);
	assert.deepEqual(calls, [...expected, ...expected]);
	for (const steps of [-101, 0, 101]) {
		await assert.rejects(cli("scroll", "0", "0", String(steps)), /Usage/);
		assert.equal((await mcp("scroll", { x: 0, y: 0, wheel: steps })).error.code, -32602);
	}
	assert.equal(calls.length, 4);
});

test("Packed agent refuses ambiguous actions, unsupported metadata and missing handlers", async (t) => {
	const studio = await packedStudio(t);
	const mutations = [
		p => { p.localActions.inspect = []; },
		p => { p.localActions.unknown = []; },
		p => { p.actions.audit = p.localActions.audit; delete p.localActions.audit; },
		p => { p.localActions.record = []; },
		p => { delete p.localActions.compare; },
		p => { p.actions.unknown = []; },
		p => { delete p.actions.screenshot; },
		p => { p.actions.click = ["x", "x"]; },
		p => { p.actions.click = ["x", "constructor"]; },
		p => { p.actions.audit_devices = []; },
		p => { p.recordable.push("text"); },
		p => { p.recordable.push("inspect"); },
		p => { p.recordable.push("record"); },
		p => { p.recordModes.push("resume"); },
		p => { p.limits.maxWheel = 1.5; },
		p => { p.limits.maxTextBytes = 200; },
	];
	for (const [index, mutate] of mutations.entries()) {
		const copy = studio + index;
		cpSync(studio, copy, { recursive: true });
		const file = join(copy, "protocol.json");
		const protocol = JSON.parse(readFileSync(file, "utf8"));
		mutate(protocol);
		writeFileSync(file, JSON.stringify(protocol));
		await assert.rejects(import(pathToFileURL(join(copy, "agent/agent-mcp.mjs"))), /Invalid|disagree|command budget/, String(mutate));
	}
});

test("Agent Update rejects malformed commands and absent preview sessions", async (t) => {
	for (const args of [["click", "-1", "3"], ["scroll", "0", "0", "0"], ["run"], ["inspect", "extra"]]) {
		assert.throws(() => parseAction(args), /Usage/);
	}
	assert.deepEqual(parseAction(["scroll", "10", "20", "-2"]), { action: "scroll", x: 10, y: 20, wheel: -2 });
	assert.deepEqual(parseAction(["scroll", "00001", "00000", "-10"]), { action: "scroll", x: 1, y: 0, wheel: -10 });
	for (const token of ["01", "-01", "+1", "1e0", " 1", "1.0", "0x1", "1\n", 1]) {
		assert.throws(() => parseAction(["scroll", "0", "0", token]), /Usage/);
	}
	assert.throws(() => parseAction(["hover", "000001", "0"]), /Usage/);
	await assert.rejects(runAgent(project(t), ["inspect"]), /Start hula dev/);
	await assert.rejects(runAgent(project(t), ["compare"]), /two agent/);
});

test("Agent input accepts bounded drag, key and text commands that fit the ticketed claim", async () => {
	for (const [args, expected] of [
		[["drag", "0", "1", "16383", "3"], { action: "drag", x: 0, y: 1, toX: 16383, toY: 3 }],
		[["key", "Return"], { action: "key", key: "Return" }],
		[["key", "K"], { action: "key", key: "K" }],
		[["text", "🌿".repeat(20)], { action: "text", text: "🌿".repeat(20) }],
		[["text", '"'.repeat(80)], { action: "text", text: '"'.repeat(80) }],
	]) {
		const report = await runAgent("unused", args, async (_, cmd) => {
			assert.deepEqual(cmd, expected);
			assert.ok(Buffer.byteLength(JSON.stringify({ ...cmd, ticket: "0".repeat(36) })) <= 256);
			return layout;
		});
		assert.equal(report.count, 1);
	}
	await assert.rejects(runAgent("unused", ["text", "test"], async () => ({ error: "ERR_FOCUS" })), /editable text box/);
	for (const args of [
		["drag", "0", "0", "1"], ["drag", "0", "0", "-1", "3"], ["drag", "0", "0", "1", "16384"],
		["drag", "1.5", "0", "1", "2"], ["drag", "0", "0", "1", "2", "3"], ["drag", "0", "0", 1, "2"],
		["key", "LeftControl"], ["key", "F1"], ["key", "return"], ["key", "Tab", "Space"],
		["text"], ["text", ""], ["text", "a", "b"], ["text", "a\nb"], ["text", "\x7f"], ["text", "\u0085"],
		["text", "\u2028"], ["text", "\ud800"], ["text", "é".repeat(41)], ["text", "a".repeat(81)],
	]) assert.throws(() => parseAction(args), /Usage/);
});

function callTool(action, args, run, adapter = respond) {
	return adapter({
		id: 2, method: "tools/call", params: { name: "studio_" + action, arguments: args },
	}, "unused", "test", run);
}

// The value rules of a field, without its explanation for agents.
function rules({ description, ...schema }) {
	return schema;
}

test("Every MCP tool explains its fields and warns before it changes anything", async () => {
	const { tools } = (await respond({ id: 1, method: "tools/list" })).result;
	const names = new Set(tools.map((tool) => tool.name));
	for (const { name, description, annotations, inputSchema } of tools) {
		for (const [field, schema] of Object.entries(inputSchema.properties)) assert.ok(schema.description, `${name} ${field}`);
		for (const [mention] of description.matchAll(/(?:studio|lab)_[a-z_]+/g)) assert.ok(names.has(mention), `${name} mentions ${mention}`);
		assert.equal(annotations.readOnlyHint, ["studio_inspect", "studio_audit", "studio_compare", "lab_look", "lab_inspect", "lab_guide"].includes(name), name);
	}
	for (const name of ["hover", "click", "scroll", "drag", "key", "text", "replay"]) {
		assert.equal(tools.find((tool) => tool.name === "studio_" + name).annotations.destructiveHint, true);
	}
});

test("CLI and MCP agree on pointer limits and nonzero wheel steps", async () => {
	const { tools } = (await respond({ id: 1, method: "tools/list" })).result;
	const pixel = { type: "integer", minimum: 0, maximum: 16383 };
	for (const action of ["hover", "click", "scroll", "drag"]) {
		const { properties } = tools.find((tool) => tool.name === "studio_" + action).inputSchema;
		for (const field of action === "drag" ? ["x", "y", "toX", "toY"] : ["x", "y"]) {
			assert.deepEqual(rules(properties[field]), pixel);
		}
		if (action === "scroll") {
			assert.deepEqual(rules(properties.wheel), { type: "integer", minimum: -10, maximum: 10, not: { const: 0 } });
		}
	}
	for (const wheel of [-10, 10]) {
		const reply = await callTool("scroll", { wheel, y: 16383, x: 0 }, (_, command) => command);
		assert.deepEqual(JSON.parse(reply.result.content[0].text), { action: "scroll", x: 0, y: 16383, wheel });
	}
	for (const invalid of [{ x: -1 }, { y: 16384 }, { x: 0.5 }, { wheel: -11 }, { wheel: 0 }, { wheel: 11 }, { wheel: 1.5 }]) {
		const args = { x: 0, y: 16383, wheel: 1, ...invalid };
		assert.throws(() => parseAction(["scroll", String(args.x), String(args.y), String(args.wheel)]), /Usage/);
		assert.equal((await callTool("scroll", args, assert.fail)).error.code, -32602);
	}
});

test("MCP advertises and enforces exact input arguments before dispatch", async () => {
	const { tools } = (await respond({ id: 1, method: "tools/list" })).result;
	for (const [action, args, argv] of [
		["drag", { toY: 0, toX: 42, y: 2, x: 1 }, ["drag", "1", "2", "42", "0"]],
		["key", { key: "Down" }, ["key", "Down"]],
		["text", { text: "two words" }, ["text", "two words"]],
	]) {
		const schema = tools.find((tool) => tool.name === "studio_" + action).inputSchema;
		assert.equal(schema.additionalProperties, false);
		assert.deepEqual(schema.required.toSorted(), Object.keys(args).sort());
		const reply = await callTool(action, args, async (_, command) => command);
		assert.deepEqual(JSON.parse(reply.result.content[0].text), parseAction(argv));
	}
	for (const [action, args] of [
		["drag", { x: 0, y: 1, toX: 2 }], ["drag", { x: 0, y: 1, toX: "2", toY: 3 }],
		["drag", { x: 0, y: 1, toX: 2, toY: 16384 }], ["drag", { x: -1, y: 1, toX: 2, toY: 3 }],
		["key", { key: "LeftAlt" }], ["key", { key: "Tab", repeat: 2 }], ["key", { key: ["Tab"] }],
		["text", { text: 1 }], ["text", { text: "" }], ["text", { text: "\0" }], ["text", { text: "🌿".repeat(21) }],
		["scroll", { x: 1, y: 2, wheel: 0 }], ["inspect", null],
	]) assert.equal((await callTool(action, args, assert.fail)).error.code, -32602);
});

test("Agent Update validates reports, detects clipping, overlap and text risks", () => {
	assert.equal(audit(validateLayout(layout)).issueCount, 0);
	for (const node of [{ parent: 1 }, { x: Infinity }, { text: "a".repeat(641) }, { script: true }]) {
		assert.throws(() => validateLayout({ ...layout, nodes: [{ ...button, ...node }] }));
	}
	assert.throws(() => validateLayout({ ...layout, nodes: Array(601).fill(button) }));
	const overlap = { ...button, w: 10, h: 10, size: 9, fits: false, color: "#111111" };
	const result = audit({ ...layout, nodes: [overlap, overlap] });
	for (const issue of ["text-does-not-fit", "small-text", "possible-low-contrast", "possible-clipping", "possible-overlap"]) {
		assert.ok(result.issues.some((row) => row.issue === issue));
	}
	assert.equal(audit({ ...layout, nodes: [] }).issues[0].issue, "empty-preview");
});

test("Agent Update saves two captures, compares them and never substitutes fake pixels", async (t) => {
	const dir = project(t);
	const save = (reply) => runAgent(dir, ["screenshot"], async () => reply);
	await assert.rejects(save(layout), /invalid Studio pixels/);
	await assert.rejects(save({ error: "ERR_CAPTURE_GUARD" }), /boundary/);
	const first = await save(shot);
	const png = readFileSync(first.png);
	assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
	assert.deepEqual(inflateSync(png.subarray(41, 41 + png.readUInt32BE(33))), Buffer.concat([Buffer.of(0), bytes]));
	await save({ ...shot, nodes: [{ ...button, text: "Resume" }] });
	const diff = await runAgent(dir, ["compare"]);
	assert.deepEqual(diff.changed, [{ key: "#play", fields: ["text"] }]);
	assert.ok(diff.images.every(existsSync));
	await runAgent(dir, ["snapshot"], async () => layout);
	assert.equal(existsSync(first.png), false);
});

test("Reading capture and recording status leaves a clean project untouched", async t => {
	const dir = project(t);
	await assert.rejects(runAgent(dir, ["compare"]), /two agent/);
	await assert.rejects(runAgent(dir, ["verify"]), /snapshot/);
	assert.equal((await runAgent(dir, ["record", "status"])).active, false);
	await runAgent(dir, ["audit"], async () => layout);
	assert.equal(existsSync(join(dir, "node_modules")), false);
});

test("A failed screenshot preserves both saved layouts and the recording, then rotation resumes", async (t) => {
	const dir = project(t);
	const save = (width) => runAgent(dir, ["snapshot"], async () => ({ ...layout, width }));
	await runAgent(dir, ["record", "start"]);
	const first = await runAgent(dir, ["screenshot"], async () => shot);
	const second = await save(10);
	const compare = () => runAgent(dir, ["compare"]);
	const before = await compare();
	assert.deepEqual(before.images, [first.png, undefined]);
	const folder = dirname(second.snapshot);
	// Refuse a non-file at the spare destination without disturbing either live slot.
	const blocked = join(folder, "capture-2.png");
	mkdirSync(blocked);
	await assert.rejects(runAgent(dir, ["screenshot"], async () => shot), /evidence/);
	assert.deepEqual(await compare(), before);
	assert.equal(existsSync(join(folder, "capture-2.json")), false);
	rmSync(blocked, { recursive: true });
	// A second link prevents the final atomic publish after both spare files are staged.
	const copy = join(folder, "linked-index");
	linkSync(join(folder, "history.json"), copy);
	await assert.rejects(runAgent(dir, ["screenshot"], async () => shot), /Unexpected file in the Hula cache/);
	assert.equal(existsSync(join(folder, "capture-2.json")), false);
	assert.equal(existsSync(blocked), false);
	assert.equal(existsSync(join(folder, "history.json.lock")), false);
	rmSync(copy);
	assert.deepEqual(await compare(), before);
	await save(12);
	assert.deepEqual((await compare()).images, [undefined, undefined]);
	assert.equal(existsSync(first.png), false);
	assert.equal((await runAgent(dir, ["record", "status"])).active, true);
});

test("Evidence rejects invalid slot names and rechecks the directory after a Studio reply", async t => {
	const dir = project(t);
	const { snapshot } = await runAgent(dir, ["snapshot"], async () => layout);
	const folder = dirname(snapshot);
	const index = join(folder, "history.json");
	const original = readFileSync(index);
	writeFileSync(index, JSON.stringify({ ...JSON.parse(original), previous: "../reload" }));
	await assert.rejects(runAgent(dir, ["snapshot"], async () => layout), /Invalid evidence index/);
	assert.ok(existsSync(snapshot));
	const other = project(t);
	await assert.rejects(runAgent(dir, ["snapshot"], async () => {
		rmSync(folder, { recursive: true });
		symlinkSync(other, folder, "junction");
		return layout;
	}), /local agent cache/);
	assert.equal(existsSync(join(other, "history.json")), false);
});

test("Verify rejects an intervening capture instead of comparing against a different baseline", async (t) => {
	const dir = project(t);
	await runAgent(dir, ["snapshot"], async () => layout);
	await assert.rejects(runAgent(dir, ["verify"], async () => {
		await runAgent(dir, ["snapshot"], async () => ({ ...layout, nodes: [] }));
		return layout;
	}), /baseline changed/i);
	const result = await runAgent(dir, ["compare"]);
	assert.deepEqual(result.removed, ["#play"]);
});

test("Existing snapshots survive migration and missing images never produce a screenshot path", async (t) => {
	const dir = project(t);
	const folder = join(dir, "node_modules/.cache/hula/evidence");
	mkdirSync(folder, { recursive: true });
	const at = "2026-01-01T00:00:00.000Z";
	writeFileSync(join(folder, "current.json"), JSON.stringify({ at, image: false, layout }));
	const saved = await runAgent(dir, ["screenshot"], async () => shot);
	const compare = () => runAgent(dir, ["compare"]);
	assert.equal((await compare()).before, at);
	assert.deepEqual((await compare()).images, [undefined, saved.png]);
	rmSync(saved.png);
	assert.deepEqual((await compare()).images, [undefined, undefined]);
});

test("Agent Update MCP exposes PNG and structured metadata with strict parameters", async () => {
	const req = { id: 1, method: "tools/call", params: { name: "studio_screenshot" } };
	const response = await respond(req, "unused", "test", async (_, args, request, inline) => {
		assert.deepEqual(args, { action: "screenshot" });
		assert.equal(inline, true);
		return { pngBase64: "YQ==", count: 1 };
	});
	assert.equal(response.result.content[1].mimeType, "image/png");
	assert.equal(response.result.content[0].text, '{"count":1}');
	req.params.arguments = { url: "untrusted" };
	assert.equal((await respond(req)).error.code, -32602);
});

test("Agent Update loopback accepts one claimant, rejects browser origins and tears down on timeout", async (t) => {
	const dir = project(t);
	const feed = openAgent(dir);
	t.after(feed.stop);
	const result = exchange(dir, { action: "inspect" }, 4000);
	await assert.rejects(exchange(dir, { action: "click" }), /Another agent/);
	let request;
	for (let i = 0; i < 80; i++) {
		request = JSON.parse(readFileSync(feed.path, "utf8"));
		if (request.id) break;
		await wait(10);
	}
	const post = (key, body, headers = {}) => fetch("http://127.0.0.1:" + request.port + "/hula/" + request.id + "/" + key, {
		method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
	});
	assert.equal((await post("claim", {}, { Origin: "https://example.org" })).status, 400);
	const cmd = await (await post("claim", { version: 1 })).json();
	assert.equal(cmd.action, "inspect");
	assert.equal((await post("claim", {})).status, 400);
	assert.equal((await post("wrong", layout)).status, 400);
	assert.equal((await post(cmd.ticket, layout)).status, 200);
	assert.deepEqual(await result, layout);
	assert.equal(existsSync(feed.path + ".lock"), false);
	await assert.rejects(exchange(dir, { action: "inspect" }, 30), /did not respond/);
	assert.equal(existsSync(feed.path + ".lock"), false);
	feed.stop();
	assert.equal(existsSync(feed.path), false);
});

test("Only opted-in, successful agent pointer and key commands are recorded and replayed", async (t) => {
	const dir = project(t);
	const file = join(dir, "node_modules/.cache/hula/evidence/recording.json");
	const calls = [];
	const run = (...args) => runAgent(dir, args, async (_, cmd) => {
		calls.push(cmd);
		return layout;
	});
	await run("click", "0", "0");
	assert.equal((await run("record", "status")).active, false);
	assert.equal(existsSync(file), false);
	await assert.rejects(run("replay"), /No recorded/);
	assert.equal((await run("record", "start")).active, true);
	await assert.rejects(run("record", "start"), /Already/);
	await run("text", "sample input");
	await run("inspect");
	await run("device", "mobile");
	await assert.rejects(runAgent(dir, ["key", "A"], async () => ({ error: "ERR_INPUT" })), /test input/);
	const steps = [["hover", "1", "0"], ["click", "1", "0"], ["scroll", "0", "0", "-1"],
		["drag", "0", "0", "1", "0"], ["key", "Tab"]];
	for (const step of steps) await run(...step);
	await assert.rejects(run("replay"), /Stop recording/);
	assert.equal((await run("record", "stop")).count, steps.length);
	await run("key", "Return");
	const saved = readFileSync(file, "utf8");
	assert.deepEqual(JSON.parse(saved).steps, steps);
	assert.doesNotMatch(saved, /sample input|Play|text/);
	calls.length = 0;
	const result = await run("replay");
	assert.equal(result.replayed, steps.length);
	assert.deepEqual(result.nodes, layout.nodes);
	assert.deepEqual(calls, steps.map(parseAction));
	assert.equal(readFileSync(file, "utf8"), saved);
	let count = 0;
	await assert.rejects(runAgent(dir, ["replay"], async () => ++count === 2 ? { error: "ERR_BOUNDS" } : layout), /step 2 of 5/);
	assert.equal(count, 2);
	await run("record", "clear");
	assert.equal(existsSync(file), false);
});

test("Recordings expire, stop at capacity and cannot be revived by an in-flight action", async (t) => {
	const dir = project(t);
	const control = (mode) => runAgent(dir, ["record", mode]);
	const click = () => runAgent(dir, ["click", "0", "0"], async () => layout);
	const { limit, expires } = await control("start");
	assert.equal(limit, 32);
	for (let i = 0; i <= limit; i++) await click();
	const full = await control("status");
	assert.equal(full.count, limit);
	assert.equal(full.active, false);
	await control("start");
	await runAgent(dir, ["key", "Tab"], async () => {
		await control("clear");
		await control("start");
		return layout;
	});
	assert.equal((await control("status")).count, 0);
	t.mock.method(Date, "now", () => expires + 600000);
	await click();
	const expired = await control("status");
	assert.equal(expired.active, false);
	assert.equal(expired.count, 0);
});

test("Replay rejects malformed or oversized local recordings before sending any action", async (t) => {
	const dir = project(t);
	await runAgent(dir, ["record", "start"]);
	await runAgent(dir, ["record", "stop"]);
	const file = join(dir, "node_modules/.cache/hula/evidence/recording.json");
	const data = JSON.parse(readFileSync(file, "utf8"));
	const step = ["key", "Tab"];
	let calls = 0;
	const replay = () => runAgent(dir, ["replay"], async () => { calls++; return layout; });
	for (const bad of [["text", "private"], ["click", "16384", "0"], ["key", "F1"], ["replay"], ["inspect"],
		["scroll", "0", "0", "0"], ["device", "mobile"], ["click", "1", "2", "3"], null, {}]) {
		writeFileSync(file, JSON.stringify({ ...data, steps: [step, bad] }));
		await assert.rejects(replay(), /Invalid agent recording/);
	}
	for (const invalid of ["{", " ".repeat(4097), JSON.stringify({ ...data, steps: Array(33).fill(step) }),
		JSON.stringify({ ...data, steps: [step], other: true })]) {
		writeFileSync(file, invalid);
		await assert.rejects(replay(), /Invalid agent recording/);
	}
	rmSync(file);
	const other = join(dir, "other.json");
	writeFileSync(other, JSON.stringify({ ...data, steps: [step] }));
	symlinkSync(other, file);
	await assert.rejects(replay(), /Invalid agent recording/);
	assert.equal(calls, 0);
});

test("Recording respects the local writer lock and refuses redirected cache directories", async (t) => {
	const dir = project(t);
	const control = (mode) => runAgent(dir, ["record", mode]);
	const lock = join(dir, "node_modules/.cache/hula/evidence/recording.json.lock");
	await control("start");
	assert.equal(existsSync(lock), false);
	mkdirSync(lock);
	await assert.rejects(control("stop"), /recording busy/);
	assert.equal((await control("status")).active, true);
	rmSync(lock, { recursive: true });
	await control("stop");
	assert.equal(existsSync(lock), false);
	const redirected = project(t);
	symlinkSync(join(dir, "node_modules"), join(redirected, "node_modules"), "junction");
	await assert.rejects(runAgent(redirected, ["record", "start"]), /local directory for the Hula cache/);
	assert.equal((await control("status")).active, false);
});

test("Verify saves a fresh snapshot and compares bounded style details by value", async (t) => {
	const dir = project(t);
	const details = { source: "src/client/App.tsx:9", color: "red" };
	const tree = (details) => ({ ...layout, nodes: [{ ...button, details }] });
	const verify = (fields) => runAgent(dir, ["verify"], async (_, cmd) => {
		assert.deepEqual(cmd, { action: "inspect" });
		return tree(fields);
	});
	await assert.rejects(verify(details), /snapshot/);
	const baseline = await runAgent(dir, ["snapshot"], async () => tree(details));
	assert.deepEqual(JSON.parse(readFileSync(baseline.snapshot, "utf8")).layout.nodes[0].details, details);
	assert.deepEqual((await verify({ color: "red", source: details.source })).comparison.changed, []);
	const result = await verify({ ...details, color: "green" });
	assert.deepEqual(result.comparison.changed, [{ key: "#play", fields: ["details"] }]);
	assert.deepEqual((await runAgent(dir, ["compare"])).changed, result.comparison.changed);
	const fields = Object.fromEntries(Array.from({ length: 32 }, (_, i) => ["field" + i, "é".repeat(90)]));
	assert.deepEqual(validateLayout(tree(fields)).nodes[0].details, fields);
	for (const bad of [null, [], 1, { color: {} }, { nested: [] }, { n: 1 }, { x: "é".repeat(91) },
		{ ["a".repeat(181)]: "x" }, { ...fields, extra: "x" }]) {
		await assert.rejects(verify(bad), /Invalid Studio node/);
	}
	assert.deepEqual((await runAgent(dir, ["compare"])).changed, result.comparison.changed);
});

test("Audit all device presets with complete, validated responses only", async (t) => {
	const dir = project(t);
	const presets = ["fit", "mobile", "tablet", "desktop"];
	const layouts = Object.fromEntries(presets.map((name, i) => [name, { ...layout, width: 100 + i }]));
	for (const name of presets) {
		const result = await runAgent(dir, ["device", name], async (_, cmd) => {
			assert.deepEqual(cmd, { action: "device", name });
			return layouts[name];
		});
		assert.equal(result.device, name);
		assert.equal(result.width, layouts[name].width);
	}
	const run = (reply) => runAgent(dir, ["audit-devices"], async (_, cmd) => {
		assert.deepEqual(cmd, { action: "audit-devices" });
		return reply;
	});
	const { devices } = await run({ ...layouts, mobile: { ...layout, truncated: true } });
	assert.deepEqual(devices.map((row) => row.name), presets);
	assert.equal(devices[1].issues[0].issue, "incomplete-tree");
	assert.equal(devices[2].issueCount, 0);
	await assert.rejects(run({ fit: layout }), /Incomplete/);
	await assert.rejects(run({ ...layouts, other: layout }), /Incomplete/);
	await assert.rejects(run({ ...layouts, tablet: {} }), /Invalid Studio layout/);
	await assert.rejects(run({ error: "ERR_DEVICE" }), /device unavailable/);
});

test("CLI and MCP enforce exact recording, verification and device arguments", async () => {
	for (const [action, args, expected] of [
		["record", { mode: "start" }, ["record", "start"]], ["device", { name: "tablet" }, ["device", "tablet"]],
		["audit_devices", {}, ["audit-devices"]], ["verify", {}, ["verify"]], ["replay", {}, ["replay"]],
	]) {
		const call = (values) => callTool(action, values, async (_, command) => command);
		assert.deepEqual(JSON.parse((await call(args)).result.content[0].text), parseAction(expected));
		assert.equal((await call({ ...args, path: "other.json" })).error.code, -32602);
		if (Object.keys(args).length) assert.equal((await call({ [Object.keys(args)[0]]: "other" })).error.code, -32602);
	}
	for (const argv of [["device", "tv"], ["audit-devices", "fit"], ["record"], ["record", "resume"],
		["verify", "other.json"], ["replay", "other.json"]]) assert.throws(() => parseAction(argv), /Usage/);
});
