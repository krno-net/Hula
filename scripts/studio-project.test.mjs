// Broken Rojo names can still pass both Luau compilation and a binary build.
import assert from "node:assert/strict";
import test from "node:test";
import { checkStudioProject } from "./studio-project.mjs";

test("the dock needs the right child name, source, class and require path", () => {
	const entry = "plugin/plugin.server.luau";
	const sources = new Map([[entry, "require(script.Input)"], ["plugin/Input.luau", "require(script.Parent.Protocol)"]]);
	const input = { name: "Input", className: "ModuleScript", filePaths: ["plugin/Input.luau"] };
	const check = (overrides = {}) => checkStudioProject({
		className: "Script", filePaths: [entry],
		children: [{ ...input, ...overrides }, { name: "Protocol", className: "ModuleScript", filePaths: ["protocol.json"] }],
	}, sources);
	check();
	for (const bad of [{ name: "WidgetInput" }, { className: "Folder" }, { filePaths: ["plugin/Agent.luau"] }]) {
		assert.throws(() => check(bad), /Input/);
	}
	sources.set(entry, "require(script.Missing)");
	assert.throws(() => check(), /unresolved Studio module Missing/);
});
