import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { add as addItems } from "./commands/add.mjs";
import { createProject } from "./scaffold/project.mjs";
import { startDev } from "./dev/server.mjs";
import { devStatus, ownDev, stopDev } from "./dev/session.mjs";
import { openPreview, previewOptions } from "./studio/bridge/preview.mjs";
import { liveSource } from "./studio/bridge/live-source.mjs";
import { liveTree } from "./studio/bridge/live.mjs";
import { isolatedModule, requestReload } from "./studio/bridge/reload.mjs";
import { openPresence, updateCursor } from "./studio/bridge/presence.mjs";
import {
	applyReleaseToPackageJson,
	checkForUpdateNotice,
	CLI_TARBALL,
	compareSemver,
	CORE_TARBALL,
	detectPackageManager,
	extractPinnedVersion,
	parseSemver,
	RELEASE_DOWNLOAD_BASE,
	releaseTarballUrl,
	updateProject,
} from "./distribution/updater.mjs";

const cliDir = dirname(fileURLToPath(import.meta.url));
const hulaBin = join(cliDir, "hula.mjs");
const registryDir = join(cliDir, "registry");
const initializer = join(cliDir, "create-hula.mjs");

test("Studio preview is opt-in and only accepts app modules and local presence sources", () => {
	assert.equal(previewOptions({}), undefined);
	assert.equal(previewOptions({ studioPreview: false }), undefined);
	assert.deepEqual(previewOptions({ studioPreview: true }), { entry: "App", styles: "styles", presence: true, agent: false, play: false });
	assert.throws(() => previewOptions({ studioPreview: { play: "yes" } }), /boolean/);
	assert.throws(() => previewOptions({ studioPreview: { agent: "yes" } }), /boolean/);
	assert.throws(() => previewOptions({ mode: "module", studioPreview: true }), /needs an app/);
	for (const studioPreview of [null, [], "yes", { typo: true }, { entry: "../server" }, { presence: "https://example.org" }]) {
		assert.throws(() => previewOptions({ studioPreview }));
	}
	assert.throws(() => previewOptions({ studioPreview: true, styles: "shared/../assets" }));
});

test("Studio preview serves the app through a disposable project and cleans up on failure", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-preview-app-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	createProject(dir, { registryDir });
	const read = (file) => JSON.parse(readFileSync(file, "utf8"));
	const project = join(dir, "default.project.json");
	const original = read(project);
	assert.equal(read(join(dir, "hula.json")).studioPreview, false);
	const config = { studioPreview: { entry: "screens/Home" } };
	const options = previewOptions(config);
	assert.throws(() => openPreview(dir, options), /screens\/Home.tsx/);
	mkdirSync(join(dir, "out/client/screens"), { recursive: true });
	writeFileSync(join(dir, "out/client/screens/Home.luau"), "return {}");
	let generated, feed;
	await assert.rejects(startDev(async (command, args) => {
		if (command !== "rojo" || args[0] !== "serve") return;
		generated = args[1];
		const { tree } = read(generated);
		assert.equal(tree.$path, project);
		assert.deepEqual(read(tree.$path).syncRules, [{ pattern: "*.css", use: "text" }]);
		const marker = tree.ServerStorage.HulaPreview;
		assert.ok(existsSync(join(marker.Live.Client.$path, "screens/Home.luau")));
		assert.ok(marker.Live.Revision.$path.endsWith("reload.txt"));
		assert.equal(marker.AgentRequest, undefined);
		assert.deepEqual(marker.$attributes, { Entry: "screens/Home", Styles: "styles" });
		assert.equal(marker.$properties.Archivable, false);
		feed = marker.Agents.$path;
		assert.deepEqual(read(feed), []);
		assert.throws(() => openPreview(dir, options), /already active/);
		updateCursor(dir, ["Lead", "welcome", "editing"], 1000);
		updateCursor(dir, ["Review", "action"], 1100);
		assert.deepEqual(read(feed).map((a) => a.target), ["welcome", "action"]);
		updateCursor(dir, ["Lead", "--clear"], 1200);
		assert.equal(read(feed)[0].agentId, "Review");
		updateCursor(dir, ["Lead", "card"], 22000);
		assert.deepEqual(read(feed).map((a) => a.agentId), ["Lead"]);
		assert.throws(() => updateCursor(dir, ["Lead", "card", "invalid"]), /Usage/);
		throw new Error("serve failed");
	}, dir, config), /serve failed/);
	assert.equal(existsSync(generated), false);
	assert.equal(existsSync(feed), false);
	assert.deepEqual(read(project), original);
	assert.throws(() => updateCursor(dir, ["Lead", "welcome"]), /Start hula dev/);
	original.tree.ServerStorage = { $className: "ServerStorage" };
	writeFileSync(project, JSON.stringify(original));
	const preview = openPreview(dir, { ...options, presence: false });
	t.after(preview.close);
	const overlay = read(preview.path).tree;
	assert.equal(overlay.ServerStorage, undefined);
	assert.equal(overlay.ServerScriptService.HulaPreview.Agents, undefined);
	original.tree.ServerStorage.HulaPreview = { $className: "Folder" };
	writeFileSync(project, JSON.stringify(original));
	assert.throws(() => openPreview(dir, options), /already in use/);
});

