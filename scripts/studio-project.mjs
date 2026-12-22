// Verify the ModuleScripts Studio will actually see in the built Rojo tree.
export function checkStudioProject(root, sources) {
	const entry = "plugin/plugin.server.luau";
	if (root.className !== "Script" || !root.filePaths?.includes(entry)) throw new Error("Missing Studio entry point");
	const children = new Map(root.children?.map(child => [child.name, child]));
	function check(name, path) {
		const child = children.get(name);
		if (child?.className !== "ModuleScript" || !child.filePaths?.includes(path)) {
			throw new Error(`Expected script.${name} to map to ${path}`);
		}
	}
	check("Protocol", "protocol.json");
	for (const [path, text] of sources) {
		if (path === "plugin/Play.luau") continue;
		if (path !== entry) check(path.slice("plugin/".length).replace(/\.luau?$/, ""), path);
		// The dock uses direct script.Name or script.Parent.Name imports.
		for (const [, parent, name] of text.matchAll(/\brequire\(\s*script\.(Parent\.)?(\w+)\s*\)/g)) {
			if (!!parent !== (path !== entry) || children.get(name)?.className !== "ModuleScript") {
				throw new Error(`${path}: unresolved Studio module ${name}`);
			}
		}
	}
}
