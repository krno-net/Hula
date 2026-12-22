// DevTools only consumes development metadata. The shipping Rojo tree stays unchanged.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openDiagnostics } from "./dev/diagnostics.mjs";
import { createProject } from "./scaffold/project.mjs";
import { openPreview, previewOptions } from "./studio/bridge/preview.mjs";
import { sourceIndex } from "./studio/bridge/source-index.mjs";

function project(t) {
	const cwd = mkdtempSync(join(tmpdir(), "hula-tools-"));
	t.after(() => rmSync(cwd, { force: true, recursive: true }));
	createProject(cwd, { registryDir: fileURLToPath(new URL("./registry", import.meta.url)) });
	mkdirSync(join(cwd, "node_modules"));
	symlinkSync(fileURLToPath(new URL("../../examples/starter/node_modules/typescript", import.meta.url)), join(cwd, "node_modules/typescript"), "junction");
	mkdirSync(join(cwd, "out/client"), { recursive: true });
	writeFileSync(join(cwd, "out/client/App.luau"), "return {}");
	return cwd;
}

test("source index keeps literal unique JSX anchors and omits ambiguous and dynamic keys", t => {
	const cwd = project(t);
	writeFileSync(join(cwd, "src/client/App.tsx"), [
		'const a = <div id="panel" className="card" />;',
		'const b = <div class="card"><button id={dynamic} /></div>;',
		'const c = <span className="strong text" />;',
	].join("\n"));
	assert.deepEqual(sourceIndex(cwd), { "div#panel": "src/client/App.tsx:1", "span.strong text": "src/client/App.tsx:3" });
	writeFileSync(join(cwd, "src/client/Other.tsx"), 'const b = <div id="panel" />;');
	assert.equal(sourceIndex(cwd)["div#panel"], undefined);
	writeFileSync(join(cwd, "src/client/Other.tsx"), 'const b = <div');
	assert.deepEqual(sourceIndex(cwd), {});
});

test("DevTools settings, source index and compiler errors stay in the disposable preview", t => {
	const cwd = project(t);
	assert.equal(previewOptions({ studioPreview: { enabled: false } }), undefined);
	for (const bad of [{ device: "tv" }, { inspector: 1 }, { profile: "yes" }, { preserveState: [] }]) {
		assert.throws(() => previewOptions({ studioPreview: bad }));
	}
	const options = previewOptions({ studioPreview: { device: "mobile", profile: true, preserveState: true } });
	const original = readFileSync(join(cwd, "default.project.json"), "utf8");
	const diagnostics = openDiagnostics(cwd);
	const preview = openPreview(cwd, options);
	const marker = JSON.parse(readFileSync(preview.path, "utf8")).tree.ServerStorage.HulaPreview;
	try {
		assert.equal(marker.$attributes.Device, "mobile");
		assert.equal(marker.$attributes.Profile, true);
		assert.equal(marker.Live.$attributes.PreserveState, true);
		assert.match(JSON.parse(readFileSync(marker.Sources.$path, "utf8"))["button#action"], /^src\/client\/App.tsx:\d+$/);
		const stream = new PassThrough();
		diagnostics.attach(stream, new PassThrough());
		const read = () => readFileSync(marker.Diagnostics.$path, "utf8");
		stream.write("src/client/App.tsx:1:3 - error TS");
		stream.write("2339: Missing field\ncode frame omitted\nFound 1 error. Watching for file changes.\n");
		assert.equal(read(), "src/client/App.tsx:1:3 - error TS2339: Missing field");
		stream.end("Found 0 errors. Watching for file changes.\n");
		assert.equal(read(), "");
	} finally {
		preview.close();
		diagnostics.close();
	}
	assert.equal(existsSync(marker.Diagnostics.$path), false);
	assert.equal(existsSync(marker.Sources.$path), false);
	assert.equal(readFileSync(join(cwd, "default.project.json"), "utf8"), original);
});

