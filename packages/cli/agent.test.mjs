import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { exchange, openAgent } from "./studio/agent-bridge.mjs";
import { parseAction, runAgent } from "./studio/agent.mjs";
import { respond } from "./studio/agent-mcp.mjs";
import { validateLayout, audit } from "./studio/agent-report.mjs";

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

test("Agent Update rejects malformed commands and absent preview sessions", async (t) => {
	for (const args of [["click", "-1", "3"], ["scroll", "0", "0", "0"], ["run"], ["inspect", "extra"]]) {
		assert.throws(() => parseAction(args), /Usage/);
	}
	assert.deepEqual(parseAction(["scroll", "10", "20", "-2"]), { action: "scroll", x: 10, y: 20, wheel: -2 });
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

test("MCP advertises and enforces exact input arguments before dispatch", async () => {
	const { tools } = (await respond({ id: 1, method: "tools/list" })).result;
	const call = (action, args, run) => respond({
		id: 2, method: "tools/call", params: { name: "studio_" + action, arguments: args },
	}, "unused", "test", run);
	for (const [action, args, expected] of [
		["drag", { toY: 0, toX: 42, y: 2, x: 1 }, ["drag", "1", "2", "42", "0"]],
		["key", { key: "Down" }, ["key", "Down"]],
		["text", { text: "two words" }, ["text", "two words"]],
	]) {
		const schema = tools.find((tool) => tool.name === "studio_" + action).inputSchema;
		assert.equal(schema.additionalProperties, false);
		assert.deepEqual(schema.required.toSorted(), Object.keys(args).sort());
		const reply = await call(action, args, async (_, argv) => ({ argv }));
		assert.deepEqual(JSON.parse(reply.result.content[0].text).argv, expected);
	}
	for (const [action, args] of [
		["drag", { x: 0, y: 1, toX: 2 }], ["drag", { x: 0, y: 1, toX: "2", toY: 3 }],
		["drag", { x: 0, y: 1, toX: 2, toY: 16384 }], ["drag", { x: -1, y: 1, toX: 2, toY: 3 }],
		["key", { key: "LeftAlt" }], ["key", { key: "Tab", repeat: 2 }], ["key", { key: ["Tab"] }],
		["text", { text: 1 }], ["text", { text: "" }], ["text", { text: "\0" }], ["text", { text: "🌿".repeat(21) }],
		["scroll", { x: 1, y: 2, wheel: 0 }], ["inspect", null],
	]) assert.equal((await call(action, args, assert.fail)).error.code, -32602);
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

test("Agent Update MCP exposes PNG and structured metadata with strict parameters", async () => {
	const req = { id: 1, method: "tools/call", params: { name: "studio_screenshot" } };
	const response = await respond(req, "unused", "test", async (_, args, request, inline) => {
		assert.deepEqual(args, ["screenshot"]);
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
