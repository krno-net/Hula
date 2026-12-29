// Parses stylesheet text into flat rules. Handles nesting (&), @layer, @media, @supports, @starting-style
// and @keyframes; skips at-rules that have no meaning in Roblox yet (@font-face, @container...).
import { parseLength, splitTop, trim } from "./values";

export interface Decl {
	prop: string;
	value: string;
	important: boolean;
}

export interface Rule {
	selector: string;
	decls: Decl[];
	/** Cascade layer rank; unlayered rules rank above every layer. */
	layer: number;
	order: number;
	/** Inside @starting-style: applies only to an element's first frame, so it can transition in. */
	starting: boolean;
}

export interface Keyframe {
	/** 0 to 1 */
	offset: number;
	decls: Decl[];
}

export const UNLAYERED = 1e9;

/** State shared by every sheet one engine loads, so layer order and source order run across files. */
export interface ParseState {
	layers: Map<string, number>;
	order: number;
	media: (query: string) => boolean;
	keyframes: Map<string, Keyframe[]>;
}

interface Cursor {
	src: string;
	pos: number;
	state: ParseState;
	out: Rule[];
}

/** Reads up to the next "{", ";" or "}" outside quotes and brackets. Returns the text and the stop character ("" at end). */
function readUntilStop(c: Cursor): LuaTuple<[string, string]> {
	const src = c.src;
	const start = c.pos;
	let depth = 0;
	let quote: string | undefined;
	for (let i = c.pos; i <= src.size(); i++) {
		const ch = src.sub(i, i);
		if (quote !== undefined) {
			if (ch === "\\") i++;
			else if (ch === quote) quote = undefined;
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
		else if (depth === 0 && (ch === "{" || ch === ";" || ch === "}")) {
			c.pos = i + 1;
			return $tuple(src.sub(start, i - 1), ch);
		}
	}
	c.pos = src.size() + 1;
	return $tuple(src.sub(start), "");
}

function skipBlock(c: Cursor) {
	let depth = 1;
	while (depth > 0) {
		const [, stop] = readUntilStop(c);
		if (stop === "") return;
		if (stop === "{") depth++;
		else if (stop === "}") depth--;
	}
}

export function parseDecl(text: string): Decl | undefined {
	const [colon] = text.find(":", 1, true);
	if (colon === undefined) return undefined;
	const prop = trim(text.sub(1, colon - 1));
	let value = trim(text.sub(colon + 1));
	if (prop === "" || value === "") return undefined;
	const [bare] = value.match("^(.-)%s*!%s*[iI][mM][pP][oO][rR][tT][aA][nN][tT]$");
	const important = bare !== undefined;
	if (important) value = bare as string;
	// custom properties keep their case; everything else is case-insensitive
	return { prop: prop.sub(1, 2) === "--" ? prop : prop.lower(), value, important };
}

/** "&:hover" under ".btn" becomes ".btn:hover"; "span" under ".x" becomes ".x span". */
function nestSelectors(text: string, parents: string[] | undefined): string[] {
	const own = splitTop(text, ",");
	if (parents === undefined) return own;
	const out: string[] = [];
	for (const parent of parents) {
		const escaped = parent.gsub("%%", "%%%%")[0];
		for (const sel of own) {
			if (sel.find("&", 1, true)[0] !== undefined) out.push(sel.gsub("&", escaped)[0]);
			else out.push(parent + " " + sel);
		}
	}
	return out;
}

function layerRank(state: ParseState, name: string): number {
	if (name === "") return UNLAYERED;
	let rank = state.layers.get(name);
	if (rank === undefined) {
		rank = state.layers.size();
		state.layers.set(name, rank);
	}
	return rank;
}

function joinLayer(parent: string, child: string) {
	return parent === "" ? child : parent + "." + child;
}

/** Reads the inside of "@keyframes name { ... }": stops like "from", "50%", "to", each with declarations. */
function parseKeyframes(c: Cursor, name: string) {
	const stops: Keyframe[] = [];
	for (;;) {
		const [raw, stop] = readUntilStop(c);
		if (stop !== "{") break;
		const decls: Decl[] = [];
		for (;;) {
			const [text, stopChar] = readUntilStop(c);
			const decl = parseDecl(trim(text));
			if (decl !== undefined) decls.push(decl);
			if (stopChar === "{") skipBlock(c);
			else if (stopChar !== ";") break;
		}
		for (const selector of splitTop(trim(raw).lower(), ",")) {
			const key = trim(selector);
			const [pct] = key.match("^(%d*%.?%d+)%%$");
			const offset = key === "from" ? 0 : key === "to" ? 1 : pct !== undefined ? tonumber(pct)! / 100 : undefined;
			if (offset !== undefined) stops.push({ offset: math.clamp(offset, 0, 1), decls });
		}
	}
	stops.sort((a, b) => a.offset < b.offset);
	c.state.keyframes.set(name, stops);
}

function parseBlock(c: Cursor, selectors: string[] | undefined, layer: string, starting = false) {
	let current: Rule | undefined;
	const addDecl = (text: string) => {
		if (selectors === undefined) return;
		const decl = parseDecl(text);
		if (decl === undefined) return;
		if (current === undefined) {
			current = { selector: selectors.join(", "), decls: [], layer: layerRank(c.state, layer), order: c.state.order++, starting };
			c.out.push(current);
		}
		current.decls.push(decl);
	};

	for (;;) {
		const [raw, stop] = readUntilStop(c);
		const text = trim(raw);
		if (stop === "" || stop === "}") {
			if (text !== "") addDecl(text);
			return;
		}
		if (stop === ";") {
			if (text.sub(1, 1) === "@") {
				// statement at-rules: only "@layer a, b;" matters (it fixes layer order)
				const [names] = text.match("^@layer%s+(.+)$");
				if (names !== undefined) for (const name of splitTop(names as string, ",")) layerRank(c.state, joinLayer(layer, name));
			} else if (text !== "") addDecl(text);
			continue;
		}

		// stop === "{": a nested rule or a block at-rule. Declarations after it start a new rule, to keep source order.
		current = undefined;
		if (text.sub(1, 1) !== "@") {
			parseBlock(c, nestSelectors(text, selectors), layer, starting);
			continue;
		}
		const [name, rest] = text.match("^@([%w%-]+)%s*(.*)$") as LuaTuple<[string?, string?]>;
		const prelude = trim(rest ?? "");
		if (name === "media") {
			if (c.state.media(prelude)) parseBlock(c, selectors, layer, starting);
			else skipBlock(c);
		} else if (name === "layer") {
			const layerName = joinLayer(layer, prelude !== "" ? prelude : `anonymous-${c.state.order}`);
			layerRank(c.state, layerName);
			parseBlock(c, selectors, layerName, starting);
		} else if (name === "supports" && prelude.sub(1, 4) !== "not ") {
			// shortcut: assumes every @supports condition holds; upgrade to real feature checks if a sheet relies on it.
			parseBlock(c, selectors, layer, starting);
		} else if (name === "starting-style") {
			parseBlock(c, selectors, layer, true);
		} else if (name === "keyframes" || name === "-webkit-keyframes") {
			parseKeyframes(c, trim(prelude.gsub("[\"']", "")[0]));
		} else skipBlock(c);
	}
}

/** Parses a stylesheet and appends its rules to `out`. */
export function parseStylesheet(src: string, state: ParseState, out: Rule[]) {
	const withoutComments = src.gsub("/%*.-%*/", "")[0];
	parseBlock({ src: withoutComments, pos: 1, state, out }, undefined, "");
}

/** Parses an inline style attribute ("display: flex; gap: 4px"). */
export function parseInlineStyle(style: string): Decl[] {
	const out: Decl[] = [];
	for (const part of splitTop(style, ";")) {
		const decl = parseDecl(part);
		if (decl !== undefined) out.push(decl);
	}
	return out;
}

/** Evaluates a media query list against a viewport. Unknown features are false, so their rules stay off. */
export function evaluateMedia(query: string, viewport: Vector2, reducedMotion = false): boolean {
	for (const part of splitTop(query.lower(), ",")) {
		let text = trim(part);
		let negate = false;
		const [afterNot] = text.match("^not%s+(.*)$");
		if (afterNot !== undefined) {
			negate = true;
			text = afterNot as string;
		}
		const [afterOnly] = text.match("^only%s+(.*)$");
		if (afterOnly !== undefined) text = afterOnly as string;
		let ok = true;
		for (const term of (text.gsub("%s+and%s+", "\0")[0] as string).split("\0")) {
			if (!mediaTerm(trim(term), viewport, reducedMotion)) {
				ok = false;
				break;
			}
		}
		if (ok !== negate) return true;
	}
	return false;
}

function mediaTerm(term: string, viewport: Vector2, reducedMotion: boolean): boolean {
	if (term === "all" || term === "screen") return true;
	const [feature, value] = term.match("^%(%s*([%w%-]+)%s*:?%s*(.-)%s*%)$") as LuaTuple<[string?, string?]>;
	if (feature === undefined) return false;
	const px = (v: string) => parseLength(v, { em: 16, rem: 16 })?.px;
	switch (feature) {
		case "min-width":
			return viewport.X >= (px(value ?? "") ?? math.huge);
		case "max-width":
			return viewport.X <= (px(value ?? "") ?? -math.huge);
		case "min-height":
			return viewport.Y >= (px(value ?? "") ?? math.huge);
		case "max-height":
			return viewport.Y <= (px(value ?? "") ?? -math.huge);
		case "prefers-reduced-motion":
			return reducedMotion ? value === "reduce" || value === "" : value === "no-preference";
		case "prefers-contrast":
		case "prefers-reduced-transparency":
			return value === "no-preference";
		case "forced-colors":
			return value === "none";
		case "prefers-color-scheme":
			return value === "light";
		case "hover":
		case "any-hover":
			return value === "hover" || value === "";
		case "pointer":
		case "any-pointer":
			return value === "fine" || value === "";
	}
	return false;
}
