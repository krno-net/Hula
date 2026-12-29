// CSS selectors: parsing, specificity and matching against Hula elements.
import { closingParen, splitTop, trim } from "./values";

/** What a selector can see about an element. */
export interface El {
	tag: string;
	id?: string;
	classes: Set<string>;
	attrs: Map<string, string>;
	parent?: El;
	/** 1-based position among element siblings, and how many there are. */
	index: number;
	count: number;
	root: boolean;
	hover: boolean;
	focus: boolean;
	focusVisible: boolean;
	active: boolean;
	/** Set on a ::before or ::after box; it shares everything else with its element. */
	pseudo?: string;
	/** Element children as written in the JSX, for :has(). Components that are not HTML tags are opaque. Memoized. */
	kids?: () => El[];
	/** Element siblings before this one (nearest first) and after it (nearest first), for + ~ and :has(+ x). */
	before?: () => El[];
	after?: () => El[];
	/** Cached sorted attribute signature for StyleEngine cache keys (computed lazily once per El). */
	attrKey?: string;
}

interface AttrTest {
	name: string;
	op: string; // "" means presence only
	value: string;
	insensitive: boolean;
}

interface Pseudo {
	name: string;
	args?: Complex[];
	/** :nth-child(an+b) as [a, b]. */
	nth?: [number, number];
}

interface Compound {
	tag?: string;
	id?: string;
	classes: string[];
	attrs: AttrTest[];
	pseudos: Pseudo[];
	/** Set when the selector targets a pseudo-element (::before etc.); it then matches only that pseudo-element. */
	element?: string;
}

/** A complex selector stored right to left: parts[0] is the subject, combinators[i] links parts[i] to parts[i + 1]. */
export interface Complex {
	parts: Compound[];
	combinators: string[];
	specificity: number;
	/** Inside :has(): how the selector's leftmost part relates to the element :has() is on (" ", ">", "+", "~"). */
	rel?: string;
}

const LEGACY_PSEUDO_ELEMENTS = new Set(["before", "after", "first-line", "first-letter"]);
const SELECTOR_ARG_PSEUDOS = new Set(["not", "is", "where", "has"]);
const FORM_TAGS = new Set(["button", "input", "select", "textarea", "fieldset", "option", "optgroup"]);
const EDITABLE_TAGS = new Set(["input", "textarea"]);

function readIdent(s: string, pos: number): LuaTuple<[string | undefined, number]> {
	const [m] = s.match("^%-?[%a_][%w_%-]*", pos);
	if (m === undefined) return $tuple(undefined, pos);
	return $tuple(m as string, pos + (m as string).size());
}

function closingBracket(s: string, open: number): number | undefined {
	let quote: string | undefined;
	for (let i = open + 1; i <= s.size(); i++) {
		const ch = s.sub(i, i);
		if (quote !== undefined) {
			if (ch === quote) quote = undefined;
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "]") return i;
	}
	return undefined;
}

function parseAttr(inner: string): AttrTest | undefined {
	const [name, rest] = inner.match("^%s*([%a_][%w_%-]*)(.*)$") as LuaTuple<[string?, string?]>;
	if (name === undefined || rest === undefined) return undefined;
	const r = trim(rest);
	if (r === "") return { name: name.lower(), op: "", value: "", insensitive: false };
	const [op, valueText] = r.match("^([~|%^%$%*]?=)%s*(.*)$") as LuaTuple<[string?, string?]>;
	if (op === undefined || valueText === undefined) return undefined;
	let value = trim(valueText);
	let insensitive = false;
	const [unflagged] = value.match("^(.-)%s+[iI]$");
	if (unflagged !== undefined) {
		value = trim(unflagged as string);
		insensitive = true;
	}
	const first = value.sub(1, 1);
	if ((first === '"' || first === "'") && value.sub(-1) === first) value = value.sub(2, -2);
	return { name: name.lower(), op, value, insensitive };
}

/** Reads 3, odd, even, n+2, -n+3 or 2n+1. */
function parseNth(text: string): [number, number] | undefined {
	const [s] = text.lower().gsub("%s+", "");
	if (s === "odd") return [2, 1];
	if (s === "even") return [2, 0];
	const exact = tonumber(s);
	if (exact !== undefined) return [0, exact];
	const [step, offset] = s.match("^([%+%-]?%d*)n([%+%-]?%d*)$");
	if (step === undefined) return undefined;
	const a = step === "" || step === "+" ? 1 : step === "-" ? -1 : tonumber(step);
	const b = offset === "" ? 0 : tonumber(offset);
	return a !== undefined && b !== undefined ? [a, b] : undefined;
}

function matchesNth([a, b]: [number, number], place: number): boolean {
	const steps = place - b;
	return a === 0 ? steps === 0 : steps % a === 0 && steps / a >= 0;
}

