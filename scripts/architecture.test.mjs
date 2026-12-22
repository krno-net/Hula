// Exercise failing examples without modifying the checkout.
import assert from "node:assert/strict";
import test from "node:test";
import { checkArchitecture } from "./architecture.mjs";

function check(entries) {
	const files = new Map(Object.entries(entries));
	for (const file of Object.keys(entries)) files.set(file.slice(0, file.lastIndexOf("/")) + "/README.md", "Owner");
	return checkArchitecture(files);
}

test("CSS and layout cannot depend on the renderer, React or services", () => {
	const files = {
		"core/src/layout/grid.ts": 'import type { Style } from "../css/cascade"',
		"core/src/css/cascade.ts": "export interface Style {}",
	};
	assert.deepEqual(check(files), []);
	for (const name of ["@rbxts/services", "@rbxts/react"]) {
		assert.match(check({ ...files, "core/src/layout/bad.ts": `export * from "${name}"` }).join(), /layout may only/);
	}
	assert.match(check({ ...files, "core/src/css/bad.ts": 'import "../layout/grid"' }).join(), /CSS must/);
	assert.match(check({ "core/src/layout/bad.ts": 'game.GetService("Players")' }).join(), /service data/);
	assert.match(check({ "core/src/layout/bad.ts": 'type React = import("@rbxts/react")' }).join(), /layout may only/);
});

test("production imports cannot reach tests or bypass package entry points", () => {
	const files = {
		"emulator/index.ts": 'export * from "./src/runtime"',
		"emulator/src/runtime.ts": "",
		"core/tests/mock.ts": "",
		"cloud/src/server.ts": 'import "../../emulator/index"',
	};
	assert.deepEqual(check(files), []);
	for (const [name, reason] of [["../../core/tests/mock", /cannot import tests/],
		["../../emulator/src/runtime", /entry point/], ["@hula/emulator/src/runtime", /unresolved/]]) {
		assert.match(check({ ...files, "cloud/src/bad.ts": `import("${name}")` }).join(), reason);
	}
	assert.match(check({ "core/package.json": '{"dependencies":{"@hula/cloud":"*"}}' }).join(), /package boundary/);
});

test("service lookups are resolved by binding, not spelling", () => {
	const layout = (text) => check({ "core/src/layout/testValues.ts": text });
	assert.deepEqual(layout("export const read = (o: {workspace: number}) => o.workspace;"), []);
	assert.deepEqual(layout("export function size(game: number) { return game; }"), []);
	assert.match(layout("export const input = { workspace };").join(), /service data/);
	assert.match(layout("export const read = () => game.GetService('Players');").join(), /service data/);
});

test("a CLI binary is not a module entry point and package imports need a declaration", () => {
	const files = {
		"cli/api.mjs": "",
		"cloud/package.json": '{"dependencies":{"example":"1"}}',
	};
	const cloud = (text) => check({ ...files, "cloud/src/run.ts": text });
	assert.deepEqual(cloud('import "node:fs"; import "example/lib"; import "../../cli/api.mjs";'), []);
	assert.match(cloud('import "hula";').join(), /unresolved import/);
	assert.match(cloud('import "unlisted-package";').join(), /undeclared dependency/);
});

test("runtime cycles, missing docs and missing CLI files fail independently", () => {
	const files = { "cli/a.mjs": 'import "./b.mjs"', "cli/b.mjs": 'export * from "./a.mjs"' };
	assert.match(check(files).join(), /Import cycle/);
	assert.match(checkArchitecture(new Map(Object.entries(files))).join(), /missing README/);
	assert.match(check({ ...files, "cli/package.json": '{"files":["a.mjs"]}' }).join(), /missing from CLI/);
	assert.deepEqual(check({ "core/src/a.ts": 'import type { B } from "./b"', "core/src/b.ts": 'import "./a"' }), []);
	assert.deepEqual(check({ "core/src/a.ts": 'export { type B } from "./b"', "core/src/b.ts": 'import "./a"' }), []);
});