test("Reload isolates compiler imports, changes scope and keeps Play out of normal projects", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-reload-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	createProject(dir, { registryDir });
	const read = (file) => readFileSync(file, "utf8");
	const original = read(join(dir, "default.project.json"));
	const header = 'local TS = require(game:GetService("ReplicatedStorage"):WaitForChild("rbxts_include"):WaitForChild("RuntimeLib"))';
	const body = '-- Compiled with roblox-ts v3.0.0\n' + header + '\nreturn {App = function() end}';
	assert.equal(isolatedModule(body), body.replace(header, "local TS = _G[script]"));
	assert.equal(isolatedModule("return [["+header+"]]"), "return [["+header+"]]");
	assert.throws(() => isolatedModule("local TS = require(other)"), /Unsupported/);
	mkdirSync(join(dir, "out/client"), { recursive: true });
	mkdirSync(join(dir, "out/shared"), { recursive: true });
	const app = join(dir, "out/client/App.luau");
	const main = join(dir, "out/client/main.client.luau");
	writeFileSync(app, body);
	writeFileSync(join(dir, "out/client/Labels.json"), '{"title":"Menu"}');
	writeFileSync(join(dir, "out/shared/Colors.json"), '{"accent":"blue"}');
	writeFileSync(join(dir, "out/shared/Colors.meta.json"), '{}');
	const options = previewOptions({studioPreview:{play:true, agent:true}});
	assert.throws(() => previewOptions({studioPreview:{play:"client"}}), /"server"/);
	writeFileSync(main, "print('normal startup')");
	const preview = openPreview(dir, options);
	try {
		const { tree, syncRules, globIgnorePaths } = JSON.parse(read(preview.path));
		const until = async (check) => {
			for (let i = 0; i < 50 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 50));
			assert.ok(check());
		};
		// Rojo only applies custom text rules to files inside the serving project's directory.
		const shared = tree.ReplicatedStorage.TS.$path;
		assert.ok(shared.startsWith(dirname(preview.path)));
		assert.notEqual(dirname(preview.path), join(dir, "out"));
		const css = join(dir, "out/shared/app.css"), servedCss = join(shared, "app.css");
		for (const color of ["red", "blue"]) {
			writeFileSync(css, `.app { color: ${color}; }`);
			await until(() => existsSync(servedCss) && read(servedCss) === read(css));
		}
		// The rules also cover files Rojo reaches through the link to the real project.
		assert.deepEqual(syncRules, [{ pattern: "*.css", use: "text" }, { pattern: "project/*.css", use: "text" }]);
		assert.ok(globIgnorePaths.includes("**/package.json") && globIgnorePaths.includes("project/**/package.json"));
		assert.equal(tree.ReplicatedStorage.rbxts_include.$path, join(dirname(preview.path), "project/include"));
		// A folder that becomes a module of the same name leaves nothing behind.
		const menu = join(dir, "out/shared/menu"), served = join(shared, "menu");
		mkdirSync(menu);
		writeFileSync(join(menu, "init.luau"), "return 1");
		await until(() => existsSync(join(served, "init.luau")));
		rmSync(menu, { recursive: true });
		writeFileSync(menu + ".luau", "return 2");
		await until(() => existsSync(served + ".luau") && !existsSync(served));
		const live = tree.ServerStorage.HulaPreview.Live;
		const hot = tree.ReplicatedStorage.HulaHot;
		assert.deepEqual(JSON.parse(hot.$attributes.Roots), [
			{ path: ["ReplicatedStorage", "TS"], name: "shared" },
			{ path: ["StarterPlayer", "StarterPlayerScripts", "TS"], name: "client" },
		]);
		assert.ok(existsSync(join(hot.$path, "init.luau")) && existsSync(hot.Sources.$path));
		assert.ok(tree.ServerStorage.HulaPreview.AgentRequest);
		assert.equal(live.AgentRequest, undefined);
		assert.equal(live.Agents, undefined);
		assert.match(read(join(tree.StarterPlayer.StarterPlayerScripts.TS.$path, "main.client.luau")), /HulaHot.*\.entry\(script/);
		assert.equal(read(main), "print('normal startup')");
		assert.equal(existsSync(join(live.Client.$path, "main.client.luau")), false);
		assert.equal(read(join(live.Client.$path, "App.luau")), isolatedModule(body));
		assert.equal(read(join(live.Client.$path, "Labels.json")), '{"title":"Menu"}');
		assert.equal(read(join(live.Shared.$path, "Colors.json")), '{"accent":"blue"}');
		assert.equal(existsSync(join(live.Shared.$path, "Colors.meta.json")), false);
		assert.equal(read(app), body);
		assert.equal(read(join(dir, "default.project.json")), original);
		assert.throws(() => requestReload(dir, ["unknown"]), /Usage/);
		const revision = () => read(live.Revision.$path);
		assert.throws(() => requestReload(dir, ["part", "../unknown"]), /Usage/);
		requestReload(dir, ["part", "hud"]);
		assert.match(revision(), /^part:hud:/);
		requestReload(dir, ["client"]);
		assert.match(revision(), /^client:/);
		requestReload(dir, []);
		assert.match(revision(), /^full:/);
		const next = async (change) => {
			const before = revision();
			change();
			for (let i = 0; i < 50 && revision() === before; i++) await new Promise(resolve => setTimeout(resolve, 50));
			assert.notEqual(revision(), before);
			return revision();
		};
		assert.match(await next(() => writeFileSync(app, body + "\n-- new")), /^client:/);
		const errors = t.mock.method(console, "error", () => {});
		writeFileSync(app, "local TS = require(other)");
		writeFileSync(join(dir, "out/shared/Colors.json"), '{"accent":"green"}');
		for (let i = 0; i < 50 && !errors.mock.callCount(); i++) await new Promise(resolve => setTimeout(resolve, 50));
		assert.match(errors.mock.calls[0].arguments.join(" "), /Unsupported roblox-ts/);
		assert.equal(read(join(live.Shared.$path, "Colors.json")), '{"accent":"green"}');
		assert.match(await next(() => writeFileSync(app, body)), /^full:/);
		assert.match(await next(() => writeFileSync(join(dir, "out/shared/Data.luau"), "return {}")), /^full:/);
		assert.match(await next(() => rmSync(app)), /^client:/);
		assert.equal(existsSync(join(live.Client.$path, "App.luau")), false);
	} finally {
		preview.close();
	}
	assert.equal(existsSync(preview.path), false);
	assert.equal(read(join(dir, "default.project.json")), original);
	assert.equal(read(join(dir, "out/shared/app.css")), ".app { color: blue; }");
	assert.throws(() => requestReload(dir, []), /Start hula dev/);
});

test("Live source changes only real type exports, and optional Rojo paths stay optional", () => {
	const live = liveSource("Props.luau", 'export type Props = { a: number }\nlocal sample = [[\nexport type Fake = {}\n]]\nreturn sample\n');
	assert.match(live, /\) type Props = /);
	assert.match(live, /\nexport type Fake = /);
	const tree = liveTree({ ReplicatedStorage: { Extra: { $path: { optional: "extra" } }, Core: { $path: "../core" } } }, "/work/app", "/tmp/x/project", []);
	assert.deepEqual(tree.ReplicatedStorage.Extra.$path, { optional: join("/tmp/x/project", "extra") });
	assert.equal(tree.ReplicatedStorage.Core.$path, resolve("/work/core"));
});