function parseCompound(s: string, start: number): LuaTuple<[Compound | undefined, number]> {
	const c: Compound = { classes: [], attrs: [], pseudos: [] };
	let pos = start;
	let any = false;
	const n = s.size();
	while (pos <= n) {
		const ch = s.sub(pos, pos);
		if (ch === "*" && !any) {
			pos++;
		} else if (ch === "." || ch === "#") {
			const [name, after] = readIdent(s, pos + 1);
			if (name === undefined) return $tuple(undefined, pos);
			if (ch === ".") c.classes.push(name);
			else c.id = name;
			pos = after;
		} else if (ch === "[") {
			const close = closingBracket(s, pos);
			if (close === undefined) return $tuple(undefined, pos);
			const attr = parseAttr(s.sub(pos + 1, close - 1));
			if (attr === undefined) return $tuple(undefined, pos);
			c.attrs.push(attr);
			pos = close + 1;
		} else if (ch === ":") {
			const isElement = s.sub(pos + 1, pos + 1) === ":";
			const [rawName, after] = readIdent(s, pos + (isElement ? 2 : 1));
			if (rawName === undefined) return $tuple(undefined, pos);
			const name = rawName.lower();
			pos = after;
			let argText: string | undefined;
			if (s.sub(pos, pos) === "(") {
				const close = closingParen(s, pos);
				if (close === undefined) return $tuple(undefined, pos);
				argText = s.sub(pos + 1, close - 1);
				pos = close + 1;
			}
			if (isElement || LEGACY_PSEUDO_ELEMENTS.has(name)) c.element = name;
			else {
				const pseudo: Pseudo = { name };
				if (argText !== undefined && SELECTOR_ARG_PSEUDOS.has(name)) {
					const args = name === "has" ? parseRelativeList(argText) : parseSelectorList(argText);
					if (args === undefined) return $tuple(undefined, pos);
					pseudo.args = args;
				} else if (argText !== undefined && (name === "nth-child" || name === "nth-last-child")) {
					pseudo.nth = parseNth(argText);
					if (pseudo.nth === undefined) return $tuple(undefined, pos);
				}
				c.pseudos.push(pseudo);
			}
		} else if (!any) {
			const [name, after] = readIdent(s, pos);
			if (name === undefined) break;
			c.tag = name.lower();
			pos = after;
		} else break;
		any = true;
	}
	return $tuple(any ? c : undefined, pos);
}

function compoundSpecificity(c: Compound): number {
	let spec = (c.id !== undefined ? 10000 : 0) + (c.classes.size() + c.attrs.size()) * 100;
	if (c.tag !== undefined) spec += 1;
	if (c.element !== undefined) spec += 1;
	for (const p of c.pseudos) {
		if (p.name === "where") continue;
		if (p.args !== undefined) {
			let best = 0;
			for (const a of p.args) best = math.max(best, a.specificity);
			spec += best;
		} else spec += 100;
	}
	return spec;
}

function parseComplex(text: string): Complex | undefined {
	const s = trim(text);
	const parts: Compound[] = [];
	const combinators: string[] = [];
	let pending: string | undefined;
	let pos = 1;
	while (pos <= s.size()) {
		const ch = s.sub(pos, pos);
		if (ch.match("^%s$")[0] !== undefined) {
			if (parts.size() > 0 && pending === undefined) pending = " ";
			pos++;
		} else if (ch === ">" || ch === "+" || ch === "~") {
			if (parts.size() === 0) return undefined;
			pending = ch;
			pos++;
		} else {
			const [compound, after] = parseCompound(s, pos);
			if (compound === undefined || after === pos) return undefined;
			if (parts.size() > 0) combinators.push(pending ?? " ");
			pending = undefined;
			parts.push(compound);
			pos = after;
		}
	}
	if (parts.size() === 0 || (pending !== undefined && pending !== " ")) return undefined;
	let specificity = 0;
	for (const p of parts) specificity += compoundSpecificity(p);
	const reversedParts: Compound[] = [];
	const reversedCombinators: string[] = [];
	for (let i = parts.size() - 1; i >= 0; i--) reversedParts.push(parts[i]);
	for (let i = combinators.size() - 1; i >= 0; i--) reversedCombinators.push(combinators[i]);
	return { parts: reversedParts, combinators: reversedCombinators, specificity };
}

/** Parses "a, b > c". Returns undefined when any part is invalid (CSS drops the whole rule then). */
export function parseSelectorList(text: string): Complex[] | undefined {
	const out: Complex[] = [];
	for (const part of splitTop(text, ",")) {
		const complex = parseComplex(part);
		if (complex === undefined) return undefined;
		out.push(complex);
	}
	return out.size() > 0 ? out : undefined;
}

