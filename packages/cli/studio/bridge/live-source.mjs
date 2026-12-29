// Wrap compiled Luau so the live runtime can load, replace and unload it.
// Pure text in, text out. Lines keep their numbers, so errors still point at the compiled file.
import { createHash } from "node:crypto";

const runtime = 'require(game:GetService("ReplicatedStorage"):WaitForChild("HulaHot"))';
const header = /^local TS = (require\(.*\bRuntimeLib"?\)*)$/m;
const compiled = "-- Compiled with roblox-ts";
const continues = /^(?:end|else|elseif|until|then|do|and|or)\b/;
const builtIn = new Set(["Effect", "LayoutEffect", "State", "Reducer", "Ref", "Memo", "Callback", "Context", "Binding",
	"ImperativeHandle", "DebugValue", "MutableSource"].map((name) => "use" + name));

export function liveSource(name, source) {
	const comments = source.match(/^(?:--(?!\[=*\[)[^\n]*\n)*/)[0];
	const body = source.slice(comments.length);
	const kind = name.match(/\.(client|server)\.luau?$/) ? "entry" : "module";
	const code = privateTypes(comments.includes(compiled) ? registerComponents(body).replace(header, "") : body);
	const open = `${kind === "module" ? "return " : ""}${runtime}.${kind}(script, function(script, TS, require, Instance, ...) `;
	return `${comments}${open}${code}${code.endsWith("\n") ? "" : "\n"}end)\n`;
}

// A function body cannot export types.
function privateTypes(code) {
	if (!code.includes("export type ")) return code;
	const starts = [0, ...topLevel(code)];
	return starts.map((start, i) => code.slice(start, starts[i + 1]).replace(/^export type /, "type ")).join("");
}

// Give each top-level component a stable identity: `Card = TS.hot("Card", Card, "<hooks>")`.
// The hook list decides whether a new version may keep the old state.
function registerComponents(body) {
	const starts = topLevel(body);
	const parts = starts.map((start, i) => body.slice(start, starts[i + 1]));
	const localHooks = parts.filter((text) => /^local function use[A-Z]/.test(text)).map(hooks).join("|");
	let out = body.slice(0, starts[0]);
	parts.forEach((text, i) => {
		out += text;
		const name = text.match(/^(?:local )?function ([A-Z]\w*)\(/)?.[1] ?? text.match(/^local ([A-Z]\w*) = (?!TS\.|_\w+\.)/)?.[1];
		if (!name || i === parts.length - 1 || !/\b(?:createElement|createContext|memo|forwardRef|use[A-Z]\w*)\(/.test(text)) return;
		const used = hooks(text);
		const custom = [...text.matchAll(/\b(use[A-Z]\w*)\(/g)].some(([, hook]) => !builtIn.has(hook));
		const signature = used && createHash("sha1").update(used + (custom ? localHooks : "")).digest("hex").slice(0, 10) + (custom ? "+" : "");
		out += `${name} = TS.hot("${name}", ${name}, "${signature}") `;
	});
	return out;
}

// State hooks include their starting value, so editing it takes effect.
function hooks(text) {
	return [...text.matchAll(/\b(use[A-Z]\w*)\(([^\n]*)/g)]
		.map(([, name, rest]) => name === "useState" || name === "useReducer" ? name + rest : name).join(",");
}

// Offsets of the statements roblox-ts writes at column zero, ignoring strings, comments and brackets.
function topLevel(text) {
	const starts = [];
	const templates = [];
	let depth = 0;
	for (let i = 0; i < text.length;) {
		if ((i === 0 || text[i - 1] === "\n") && depth === 0 && /[A-Za-z_]/.test(text[i]) && !continues.test(text.slice(i, i + 8))) starts.push(i);
		const long = text.slice(i).match(/^(?:--)?\[(=*)\[/);
		if (long) {
			const end = text.indexOf(`]${long[1]}]`, i + long[0].length);
			i = end < 0 ? text.length : end + long[1].length + 2;
		} else if (text.startsWith("--", i)) {
			const end = text.indexOf("\n", i);
			i = end < 0 ? text.length : end;
		} else if (text[i] === '"' || text[i] === "'") {
			i = quoted(text, i + 1, text[i]);
		} else if (text[i] === "`" || (text[i] === "}" && templates.at(-1) === depth)) {
			if (text[i] === "}") templates.pop(), depth--;
			i = quoted(text, i + 1, "`", "{");
			if (text[i - 1] === "{") templates.push(++depth);
		} else {
			if ("([{".includes(text[i])) depth++;
			else if (")]}".includes(text[i])) depth--;
			i++;
		}
	}
	return starts;
}

function quoted(text, i, ...stops) {
	while (i < text.length && !stops.includes(text[i])) i += text[i] === "\\" ? 2 : 1;
	return i + 1;
}