test("Live source wraps modules, names components and keeps line numbers", () => {
	const lines = [
		"--!strict", "-- Compiled with roblox-ts v3.0.0",
		'local TS = require(game:GetService("ReplicatedStorage"):WaitForChild("rbxts_include"):WaitForChild("RuntimeLib"))',
		'local Hula = TS.import(script, "core").Hula', "local Button = _ui.Button",
		"local function useCount()", "\treturn useState(0)", "end",
		"local function Card(props)", '\tlocal text = `end {if props.a then "}" else "`"}`', "\tlocal open = useState(false)", "\tuseCount()",
		"\treturn Hula.createElement(\"div\", nil, [[", "local function Fake()", "]])", "end",
		"local function Clamp(n)", "\treturn n", "end",
		"local Row = memo(function()", "\treturn nil", "end)",
		"return {", "\tCard = Card,", "}", "",
	];
	const source = lines.join("\n");
	const live = liveSource("ui/Card.luau", source);
	const out = live.split("\n");
	assert.equal(out[0], "--!strict");
	assert.match(out[2], /^return require\(.*HulaHot.*\.module\(script, function\(script, TS, require, Instance, \.\.\.\) $/);
	assert.doesNotMatch(live, /RuntimeLib/);
	assert.match(out[16], /^Card = TS\.hot\("Card", Card, "[0-9a-f]{10}\+"\) local function Clamp/);
	assert.match(out[22], /^Row = TS\.hot\("Row", Row, ""\) return \{$/);
	assert.equal(live.match(/TS\.hot\(/g).length, 2, "helpers, imports and text are left alone");
	lines.forEach((line, i) => i !== 2 && line && assert.ok(out[i].endsWith(line), `line ${i + 1}`));
	const signature = (text) => liveSource("Card.luau", text).match(/"Card", Card, "([^"]*)"/)[1];
	assert.equal(signature(source), signature(source.replace("return n", "return n + 1")));
	assert.notEqual(signature(source), signature(source.replace("useState(false)", "useState(true)")));
	assert.notEqual(signature(source), signature(source.replace("return useState(0)", "return useRef(0)")));
	assert.match(liveSource("main.client.luau", "print(1)"), /^require\(.*\.entry\(script, .* print\(1\)\nend\)\n$/);
	assert.match(liveSource("Types.luau", "export type A = number\nreturn {}"), /\) type A = number\nreturn \{\}\nend\)/);
});

test("Studio preview relays only presence fields, expires the snapshot and cancels polling", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-preview-feed-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	let request;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		request = { url, options };
		return Response.json({ agents: [{ agentId: "Lead", target: "card", extra: "omit" }] });
	});
	const feed = openPresence(dir, dir, "project-1");
	try {
		await new Promise((resolve) => setImmediate(resolve));
		assert.equal(request.url, "http://127.0.0.1:4180/p/project-1/presence");
		assert.equal(request.options.redirect, "error");
		const [agent] = JSON.parse(readFileSync(feed.path, "utf8"));
		assert.equal(agent.target, "card");
		assert.equal(agent.extra, undefined);
		assert.ok(agent.expiresAt > Date.now());
	} finally {
		feed.stop();
	}
	assert.ok(request.options.signal.aborted);
});