/** Parses :has() arguments: relative selectors such as "> img", "+ .x" or ".y". */
function parseRelativeList(text: string): Complex[] | undefined {
	const out: Complex[] = [];
	for (const part of splitTop(text, ",")) {
		let body = trim(part);
		let rel = " ";
		const first = body.sub(1, 1);
		if (first === ">" || first === "+" || first === "~") {
			rel = first;
			body = trim(body.sub(2));
		}
		const complex = parseComplex(body);
		if (complex === undefined) return undefined;
		complex.rel = rel;
		out.push(complex);
	}
	return out.size() > 0 ? out : undefined;
}

/** Whether matching depends on other elements than the subject's ancestors: :has() or a sibling combinator. */
export function isRelational(sel: Complex): boolean {
	for (const c of sel.combinators) if (c === "+" || c === "~") return true;
	for (const part of sel.parts)
		for (const p of part.pseudos) {
			if (p.name === "has") return true;
			for (const arg of p.args ?? []) if (isRelational(arg)) return true;
		}
	return false;
}

function compoundKey(c: Compound): string {
	if (c.id !== undefined) return "#" + c.id;
	if (c.classes.size() > 0) return "." + c.classes[0];
	if (c.tag !== undefined) return c.tag;
	if (c.attrs.size() > 0) return "[" + c.attrs[0].name + "]";
	return "*";
}

/** The bucket a selector is indexed under: its subject's id, first class, tag, or "*". */
export function bucketKey(sel: Complex): string {
	const key = compoundKey(sel.parts[0]);
	return key.sub(1, 1) === "[" ? "*" : key;
}

const STATE_PSEUDOS = new Set(["hover", "active", "focus", "focus-visible", "focus-within"]);

/** Reports every compound in a selector that tests :hover, :active or focus, as (pseudo, key of that compound). */
export function stateTargets(sel: Complex, add: (pseudo: string, key: string) => void) {
	for (const part of sel.parts)
		for (const p of part.pseudos) {
			if (STATE_PSEUDOS.has(p.name)) add(p.name === "focus-visible" || p.name === "focus-within" ? "focus" : p.name, compoundKey(part));
			for (const arg of p.args ?? []) stateTargets(arg, add);
		}
}

function matchAttr(a: AttrTest, el: El): boolean {
	let actual = el.attrs.get(a.name);
	if (actual === undefined) return false;
	if (a.op === "") return true;
	let expected = a.value;
	if (a.insensitive) {
		actual = actual.lower();
		expected = expected.lower();
	}
	switch (a.op) {
		case "=":
			return actual === expected;
		case "~=":
			for (const [word] of actual.gmatch("%S+")) if (word === expected) return true;
			return false;
		case "|=":
			return actual === expected || actual.sub(1, expected.size() + 1) === expected + "-";
		case "^=":
			return expected !== "" && actual.sub(1, expected.size()) === expected;
		case "$=":
			return expected !== "" && actual.sub(-expected.size()) === expected;
		case "*=":
			return expected !== "" && actual.find(expected, 1, true)[0] !== undefined;
	}
	return false;
}

function isReadOnly(el: El) {
	return !EDITABLE_TAGS.has(el.tag) || el.attrs.has("readonly") || el.attrs.has("disabled");
}

function matchPseudo(p: Pseudo, el: El): boolean {
	switch (p.name) {
		case "hover":
			return el.hover;
		case "focus":
		case "focus-within": // shortcut: only the element's own focus; upgrade if a component styles a focused descendant
			return el.focus;
		case "focus-visible":
			return el.focusVisible;
		case "active":
			return el.active;
		case "disabled":
			return FORM_TAGS.has(el.tag) && el.attrs.has("disabled");
		case "enabled":
			return FORM_TAGS.has(el.tag) && !el.attrs.has("disabled");
		case "checked":
			return el.attrs.has("checked");
		case "indeterminate":
			return el.attrs.has("indeterminate");
		case "open":
			return el.attrs.has("open");
		case "placeholder-shown":
			return el.attrs.has("placeholder") && (el.attrs.get("value") ?? "") === "";
		case "has":
			for (const a of p.args ?? []) if (hasMatch(a, el)) return true;
			return false;
		case "read-only":
			return isReadOnly(el);
		case "read-write":
			return !isReadOnly(el);
		case "first-child":
			return el.index === 1;
		case "last-child":
			return el.index === el.count;
		case "only-child":
			return el.count === 1;
		case "nth-child":
			return p.nth !== undefined && matchesNth(p.nth, el.index);
		case "nth-last-child":
			return p.nth !== undefined && matchesNth(p.nth, el.count - el.index + 1);
		case "root":
			return el.root;
		case "not": {
			// Pseudo-classes inside :not() test the originating element, not el.pseudo (e.g. .step:not(:last-child)::after).
			const base = el.pseudo !== undefined ? { ...el, pseudo: undefined } : el;
			for (const a of p.args ?? []) if (matches(a, base)) return false;
			return true;
		}
		case "popover-open":
			// Hula has no showPopover(): a [popover] element is open while it has the open attribute.
			return el.attrs.has("popover") && el.attrs.has("open");
		case "is":
		case "where": {
			const base = el.pseudo !== undefined ? { ...el, pseudo: undefined } : el;
			for (const a of p.args ?? []) if (matches(a, base)) return true;
			return false;
		}
		case "user-invalid":
		case "invalid":
			return el.attrs.get("aria-invalid") === "true" || el.attrs.has("data-invalid");
		case "empty":
			return (el.kids?.().size() ?? 0) === 0;
	}
	// :nth-of-type and the rest are not supported yet: never match.
	return false;
}

