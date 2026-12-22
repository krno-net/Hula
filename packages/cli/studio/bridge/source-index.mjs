// Index only unambiguous literal JSX anchors. No source text or absolute paths go to Studio.
import { createRequire } from "node:module";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { limits } from "../protocol.mjs";

export function sourceIndex(cwd) {
	const root = join(cwd, "src");
	if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return {};
	let ts;
	try {
		ts = createRequire(resolve(cwd, "package.json"))("typescript");
	} catch {
		return {};
	}
	const anchors = new Map();
	let files = 0, bytes = 0;
	function scan(dir, depth) {
		if (depth > 32) throw new Error("Too many nested folders");
		for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
			if (++files > 10000) throw new Error("Source index file limit");
			const name = dir ? dir + "/" + item.name : item.name;
			if (item.isDirectory()) scan(name, depth + 1);
			if (!item.isFile() || !name.endsWith(".tsx")) continue;
			const path = join(root, name);
			const size = lstatSync(path).size;
			bytes += size;
			if (size > 1024 * 1024 || bytes > 8 * 1024 * 1024) throw new Error("Source index size limit");
			const source = ts.createSourceFile(name, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
			if (source.parseDiagnostics.length) throw new Error("Incomplete JSX");
			function visit(node) {
				if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
					const tag = node.tagName.getText(source);
					const location = source.getLineAndCharacterOfPosition(node.getStart(source));
					const ref = "src/" + name + ":" + (location.line + 1);
					if (/^[a-z][\w-]*$/.test(tag) && Buffer.byteLength(ref) <= 180) {
						for (const attr of node.attributes.properties) {
							if (!ts.isJsxAttribute(attr) || !attr.initializer || !ts.isStringLiteral(attr.initializer)) continue;
							const field = attr.name.getText(source);
							const value = attr.initializer.text;
							if (!["id", "class", "className"].includes(field) || !value || Buffer.byteLength(value) > 180) continue;
							const key = tag + (field === "id" ? "#" : ".") + value;
							anchors.set(key, anchors.has(key) ? undefined : ref);
							if (anchors.size > 5000) throw new Error("Source index entry limit");
						}
					}
				}
				ts.forEachChild(node, visit);
			}
			visit(source);
		}
	}
	try {
		scan("", 0);
		const result = Object.fromEntries([...anchors].filter(([, value]) => value !== undefined));
		return Buffer.byteLength(JSON.stringify(result)) <= limits.maxSourceBytes ? result : {};
	} catch {
		// Incomplete results could make a duplicate look unique.
		return {};
	}
}