test("dev waits for the first build, skips it on restart and stops on a compiler failure", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-dev-"));
	const calls = [];
	const record = async (command, args) => {
		calls.push([command, ...args].join(" "));
	};
	try {
		await assert.rejects(startDev(async (command, args) => {
			await record(command, args);
			if (command === "rbxtsc") throw new Error("compile failed");
		}, dir), /compile failed/);
		assert.deepEqual(calls.splice(0), ["rojo --version", "rbxtsc"]);
		await startDev(record, dir);
		assert.deepEqual(calls.splice(0), ["rojo --version", "rbxtsc", "rbxtsc -w", "rojo serve"]);
		for (const path of ["include", "out/shared", "out/client"]) mkdirSync(join(dir, path), { recursive: true });
		await startDev(record, dir);
		assert.deepEqual(calls, ["rojo --version", "rbxtsc -w", "rojo serve"]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function devApp(t) {
	const dir = mkdtempSync(join(tmpdir(), "hula-stop-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	createProject(dir, { registryDir });
	const cache = join(dir, "node_modules/.cache/hula");
	const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
	assert.equal(pkg.scripts.stop, "hula stop");
	const bin = join(dir, "node_modules/.bin");
	mkdirSync(bin, { recursive: true });
	symlinkSync(hulaBin, join(bin, "hula"));
	const opts = { cwd: dir, env: { ...process.env, HULA_NO_UPDATE_CHECK: "1" } };
	const run = (...args) => spawnSync("bun", ["run", ...args], { ...opts, encoding: "utf8", timeout: 8000 });
	const stop = (...args) => run("stop", ...args);
	return { dir, cache, opts, stop, bin, run, scripts: pkg.scripts };
}

test("generated apps expose the dev management scripts", (t) => {
	const { scripts } = devApp(t);
	for (const command of ["restart", "status", "doctor"]) assert.equal(scripts[command], "hula " + command);
});

test("status and doctor inspect an inactive app without creating a session", (t) => {
	const { dir, cache, bin, run } = devApp(t);
	installDevTools(bin);
	writeFileSync(join(dir, "hula.json"), JSON.stringify({ dev: { autoPort: true } }));
	for (const command of ["status", "doctor"]) {
		const result = run(command);
		assert.equal(result.status, 0, result.stderr);
		assert.match(result.stdout, /\bstopped\b/i);
		if (command === "doctor") {
			for (const tool of ["rojo", "rbxtsc"]) assert.ok(result.stdout.includes(tool + "-fixture"), result.stdout);
		}
		assert.ok(!existsSync(cache));
	}
});

test("doctor rejects malformed settings while status remains available", (t) => {
	const { dir, cache, bin, run } = devApp(t);
	installDevTools(bin);
	for (const [file, contents, reason] of [
		["hula.json", '{"studioPreview":', /json/i],
		["hula.json", '{"studioPreview":{"agent":"yes"}}', /studioPreview/i],
		["hula.json", '{"dev":{"autoPort":"true"}}', /autoPort/i],
		["default.project.json", '{"servePort":65536}', /servePort/i],
	]) {
		const path = join(dir, file);
		const original = readFileSync(path, "utf8");
		writeFileSync(path, contents);
		const result = run("doctor");
		assert.equal(result.status, 1, contents);
		assert.match(result.stderr, reason);
		const status = run("status");
		assert.equal(status.status, 0, status.stderr);
		assert.match(status.stdout, /\bstopped\b/i);
		assert.equal(readFileSync(path, "utf8"), contents);
		assert.ok(!existsSync(cache));
		writeFileSync(path, original);
	}
});

for (const file of ["hula.json", "default.project.json"]) {
	test(`doctor rejects an array in place of the ${file} object`, (t) => {
		const { dir, cache, bin, run } = devApp(t);
		installDevTools(bin);
		writeFileSync(join(dir, file), "[]");
		const result = run("doctor");
		assert.equal(result.status, 1, result.stdout);
		assert.ok(result.stderr.includes(file), result.stderr);
		assert.equal(readFileSync(join(dir, file), "utf8"), "[]");
		assert.ok(!existsSync(cache));
	});
}

test("status and doctor preserve unowned preview signals until explicit cleanup", (t) => {
	const { cache, bin, run, stop } = devApp(t);
	installDevTools(bin);
	mkdirSync(cache, { recursive: true });
	const signal = join(cache, "diagnostics.txt");
	const message = "src/client/Écran.tsx:2 - error TS2304: Cannot find name 'App'.";
	writeFileSync(signal, message);
	for (const command of ["status", "doctor"]) {
		const result = run(command);
		assert.equal(result.status, command === "status" ? 0 : 1, result.stderr);
		assert.match(result.stdout, /--stale/);
		assert.equal(readFileSync(signal, "utf8"), message);
		assert.ok(!existsSync(join(cache, "dev.lock")));
	}
	assert.equal(stop("--stale").status, 0);
	assert.ok(!existsSync(signal));
});

function exitedWriter(opts) {
	const child = spawnSync(process.execPath, ["-e", ""], { ...opts, timeout: 2000, encoding: "utf8" });
	assert.equal(child.status, 0, child.stderr);
	return child.pid;
}

function writerMarker(lock, pid) {
	const marker = join(lock, pid + "." + randomUUID());
	writeFileSync(marker, "");
	return marker;
}

function interruptedWrite(path, pid) {
	const lock = path + ".lock";
	mkdirSync(lock);
	const marker = writerMarker(lock, pid);
	const partial = join(lock, "next");
	writeFileSync(partial, "partial");
	return { lock, marker, partial };
}

test("stale cleanup removes a dead writer's partial file and preserves saved evidence", async t => {
	const { dir, cache, opts } = devApp(t);
	const evidence = join(cache, "evidence");
	mkdirSync(evidence, { recursive: true });
	const saved = [
		[join(evidence, "current.png"), Buffer.from([137, 80, 78, 71])],
		[join(evidence, "previous.json"), Buffer.from('{"image":false}')],
		[join(cache, "reload.txt.backup"), Buffer.from("keep")],
		[join(cache, "notes." + randomUUID()), Buffer.from("unrelated")],
	];
	for (const [file, contents] of saved) writeFileSync(file, contents);
	assert.equal(devStatus(dir).state, "stopped");
	const { lock, partial } = interruptedWrite(join(cache, "diagnostics.txt"), exitedWriter(opts));
	assert.equal(devStatus(dir).state, "unowned preview files");
	await assert.rejects(stopDev(dir), /--stale/);
	assert.equal(readFileSync(partial, "utf8"), "partial");
	await stopDev(dir, true);
	assert.ok(!existsSync(lock));
	for (const [file, contents] of saved) assert.deepEqual(readFileSync(file), contents);
	assert.equal(devStatus(dir).state, "stopped");
});

test("stale cleanup refuses an active dev session even with an empty legacy writer lock", async t => {
	const { dir, cache } = devApp(t);
	const release = ownDev(dir, () => assert.fail("stale cleanup requested shutdown"));
	const lock = join(cache, "agent-request.txt.lock");
	const signal = join(cache, "agent-request.txt");
	try {
		release.setPort(8123);
		writeFileSync(signal, "{}");
		mkdirSync(lock);
		await assert.rejects(stopDev(dir, true), /active/);
		assert.equal(devStatus(dir).state, "running");
		assert.equal(devStatus(dir).port, 8123);
		assert.deepEqual(readdirSync(lock), []);
		assert.equal(readFileSync(signal, "utf8"), "{}");
	} finally {
		release();
	}
	await stopDev(dir, true);
	assert.deepEqual(readdirSync(cache), []);
});

test("stale cleanup protects a live writer and refuses unknown files after a crash", async t => {
	const { dir, cache, opts } = devApp(t);
	mkdirSync(cache, { recursive: true });
	const signal = join(cache, "agent-request.txt");
	writeFileSync(signal, "{}");
	const { lock, marker, partial } = interruptedWrite(signal, process.pid);
	await assert.rejects(stopDev(dir, true));
	assert.equal(readFileSync(marker, "utf8"), "");
	assert.equal(readFileSync(partial, "utf8"), "partial");
	assert.equal(readFileSync(signal, "utf8"), "{}");
	rmSync(marker);
	writerMarker(lock, exitedWriter(opts));
	const unknown = join(lock, "keep");
	writeFileSync(unknown, "keep");
	await assert.rejects(stopDev(dir, true));
	assert.equal(readFileSync(unknown, "utf8"), "keep");
	assert.equal(readFileSync(partial, "utf8"), "partial");
	assert.equal(readFileSync(signal, "utf8"), "{}");
	assert.ok(!existsSync(join(cache, "dev.lock")));
	rmSync(unknown);
	await stopDev(dir, true);
	assert.deepEqual(readdirSync(cache), []);
});

test("reload recovers a dead writer and replaces the revision", t => {
	const { dir, cache, opts } = devApp(t);
	mkdirSync(cache, { recursive: true });
	const file = join(cache, "reload.txt");
	writeFileSync(file, "full:previous");
	const { lock } = interruptedWrite(file, exitedWriter(opts));
	requestReload(dir, ["client"]);
	assert.match(readFileSync(file, "utf8"), /^client:/);
	assert.ok(!existsSync(lock));
});

test("failed signal writes leave no partial files and preserve the last published value", async t => {
	const { openSignal, signals, updateSignal } = await import("./dev/session-files.mjs");
	const { dir, cache } = devApp(t);
	// Invalid file data makes the write fail after the file has been opened.
	const invalid = { code: "ERR_INVALID_ARG_TYPE" };
	assert.throws(() => openSignal(dir, signals.reload, null), invalid);
	assert.deepEqual(readdirSync(cache), []);
	const revision = openSignal(dir, signals.reload, "full:previous");
	t.after(revision.stop);
	assert.throws(() => updateSignal(dir, signals.reload, () => null), invalid);
	assert.deepEqual(readdirSync(cache), ["reload.txt"]);
	assert.equal(readFileSync(revision.path, "utf8"), "full:previous");
	requestReload(dir, ["client"]);
	assert.match(readFileSync(revision.path, "utf8"), /^client:/);
});

test("cursor update releases its writer after invalid JSON and leaves a busy writer alone", t => {
	const { dir, cache } = devApp(t);
	const feed = openPresence(dir, dir, true);
	t.after(feed.stop);
	const update = () => updateCursor(dir, ["Lead", "card"], 1000);
	writeFileSync(feed.path, "[");
	assert.throws(update);
	assert.equal(readFileSync(feed.path, "utf8"), "[");
	assert.deepEqual(readdirSync(cache), ["agents.txt"]);
	writeFileSync(feed.path, "[]");
	const lock = feed.path + ".lock";
	mkdirSync(lock);
	assert.throws(update, /busy/);
	assert.deepEqual(readdirSync(lock), []);
	assert.equal(readFileSync(feed.path, "utf8"), "[]");
	rmSync(lock, { recursive: true });
	update();
	assert.equal(JSON.parse(readFileSync(feed.path, "utf8"))[0].target, "card");
	feed.stop();
	assert.deepEqual(readdirSync(cache), []);
});

test("bun run stop clears only confirmed legacy files, preserves evidence and refuses unsafe paths", (t) => {
	const { dir, cache, stop } = devApp(t);
	mkdirSync(join(cache, "agents.txt.lock"), { recursive: true });
	for (const file of ["agents.txt", "agent-request.txt", "reload.txt", "keep"]) writeFileSync(join(cache, file), "keep");
	assert.equal(stop("--typo").status, 1);
	assert.match(stop().stderr, /--stale/);
	assert.ok(existsSync(join(cache, "agents.txt")));
	symlinkSync(join(dir, "package.json"), join(cache, "agent-request.txt.lock"));
	assert.equal(stop("--stale").status, 1);
	assert.ok(existsSync(join(cache, "agents.txt")));
	rmSync(join(cache, "agent-request.txt.lock"));
	assert.equal(stop("--stale").status, 0);
	for (const name of ["agents.txt", "agent-request.txt", "reload.txt", "agents.txt.lock", "dev.lock"]) {
		assert.ok(!existsSync(join(cache, name)), name);
	}
	assert.equal(readFileSync(join(cache, "keep"), "utf8"), "keep");
	assert.match(stop().stdout, /already stopped/);
});

test("bun run stop recovers a dead owner and dev can restart without manual cleanup", (t) => {
	const { opts, cache, stop, run } = devApp(t);
	const source = new URL("./dev/session.mjs", import.meta.url).href;
	const launch = (release) => spawnSync(process.execPath, ["--input-type=module", "-e", `
		import { ownDev } from ${JSON.stringify(source)};
		const close = ownDev(process.cwd(), () => {});
		if (${release}) close();
	`], { ...opts, timeout: 2000, encoding: "utf8" });
	for (const automatic of [false, true]) {
		const crash = launch(false);
		assert.equal(crash.status, 0, crash.stderr);
		writeFileSync(join(cache, "agents.txt"), "[]");
		const status = run("status");
		assert.equal(status.status, 0, status.stderr);
		assert.match(status.stdout, /\bstale\b/i);
		assert.ok(existsSync(join(cache, "dev.lock")));
		assert.ok(existsSync(join(cache, "agents.txt")));
		const result = automatic ? launch(true) : stop();
		assert.equal(result.status, 0, result.stderr);
		assert.equal(existsSync(join(cache, "agents.txt")), false);
		assert.equal(existsSync(join(cache, "dev.lock")), false);
	}
});

function installDevTools(bin) {
	for (const tool of ["rbxtsc", "rojo"]) {
		writeFileSync(join(bin, tool), `#!/usr/bin/env node
const { writeFileSync } = require("node:fs");
if (process.argv[2] === "--version") console.log("${tool}-fixture");
if (["serve", "-w"].includes(process.argv[2])) {
	const name = process.env.HULA_TEST_COMMAND + ".${tool}";
	process.on("SIGTERM", () => { writeFileSync(name + ".closed", "yes"); process.exit(0); });
	setTimeout(() => process.exit(1), 20000);
	writeFileSync(name + ".ready", "yes");
}
`, { mode: 0o755 });
	}
}

function previewApp(t) {
	const app = devApp(t);
	installDevTools(app.bin);
	writeFileSync(join(app.dir, "hula.json"), JSON.stringify({ studioPreview: { agent: true } }));
	mkdirSync(join(app.dir, "out/client"), { recursive: true });
	writeFileSync(join(app.dir, "out/client/App.luau"), "return {}");
	writeFileSync(join(app.dir, "watch-ui.mjs"), "setInterval(() => {}, 1000);");
	return app;
}

async function launchPreview(t, { dir, bin, opts }, command) {
	const child = spawn(process.execPath, ["--import", "./watch-ui.mjs", hulaBin, command], {
		...opts, env: { ...opts.env, PATH: bin + ":" + opts.env.PATH, HULA_TEST_COMMAND: command }, timeout: 15000,
	});
	const exited = once(child, "exit");
	t.after(async () => {
		if (child.exitCode === null && child.signalCode === null) child.kill();
		await exited;
	});
	let errors = "";
	child.stderr.on("data", data => errors += data);
	const ready = tool => existsSync(join(dir, command + "." + tool + ".ready"));
	for (let i = 0; i < 150 && child.exitCode === null && !["rbxtsc", "rojo"].every(ready); i++) await delay(40);
	for (const tool of ["rbxtsc", "rojo"]) assert.ok(ready(tool), errors || tool);
	return { pid: child.pid, exited };
}

function assertPreviewClosed({ dir, cache }, command) {
	for (const tool of ["rbxtsc", "rojo"]) assert.ok(existsSync(join(dir, command + "." + tool + ".closed")), tool);
	for (const name of ["agents.txt", "agent-request.txt", "reload.txt", "diagnostics.txt", "dev.lock"]) {
		assert.ok(!existsSync(join(cache, name)), name);
	}
}

test("bun run stop waits for both dev children, releases preview and isolates concurrent projects", {skip: process.platform === "win32"}, async (t) => {
	const apps = [previewApp(t), previewApp(t)];
	for (const app of apps) {
		const { opts } = app;
		await launchPreview(t, app, "dev");
		const duplicate = spawnSync(process.execPath, [hulaBin, "dev"], { ...opts, timeout: 2000, encoding: "utf8" });
		assert.match(duplicate.stderr, /already active/);
		assert.equal(app.stop("--stale").status, 1);
	}
	for (const app of apps) {
		assert.ok(existsSync(join(app.cache, "agents.txt")));
		const result = app.stop();
		assert.equal(result.status, 0, result.stderr);
		assert.match(result.stdout, /Stopped Hula dev/);
		assertPreviewClosed(app, "dev");
	}
});

test("restart replaces the running preview and stop releases the replacement", { skip: process.platform === "win32" }, async (t) => {
	const app = previewApp(t);
	const sessions = [];
	for (const command of ["dev", "restart"]) {
		const child = await launchPreview(t, app, command);
		sessions.push(child);
		const status = app.run("status");
		assert.equal(status.status, 0, status.stderr);
		assert.match(status.stdout, /\brunning\b/i);
		assert.match(status.stdout, new RegExp("\\b" + child.pid + "\\b"));
		assert.ok(existsSync(join(app.cache, "reload.txt")));
		for (const tool of ["rbxtsc", "rojo"]) {
			assert.equal(existsSync(join(app.dir, "dev." + tool + ".closed")), command === "restart", tool);
		}
	}
	const result = app.stop();
	assert.equal(result.status, 0, result.stderr);
	for (const session of sessions) assert.deepEqual(await session.exited, [0, null]);
	assertPreviewClosed(app, "restart");
	assert.match(app.run("status").stdout, /\bstopped\b/i);
});

test("Bun initializer validates input and preserves existing projects", () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-bun-"));
	const invoke = (...args) => spawnSync("bun", [initializer, ...args], { cwd: dir, encoding: "utf8", timeout: 5000 });
	try {
		assert.equal(invoke("--help").status, 0);
		for (const args of [[], ["--unknown"], ["one", "two"], ["--module"]]) {
			const result = invoke(...args);
			assert.equal(result.status, 1, result.stderr);
			assert.match(result.stderr, /Usage:/);
		}
		writeFileSync(join(dir, "package.json"), "keep me");
		assert.equal(invoke(".").status, 1);
		assert.equal(readFileSync(join(dir, "package.json"), "utf8"), "keep me");
		const module = invoke("my library", "--module");
		assert.equal(module.status, 0, module.stderr);
		assert.match(module.stdout, /cd 'my library'\nbun install\nbun run export/);
		assert.ok(existsSync(join(dir, "my library/src/shared/index.tsx")));
		const guide = readFileSync(join(dir, "my library/AGENTS.md"), "utf8");
		assert.match(guide, /bun run export/);
		assert.doesNotMatch(guide, /studio-plugin|agent inspect/);
		assert.equal(invoke("my library").status, 1);
		writeFileSync(join(dir, "bun.lock"), "");
		assert.equal(detectPackageManager(dir), "bun");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function makeReleaseResponse(tag, { includeAssets = true, status = 200 } = {}) {
	if (status !== 200) {
		return new Response(JSON.stringify({ message: "error" }), { status });
	}
	const assets = includeAssets
		? [
				{ browser_download_url: `${RELEASE_DOWNLOAD_BASE}/${tag}/${CORE_TARBALL}` },
				{ browser_download_url: `${RELEASE_DOWNLOAD_BASE}/${tag}/${CLI_TARBALL}` },
			]
		: [];
	return new Response(
		JSON.stringify({
			tag_name: tag,
			html_url: `https://github.com/krno-net/Hula/releases/tag/${tag}`,
			assets,
		}),
		{ status: 200, headers: { "content-type": "application/json" } },
	);
}

test("semver parsing, comparison, and pinned release tarball URLs", () => {
	assert.deepEqual(parseSemver("v1.2.3"), { major: 1, minor: 2, patch: 3, version: "1.2.3", tag: "v1.2.3" });
	assert.equal(parseSemver("1.2"), null);
	assert.equal(parseSemver("v1.2.3-evil/../../x"), null);
	assert.equal(compareSemver("0.2.0", "0.1.9"), 1);
	assert.equal(compareSemver("0.1.0", "0.1.0"), 0);
	assert.equal(compareSemver("0.1.0", "0.2.0"), -1);

	const coreUrl = releaseTarballUrl("0.3.1", CORE_TARBALL);
	assert.equal(coreUrl, `${RELEASE_DOWNLOAD_BASE}/v0.3.1/${CORE_TARBALL}`);
	assert.equal(extractPinnedVersion(coreUrl), "0.3.1");
	assert.equal(extractPinnedVersion("link:../Hula/packages/core"), null);
	assert.throws(() => releaseTarballUrl("0.3.1", "evil.tgz"), /unexpected release asset/);
});

test("initializing an existing app never overwrites a preview entry or partially scaffolds", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-collision-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	mkdirSync(join(dir, "src/client"), { recursive: true });
	const entry = join(dir, "src/client/App.tsx");
	writeFileSync(entry, "export function App() { return undefined; }");
	assert.throws(() => createProject(dir, { registryDir }), /App\.tsx/);
	assert.equal(readFileSync(entry, "utf8"), "export function App() { return undefined; }");
	assert.equal(existsSync(join(dir, "package.json")), false);
	assert.equal(existsSync(join(dir, "hula.json")), false);
});

test("agent setup uses the scaffold guide, preserves instructions and leaves preview off", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-guide-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const guide = join(dir, "AGENTS.md");
	const config = join(dir, "hula.json");
	const setup = (...args) => spawnSync(process.execPath, [hulaBin, "agent", "setup", ...args], { cwd: dir, encoding: "utf8" });
	assert.equal(setup().status, 1);
	assert.equal(existsSync(guide), false);
	const custom = "# Our instructions\n";
	writeFileSync(guide, custom);
	createProject(dir, { registryDir });
	const original = readFileSync(config, "utf8");
	assert.match(setup().stdout, /kept.*AGENTS\.md.*--print/i);
	assert.equal(readFileSync(guide, "utf8"), custom);
	rmSync(guide);
	const preview = setup("--print");
	assert.equal(preview.status, 0, preview.stderr);
	assert.match(preview.stdout, /bun run hula studio-plugin/);
	assert.match(preview.stdout, /bun run hula agent screenshot/);
	assert.equal(setup("--force").status, 1);
	assert.equal(existsSync(guide), false);
	assert.equal(setup().status, 0);
	assert.equal(setup().status, 0);
	assert.equal(readFileSync(guide, "utf8"), preview.stdout);
	assert.equal(readFileSync(config, "utf8"), original);
	assert.equal(JSON.parse(original).studioPreview, false);
	rmSync(guide);
	writeFileSync(config, '{"styles":"shared/styles"}');
	assert.equal(setup("--print").stdout, preview.stdout);
	writeFileSync(config, '{"mode":"module"}');
	assert.match(setup("--print").stdout, /src\/shared\/index\.tsx/);
	for (const invalid of ['{"mode":"other"}', "null", "[]", "{"]) {
		writeFileSync(config, invalid);
		assert.equal(setup().status, 1);
		assert.equal(existsSync(guide), false);
	}
});

test("agent setup leaves dangling guide symlinks untouched", { skip: process.platform === "win32" }, (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-guide-link-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const target = join(dir, "missing");
	symlinkSync(target, join(dir, "AGENTS.md"));
	createProject(dir, { registryDir });
	const result = spawnSync(process.execPath, [hulaBin, "agent", "setup"], { cwd: dir, encoding: "utf8" });
	assert.match(result.stdout, /kept.*AGENTS\.md/i);
	assert.equal(existsSync(target), false);
});

test("createProject pins GitHub Release tarballs by default and supports --local links", () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-scaffold-"));
	try {
		const appDir = join(dir, "my-app");
		createProject(appDir, { isModule: false, registryDir, hulaVersion: "0.4.0" });
		const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
		assert.equal(pkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v0.4.0/${CORE_TARBALL}`);
		assert.equal(pkg.devDependencies.hula, `${RELEASE_DOWNLOAD_BASE}/v0.4.0/${CLI_TARBALL}`);
		assert.equal(pkg.scripts["update:hula"], "hula update");
		assert.equal(existsSync(join(appDir, "hula.json")), true);
		assert.equal(existsSync(join(appDir, "src/client/main.client.tsx")), true);

		const localDir = join(dir, "local-mod");
		createProject(localDir, { isModule: true, registryDir, local: true, cliDir });
		const localPkg = JSON.parse(readFileSync(join(localDir, "package.json"), "utf8"));
		assert.match(localPkg.dependencies["@hula/core"], /^link:.*\/packages\/core$/);
		assert.match(localPkg.devDependencies.hula, /^link:.*\/packages\/cli$/);
		assert.equal(existsSync(join(localDir, "src/shared/index.tsx")), true);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("hula --version and hula init work end-to-end via CLI", () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-bin-"));
	try {
		const ver = spawnSync(process.execPath, [hulaBin, "--version"], {
			env: { ...process.env, HULA_NO_UPDATE_CHECK: "1" },
			encoding: "utf8",
		});
		assert.equal(ver.status, 0, ver.stderr);
		assert.match(ver.stdout.trim(), /^hula v\d+\.\d+\.\d+$/);

		const init = spawnSync(process.execPath, [hulaBin, "init", "demo-game", "--tag", "v0.2.5"], {
			cwd: dir,
			env: { ...process.env, HULA_NO_UPDATE_CHECK: "1" },
			encoding: "utf8",
		});
		assert.equal(init.status, 0, init.stderr);
		assert.match(init.stdout, /created app project "demo-game"/);
		assert.match(init.stdout, /AGENTS\.md/);
		assert.match(readFileSync(join(dir, "demo-game/AGENTS.md"), "utf8"), /bun dev/);
		const pkg = JSON.parse(readFileSync(join(dir, "demo-game/package.json"), "utf8"));
		assert.equal(pkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v0.2.5/${CORE_TARBALL}`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function createAddProject(t) {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-add-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	createProject(dir, { registryDir });
	const add = (...names) => {
		const result = spawnSync(process.execPath, [hulaBin, "add", ...names], {
			cwd: dir,
			env: { ...process.env, HULA_NO_UPDATE_CHECK: "1" },
			encoding: "utf8",
			timeout: 5000,
		});
		assert.equal(result.status, 0, result.error?.message ?? result.stderr);
	};
	const read = (file) => readFileSync(join(dir, file), "utf8");
	return { dir, add, read };
}

test("hula add copies composable TSX and CSS pairs from the registry and matches the starter", (t) => {
	const { add, read } = createAddProject(t);
	const starter = join(cliDir, "../../examples/starter");
	const names = [
		"code-block", "command", "chart", "carousel", "bubble", "attachment",
		"context-menu", "marker", "questionnaire", "resizable", "sidebar",
	];
	add(...names);
	for (const name of names) {
		for (const [source, destination] of [
			[`ui/${name}.tsx`, `src/client/ui/${name}.tsx`],
			[`components/${name}.css`, `src/shared/styles/components/${name}.css`],
		]) {
			const expected = readFileSync(join(registryDir, source), "utf8");
			assert.ok(expected.trim(), `empty registry file ${source}`);
			assert.equal(read(destination), expected, `generated ${destination}`);
			assert.equal(readFileSync(join(starter, destination), "utf8"), expected, `starter ${destination}`);
		}
	}
});

test("hula add --all ignores registry documentation", (t) => {
	const { dir, add } = createAddProject(t);
	add("--all");
	for (const folder of ["src/client/ui", "src/shared/styles/components"]) {
		assert.ok(!readdirSync(join(dir, folder)).some(file => file.startsWith("README")));
	}
});

test("hula add copies an icon set by name and leaves icon sets out of --all", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-icons-"));
	const cwd = process.cwd();
	t.after(() => {
		process.chdir(cwd);
		rmSync(dir, { recursive: true, force: true });
	});
	const registry = join(dir, "registry");
	for (const folder of ["components", "ui", "icons/demo"]) mkdirSync(join(registry, folder), { recursive: true });
	writeFileSync(join(registry, "theme.css"), "");
	for (const file of ["index.ts", "names-1.ts"]) writeFileSync(join(registry, "icons/demo", file), file);
	process.chdir(dir);
	const config = () => ({ styles: "shared/styles" });
	addItems(registry, ["--all"], config);
	assert.ok(!existsSync("src/client/ui/icons"));
	addItems(registry, ["icons/demo"], config);
	for (const file of ["index.ts", "names-1.ts"]) assert.equal(readFileSync(join("src/client/ui/icons/demo", file), "utf8"), file);
	assert.throws(() => addItems(registry, ["icons/../ui"], config), /unknown/);
});

test("hula add preserves edited TSX and CSS by default and restores missing counterparts", (t) => {
	const { dir, add, read } = createAddProject(t);
	const code = "src/client/ui/code-block.tsx";
	const styles = "src/shared/styles/components/command.css";
	const missingCode = "src/client/ui/command.tsx";
	const missingStyles = "src/shared/styles/components/code-block.css";
	add("code-block", "command");
	const customCode = "export const language = 'Luau';\n";
	const customStyles = ".command { display: flex; }\n";
	writeFileSync(join(dir, code), customCode);
	writeFileSync(join(dir, styles), customStyles);
	rmSync(join(dir, missingCode));
	rmSync(join(dir, missingStyles));

	add("code-block", "command");
	assert.equal(read(code), customCode);
	assert.equal(read(styles), customStyles);
	assert.equal(read(missingCode), readFileSync(join(registryDir, "ui/command.tsx"), "utf8"));
	assert.equal(read(missingStyles), readFileSync(join(registryDir, "components/code-block.css"), "utf8"));
});

test("checkForUpdateNotice caches results for 24h, warns when outdated, and stays silent offline or when disabled", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-cache-"));
	const cachePath = join(dir, "update-check.json");
	try {
		let calls = 0;
		const mockFetch = async () => {
			calls += 1;
			return makeReleaseResponse("v0.2.0");
		};

		// First call fetches and caches
		const notice1 = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath,
			nowMs: 1_000_000,
			env: {},
			fetchImpl: mockFetch,
		});
		assert.match(notice1 ?? "", /0\.1\.0 -> 0\.2\.0/);
		assert.equal(calls, 1);

		// Second call within 24h hits cache without network
		const notice2 = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath,
			nowMs: 1_000_000 + 60_000,
			env: {},
			fetchImpl: mockFetch,
		});
		assert.match(notice2 ?? "", /0\.1\.0 -> 0\.2\.0/);
		assert.equal(calls, 1);

		// Up-to-date stays silent
		const none = await checkForUpdateNotice({
			currentVersion: "0.2.0",
			cachePath,
			nowMs: 1_000_000 + 60_000,
			env: {},
			fetchImpl: mockFetch,
		});
		assert.equal(none, null);

		// Disabled via env stays silent without fetching
		const disabled = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath: join(dir, "unused.json"),
			nowMs: 1_000_000,
			env: { HULA_NO_UPDATE_CHECK: "1" },
			fetchImpl: mockFetch,
		});
		assert.equal(disabled, null);
		assert.equal(calls, 1);

		// Network error fails silently
		const offline = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath: join(dir, "offline.json"),
			nowMs: 1_000_000,
			env: {},
			fetchImpl: async () => {
				throw new Error("offline");
			},
		});
		assert.equal(offline, null);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("updateProject upgrades only @hula/core and hula pins, preserves user files, and supports --check", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-update-"));
	try {
		const appDir = join(dir, "game");
		createProject(appDir, { isModule: false, registryDir, hulaVersion: "0.1.0" });
		const userFile = join(appDir, "src/client/main.client.tsx");
		writeFileSync(userFile, "// user custom code\n", "utf8");

		const checkRes = await updateProject({
			cwd: appDir,
			currentVersion: "0.1.0",
			checkOnly: true,
			fetchImpl: async () => makeReleaseResponse("v0.3.0"),
		});
		assert.equal(checkRes.mode, "project");
		assert.equal(checkRes.changed, true);
		assert.equal(checkRes.installedVersion, "0.1.0");
		assert.equal(checkRes.targetVersion, "0.3.0");
		// --check must not touch package.json
		assert.equal(
			JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")).dependencies["@hula/core"],
			`${RELEASE_DOWNLOAD_BASE}/v0.1.0/${CORE_TARBALL}`,
		);

		const installs = [];
		const applied = await updateProject({
			cwd: appDir,
			currentVersion: "0.1.0",
			fetchImpl: async () => makeReleaseResponse("v0.3.0"),
			runInstall: async (pm, pmArgs, cwd) => {
				installs.push({ pm, pmArgs, cwd });
			},
		});
		assert.equal(applied.changed, true);
		assert.equal(applied.installed, true);
		assert.deepEqual(installs, [{ pm: "pnpm", pmArgs: ["install"], cwd: appDir }]);

		const updatedPkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
		assert.equal(updatedPkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v0.3.0/${CORE_TARBALL}`);
		assert.equal(updatedPkg.devDependencies.hula, `${RELEASE_DOWNLOAD_BASE}/v0.3.0/${CLI_TARBALL}`);
		assert.equal(updatedPkg.dependencies["@rbxts/react"], "17.3.13-ts.1");
		// User code untouched
		assert.equal(readFileSync(userFile, "utf8"), "// user custom code\n");

		// Rejects release missing tarball assets
		await assert.rejects(
			() =>
				updateProject({
					cwd: appDir,
					currentVersion: "0.3.0",
					fetchImpl: async () => makeReleaseResponse("v0.4.0", { includeAssets: false }),
				}),
			/missing hula-core\.tgz or hula-cli\.tgz/,
		);

		// Outside a project returns global update guidance
		const emptyDir = join(dir, "empty");
		const globalRes = await updateProject({
			cwd: emptyDir,
			currentVersion: "0.1.0",
			fetchImpl: async () => makeReleaseResponse("v0.3.0"),
		});
		assert.equal(globalRes.mode, "global");
		assert.equal(globalRes.isNewer, true);
		assert.equal(globalRes.cliUrl, `${RELEASE_DOWNLOAD_BASE}/v0.3.0/${CLI_TARBALL}`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("upgrading a Bun app preserves its old entry and explains how to retry a failed install", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "hula-bun-upgrade-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	createProject(dir, { registryDir, hulaVersion: "0.2.0" });
	writeFileSync(join(dir, "bun.lock"), "");
	rmSync(join(dir, "src/client/App.tsx"));
	const config = JSON.stringify({ mode: "app", styles: "shared/styles" });
	writeFileSync(join(dir, "hula.json"), config);
	const entry = join(dir, "src/client/main.client.tsx");
	writeFileSync(entry, "function App() {}");
	await assert.rejects(updateProject({
		cwd: dir,
		currentVersion: "0.2.0",
		fetchImpl: async () => makeReleaseResponse("v0.2.1"),
		runInstall: async () => { throw new Error("offline"); },
	}), /v0\.2\.1.*bun install/);
	assert.equal(readFileSync(join(dir, "hula.json"), "utf8"), config);
	assert.equal(readFileSync(entry, "utf8"), "function App() {}");
	assert.equal(existsSync(join(dir, "src/client/App.tsx")), false);
	const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
	assert.equal(pkg.devDependencies.hula, releaseTarballUrl("0.2.1", CLI_TARBALL));
	assert.equal(pkg.dependencies["@hula/core"], releaseTarballUrl("0.2.1", CORE_TARBALL));
});

test("applyReleaseToPackageJson preserves unrelated dependencies", () => {
	const pkg = {
		name: "demo",
		dependencies: { "@hula/core": "link:../core", "@rbxts/react": "17.3.13-ts.1" },
		devDependencies: { hula: "link:../cli", typescript: "5.5.3" },
	};
	const res = applyReleaseToPackageJson(pkg, "v1.0.0");
	assert.equal(res.changed, true);
	assert.equal(res.nextPkg.dependencies["@rbxts/react"], "17.3.13-ts.1");
	assert.equal(res.nextPkg.devDependencies.typescript, "5.5.3");
	assert.equal(res.nextPkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v1.0.0/${CORE_TARBALL}`);
	assert.equal(res.nextPkg.devDependencies.hula, `${RELEASE_DOWNLOAD_BASE}/v1.0.0/${CLI_TARBALL}`);
});