function matchCompound(c: Compound, el: El): boolean {
	if (c.element !== el.pseudo) return false;
	if (c.tag !== undefined && c.tag !== el.tag) return false;
	if (c.id !== undefined && c.id !== el.id) return false;
	for (const cls of c.classes) if (!el.classes.has(cls)) return false;
	for (const a of c.attrs) if (!matchAttr(a, el)) return false;
	for (const p of c.pseudos) if (!matchPseudo(p, el)) return false;
	return true;
}

function matchFrom(sel: Complex, i: number, el: El): boolean {
	if (!matchCompound(sel.parts[i], el)) return false;
	if (i === sel.parts.size() - 1) return true;
	const combinator = sel.combinators[i];
	if (combinator === ">") return el.parent !== undefined && matchFrom(sel, i + 1, el.parent);
	if (combinator === " ") {
		let ancestor = el.parent;
		while (ancestor !== undefined) {
			if (matchFrom(sel, i + 1, ancestor)) return true;
			ancestor = ancestor.parent;
		}
		return false;
	}
	const before = el.before?.() ?? [];
	if (combinator === "+") return before[0] !== undefined && matchFrom(sel, i + 1, before[0]);
	if (combinator === "~") {
		for (const sibling of before) if (matchFrom(sel, i + 1, sibling)) return true;
	}
	return false;
}

function descendants(el: El, out: El[]) {
	for (const kid of el.kids?.() ?? []) {
		out.push(kid);
		descendants(kid, out);
	}
}

/** Whether `x` stands in relation `rel` to `anchor` (the element :has() is on). */
function related(x: El, anchor: El, rel: string): boolean {
	if (rel === ">") return x.parent === anchor;
	if (rel === " ") {
		let up = x.parent;
		while (up !== undefined) {
			if (up === anchor) return true;
			up = up.parent;
		}
		return false;
	}
	const after = anchor.after?.() ?? [];
	return rel === "+" ? after[0] === x : after.includes(x);
}

/** Like matchFrom, but the leftmost part must also relate to the :has() anchor. */
function matchAnchored(sel: Complex, i: number, el: El, anchor: El): boolean {
	if (!matchCompound(sel.parts[i], el)) return false;
	if (i === sel.parts.size() - 1) return related(el, anchor, sel.rel ?? " ");
	const combinator = sel.combinators[i];
	const further = (x: El | undefined) => x !== undefined && matchAnchored(sel, i + 1, x, anchor);
	if (combinator === ">") return further(el.parent);
	if (combinator === " ") {
		let up = el.parent;
		while (up !== undefined && up !== anchor.parent) {
			if (further(up)) return true;
			up = up.parent;
		}
		return false;
	}
	const before = el.before?.() ?? [];
	if (combinator === "+") return further(before[0]);
	for (const sibling of before) if (further(sibling)) return true;
	return false;
}

// shortcut: :has() sees the JSX an element was given (props), not state a child keeps itself (an uncontrolled
// checkbox's own checked state, hover); upgrade by reporting child state upward if a component needs it.
function hasMatch(sel: Complex, anchor: El): boolean {
	const candidates: El[] = [];
	const rel = sel.rel ?? " ";
	if (rel === " " || rel === ">") descendants(anchor, candidates);
	else {
		const after = anchor.after?.() ?? [];
		for (const sibling of rel === "+" ? (after[0] !== undefined ? [after[0]] : []) : after) {
			candidates.push(sibling);
			descendants(sibling, candidates);
		}
	}
	for (const x of candidates) if (matchAnchored(sel, 0, x, anchor)) return true;
	return false;
}

export function matches(sel: Complex, el: El): boolean {
	return matchFrom(sel, 0, el);
}