test("diagnostics cleans up a failed publish and retries the same compiler error", t => {
	const cwd = project(t);
	const cache = join(cwd, "node_modules/.cache/hula");
	const file = join(cache, "diagnostics.txt");
	const stream = new PassThrough();
	const warning = t.mock.method(console, "warn", () => {});
	const diagnostics = openDiagnostics(cwd);
	diagnostics.attach(stream, new PassThrough());
	const message = "src/client/App.tsx:2 - error TS2304: Cannot find name 'App'.";
	try {
		// A directory at the destination prevents replacement even under elevated permissions.
		rmSync(file);
		mkdirSync(file);
		stream.write(message + "\n");
		assert.equal(warning.mock.callCount(), 1);
		assert.deepEqual(readdirSync(cache), ["diagnostics.txt"]);
		assert.deepEqual(readdirSync(file), []);
		rmSync(file, { recursive: true });
		writeFileSync(file, "");
		stream.write("Found 1 error. Watching for file changes.\n");
		assert.equal(readFileSync(file, "utf8"), message);
		assert.throws(() => openDiagnostics(cwd), /already active/);
		assert.equal(readFileSync(file, "utf8"), message);
	} finally {
		stream.end();
		diagnostics.close();
	}
	assert.deepEqual(readdirSync(cache), []);
});

test("closing old diagnostics twice cannot remove a replacement session", t => {
	const cwd = project(t);
	const file = join(cwd, "node_modules/.cache/hula/diagnostics.txt");
	const first = openDiagnostics(cwd);
	const stream = new PassThrough();
	first.attach(stream, new PassThrough());
	first.close();
	const replacement = openDiagnostics(cwd);
	try {
		stream.end("error TS2304: Late error\n");
		first.close();
		assert.equal(readFileSync(file, "utf8"), "");
	} finally {
		replacement.close();
	}
	assert.ok(!existsSync(file));
});

test("the Studio plugin check compares local builds and preserves the previous file on update", async t => {
	const { checkPlugin: comparePlugin } = await import("./studio/bridge/plugin-file.mjs");
	const checkPlugin = (file, update) => comparePlugin(file, update, async (command, args) => {
		assert.equal(command, "rojo");
		assert.equal(args[0], "build");
		assert.equal(args[2], "-o");
		writeFileSync(args[3], "<roblox!current test build");
	});
	const cwd = project(t);
	const file = join(cwd, "HulaPreview.rbxm");
	await assert.rejects(checkPlugin(join(cwd, "Other.rbxm"), true), /Specify/);
	writeFileSync(file, "unrelated");
	await assert.rejects(checkPlugin(file, true), /plugin/);
	const old = "<roblox!previous test build";
	writeFileSync(file, old);
	await assert.rejects(checkPlugin(file), /differs/);
	assert.equal(readFileSync(file, "utf8"), old);
	await checkPlugin(file, true);
	assert.equal(readFileSync(file + ".bak", "utf8"), old);
	assert.match(await checkPlugin(file), /matches/);
	writeFileSync(file, old + "changed");
	await assert.rejects(checkPlugin(file, true), /EEXIST/);
	assert.equal(readFileSync(file, "utf8"), old + "changed");
	assert.equal(readFileSync(file + ".bak", "utf8"), old);
	assert.ok(!existsSync(file + ".next"));
});

test("watch takes one baseline, coalesces CSS and revision bursts and never replays input", {timeout: 6500}, async t => {
	const { watchLayouts } = await import("./studio/agent/watch.mjs");
	const cwd = project(t);
	const cache = join(cwd, "node_modules/.cache/hula");
	const controls = new AbortController();
	const timeout = setTimeout(() => controls.abort(), 5000);
	t.after(() => clearTimeout(timeout));
	await assert.rejects(watchLayouts(cwd), /agent enabled/);
	mkdirSync(join(cache, "dev.lock"), { recursive: true });
	for (const file of ["reload.txt", "agent-request.txt"]) writeFileSync(join(cache, file), "");
	const calls = [];
	await watchLayouts(cwd, async (_, [action]) => {
		calls.push(action);
		if (action === "snapshot") {
			writeFileSync(join(cwd, "src/demo.css"), "p { color: red }");
			writeFileSync(join(cache, "reload.txt"), "client");
		} else controls.abort();
		return {};
	}, () => {}, controls.signal);
	assert.deepEqual(calls, ["snapshot", "verify"]);
});
