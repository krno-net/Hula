// The cascade: finds the rules that match an element, orders them like a browser, resolves var(),
// expands shorthands and inherits from the parent.
import { evaluateMedia, parseInlineStyle, parseStylesheet, type Decl, type Keyframe, type ParseState, type Rule } from "./parse";
import { bucketKey, isRelational, matches, parseSelectorList, stateTargets, type Complex, type El } from "./selector";
import { parseColor, parseLength, parseNumber, splitTop, substituteVars } from "./values";

export interface Computed {
	/** A bounded list of matching author rules, only populated for Studio inspection. */
	matchedRules?: string;
	props: Map<string, string>;
	vars: Map<string, string>;
	/** Resolved font-size in pixels, the base for em units. */
	fontSize: number;
	/** Unique per computed style; children's cache keys include it, so a changed ancestor misses the cache. */
	id: number;
}

const CACHE_LIMIT = 12000;
const INLINE_CACHE_LIMIT = 1024;

function attrSignature(el: El): string {
	const cached = el.attrKey;
	if (cached !== undefined) return cached;
	const n = el.attrs.size();
	let sig = "";
	if (n === 1) {
		for (const [name, value] of el.attrs) sig = `${name}=${value}`;
	} else if (n > 1) {
		// Sort attribute keys once per element so Luau hash-table iteration order never causes spurious cache misses.
		const keys: string[] = [];
		for (const [name] of el.attrs) keys.push(name);
		keys.sort();
		for (let i = 0; i < n; i++) {
			const name = keys[i];
			sig = i === 0 ? `${name}=${el.attrs.get(name)}` : `${sig}\0${name}=${el.attrs.get(name)}`;
		}
	}
	el.attrKey = sig;
	return sig;
}

/** Everything selector matching and inheritance can see, as one string. */
function cacheKey(el: El, parent: Computed | undefined, style: string | undefined, starting: boolean): string {
	const flags =
		(el.hover ? 1 : 0) +
		(el.focus ? 2 : 0) +
		(el.focusVisible ? 4 : 0) +
		(el.active ? 8 : 0) +
		(el.root ? 16 : 0) +
		(starting ? 32 : 0);
	return `${parent?.id ?? 0}\0${el.tag}\0${el.id ?? ""}\0${el.pseudo ?? ""}\0${el.index}/${el.count}\0${style ?? ""}\0${flags}\0${attrSignature(el)}`;
}

interface Entry {
	selector: Complex;
	rule: Rule;
	origin: number; // 0 user agent, 1 author
}

const INHERITED = new Set([
	"color",
	"font-family",
	"font-size",
	"font-style",
	"font-weight",
	"letter-spacing",
	"line-height",
	"text-align",
	"text-transform",
	"visibility",
	"white-space",
	"cursor",
	"pointer-events",
	"list-style-type",
	"accent-color",
]);

const LIST_STYLE_TYPES = new Set([
	"none", "disc", "circle", "square", "decimal", "lower-alpha", "upper-alpha", "lower-roman", "upper-roman",
	"disclosure-open", "disclosure-closed",
]);

const ROOT_FONT_SIZE = 16;
const FONT_SIZE_KEYWORDS: Record<string, number> = {
	"xx-small": 9,
	"x-small": 10,
	small: 13,
	medium: 16,
	large: 18,
	"x-large": 24,
	"xx-large": 32,
};

const SIDES = ["top", "right", "bottom", "left"];

/** 1 to 4 values in CSS box order (top right bottom left). */
function boxValues(value: string): string[] {
	const v = splitTop(value, " ");
	const top = v[0];
	const right = v[1] ?? top;
	const bottom = v[2] ?? top;
	const left = v[3] ?? right;
	return [top, right, bottom, left];
}

const BORDER_STYLES = new Set(["none", "hidden", "solid", "dashed", "dotted", "double", "groove", "ridge", "inset", "outset"]);

/** Writes a declaration, splitting the shorthands Hula understands into their longhands. */
const LOGICAL_SIDES: Record<string, string> = { "block-start": "top", "block-end": "bottom", "inline-start": "left", "inline-end": "right" };
const LOGICAL_PROPS: Record<string, string> = {
	"margin-inline-start": "margin-left",
	"margin-inline-end": "margin-right",
	"margin-block-start": "margin-top",
	"margin-block-end": "margin-bottom",
	"padding-inline-start": "padding-left",
	"padding-inline-end": "padding-right",
	"padding-block-start": "padding-top",
	"padding-block-end": "padding-bottom",
	"inset-inline-start": "left",
	"inset-inline-end": "right",
	"inset-block-start": "top",
	"inset-block-end": "bottom",
	"border-inline-start-width": "border-left-width",
	"border-inline-start-color": "border-left-color",
	"border-inline-start-style": "border-left-style",
	"border-inline-end-width": "border-right-width",
	"border-inline-end-color": "border-right-color",
	"border-inline-end-style": "border-right-style",
};

function setProp(props: Map<string, string>, rawProp: string, value: string) {
	const prop = (LOGICAL_PROPS[rawProp] as string | undefined) ?? rawProp;
	switch (prop) {
		case "animation":
		case "transition":
			for (const part of ["property", "name", "duration", "timing-function", "delay", "iteration-count", "direction", "fill-mode"])
				props.delete(`${prop}-${part}`);
			props.set(prop, value);
			return;
		case "padding":
		case "margin":
		case "inset": {
			const v = boxValues(value);
			for (let i = 0; i < 4; i++) props.set(prop === "inset" ? SIDES[i] : `${prop}-${SIDES[i]}`, v[i]);
			return;
		}
		case "padding-inline":
		case "margin-inline": {
			const v = splitTop(value, " ");
			const base = prop.sub(1, -8);
			props.set(`${base}-left`, v[0]);
			props.set(`${base}-right`, v[1] ?? v[0]);
			return;
		}
		case "padding-block":
		case "margin-block": {
			const v = splitTop(value, " ");
			const base = prop.sub(1, -7);
			props.set(`${base}-top`, v[0]);
			props.set(`${base}-bottom`, v[1] ?? v[0]);
			return;
		}
		case "gap": {
			const v = splitTop(value, " ");
			props.set("row-gap", v[0]);
			props.set("column-gap", v[1] ?? v[0]);
			return;
		}
		case "border":
		case "border-top":
		case "border-right":
		case "border-bottom":
		case "border-left":
		case "border-block-start":
		case "border-block-end":
		case "border-inline-start":
		case "border-inline-end": {
			let width = "medium";
			let style = "none";
			let color = "currentcolor";
			for (const token of splitTop(value, " ")) {
				const t = token.lower();
				if (BORDER_STYLES.has(t)) style = t;
				else if (t === "thin" || t === "medium" || t === "thick" || parseLength(t, { em: 16, rem: 16 }) !== undefined)
					width = t;
				else color = token;
			}
			const side = prop === "border" ? undefined : (LOGICAL_SIDES[prop.sub(8)] ?? prop.sub(8));
			for (const s of side !== undefined ? [side] : SIDES) {
				props.set(`border-${s}-width`, width);
				props.set(`border-${s}-style`, style);
				props.set(`border-${s}-color`, color);
			}
			return;
		}
		case "border-width":
		case "border-style":
		case "border-color": {
			const v = boxValues(value);
			const part = prop.sub(8);
			for (let i = 0; i < 4; i++) props.set(`border-${SIDES[i]}-${part}`, v[i]);
			return;
		}
		case "border-radius": {
			const parts = splitTop(splitTop(value, "/")[0] ?? value, " ");
			const tl = parts[0] ?? value;
			const tr = parts[1] ?? tl;
			const br = parts[2] ?? tl;
			const bl = parts[3] ?? tr;
			props.set("border-top-left-radius", tl);
			props.set("border-top-right-radius", tr);
			props.set("border-bottom-right-radius", br);
			props.set("border-bottom-left-radius", bl);
			props.set(prop, tl);
			return;
		}
		case "background": {
			const low = value.lower();
			if (low.find("linear-gradient(", 1, true)[0] !== undefined) {
				props.set("background-image", value);
				return;
			}
			if (low.find("gradient(", 1, true)[0] !== undefined) return;
			props.delete("background-image");
			let color = "transparent";
			for (const token of splitTop(value, " ")) if (token.lower() === "currentcolor" || parseColor(token) !== undefined) color = token;
			props.set("background-color", color);
			return;
		}
		case "flex": {
			const v = splitTop(value.lower(), " ");
			if (v[0] === "none") {
				props.set("flex-grow", "0");
				props.set("flex-shrink", "0");
				props.set("flex-basis", "auto");
			} else if (v[0] === "auto") {
				props.set("flex-grow", "1");
				props.set("flex-shrink", "1");
				props.set("flex-basis", "auto");
			} else if (parseNumber(v[0]) !== undefined) {
				props.set("flex-grow", v[0]);
				if (v[1] !== undefined && parseNumber(v[1]) !== undefined) {
					props.set("flex-shrink", v[1]);
					props.set("flex-basis", v[2] ?? "0%");
				} else {
					props.set("flex-shrink", "1");
					props.set("flex-basis", v[1] ?? "0%");
				}
			} else {
				props.set("flex-basis", v[0]);
			}
			return;
		}
		case "overflow":
			props.set("overflow", splitTop(value, " ")[0]);
			return;
		case "list-style":
			for (const token of splitTop(value.lower(), " ")) if (LIST_STYLE_TYPES.has(token)) props.set("list-style-type", token);
			return;
		case "text-decoration":
			props.set("text-decoration-line", splitTop(value.lower(), " ")[0] ?? "none");
			return;
		case "place-items": {
			const v = splitTop(value.lower(), " ");
			props.set("align-items", v[0] ?? "normal");
			props.set("justify-items", v[1] ?? v[0] ?? "normal");
			return;
		}
		case "place-content": {
			const v = splitTop(value.lower(), " ");
			props.set("align-content", v[0] ?? "normal");
			props.set("justify-content", v[1] ?? v[0] ?? "normal");
			return;
		}
		case "font": {
			// Shorthand: [italic|oblique] [bold|100..900] <size>[/<line-height>] <family...>
			const tokens = splitTop(value, " ");
			let sizeIdx = -1;
			for (let i = 0; i < tokens.size(); i++) {
				const t = tokens[i].lower();
				if (t === "italic" || t === "oblique") props.set("font-style", "italic");
				else if (t === "bold" || t === "bolder" || (parseNumber(t) !== undefined && t.find("%a", 1)[0] === undefined))
					props.set("font-weight", t);
				else if (t.match("^%d")[0] !== undefined) {
					const slash = splitTop(tokens[i], "/");
					props.set("font-size", slash[0]);
					if (slash[1] !== undefined) props.set("line-height", slash[1]);
					sizeIdx = i;
					break;
				}
			}
			if (sizeIdx >= 0 && sizeIdx + 1 < tokens.size()) {
				const fam: string[] = [];
				for (let j = sizeIdx + 1; j < tokens.size(); j++) fam.push(tokens[j]);
				props.set("font-family", fam.join(" "));
			}
			return;
		}
	}
	props.set(prop, value);
}

function resolveFontSize(value: string | undefined, parentPx: number): number {
	if (value === undefined) return parentPx;
	const v = value.lower();
	const keyword = FONT_SIZE_KEYWORDS[v] as number | undefined;
	if (keyword !== undefined) return keyword;
	if (v === "smaller") return parentPx / 1.2;
	if (v === "larger") return parentPx * 1.2;
	const len = parseLength(v, { em: parentPx, rem: ROOT_FONT_SIZE });
	return len !== undefined ? len.px + len.pct * parentPx : parentPx;
}

/** Whether a set of tags, ids and classes names this element. */
function hasKeyOf(keys: ReadonlySet<string>, el: El): boolean {
	if (keys.has("*") || keys.has(el.tag)) return true;
	if (el.id !== undefined && keys.has("#" + el.id)) return true;
	for (const cls of el.classes) if (keys.has("." + cls)) return true;
	return false;
}

export class StyleEngine {
	inspectRules = false;
	private readonly buckets = new Map<string, Entry[]>();
	/** Per bucket, the rules that look at siblings or descendants (:has, + ~). Their result joins the cache key. */
	private readonly relational = new Map<string, Entry[]>();
	/** Bucket keys with a rule for ::before / ::after, so other elements skip computing them. */
	private readonly pseudoKeys = new Set<string>();
	/** Bucket keys with a rule for ::placeholder, so TextBoxes skip computing it when unused. */
	private readonly placeholderKeys = new Set<string>();
	/** Subjects of the rules that move something, in any state. */
	private readonly movingKeys = new Set<string>();
	/** Subjects of the rules that could move a relative box with top, right, bottom or left. */
	private readonly offsetKeys = new Set<string>();
	private readonly inlineCache = new Map<string, Decl[]>();
	private inlineCacheSize = 0;
	/** True once any sheet has an @starting-style rule. */
	hasStartingStyles = false;
	/** Per state (hover, active, focus): keys of compounds that test it. Other elements need not track it. */
	private readonly stateKeys = new Map<string, Set<string>>();
	/** Counters for the debug overlay: style lookups and how many the cache answered. */
	readonly stats = { lookups: 0, hits: 0 };
	private readonly cache = new Map<string, Computed>();
	private cacheSize = 0;
	private nextId = 0;
	private readonly state: ParseState;

	/** Sheets are applied in the order given; the user agent sheet sits below all of them. */
	constructor(userAgent: string, sheets: string[], viewport: Vector2, reducedMotion = false) {
		this.state = { layers: new Map(), order: 0, media: (q) => evaluateMedia(q, viewport, reducedMotion), keyframes: new Map() };
		this.load(userAgent, 0);
		for (const sheet of sheets) this.load(sheet, 1);
	}

	private load(css: string, origin: number) {
		const rules: Rule[] = [];
		parseStylesheet(css, this.state, rules);
		for (const rule of rules) {
			const selectors = parseSelectorList(rule.selector);
			if (selectors === undefined) continue; // invalid or unsupported selector: CSS drops the rule
			for (const selector of selectors) {
				const key = bucketKey(selector);
				let bucket = this.buckets.get(key);
				if (bucket === undefined) {
					bucket = [];
					this.buckets.set(key, bucket);
				}
				const entry = { selector, rule, origin };
				bucket.push(entry);
				if (isRelational(selector)) {
					let list = this.relational.get(key);
					if (list === undefined) {
						list = [];
						this.relational.set(key, list);
					}
					list.push(entry);
				}
				const pe = selector.parts[0].element;
				if (pe === "before" || pe === "after") this.pseudoKeys.add(key);
				else if (pe === "placeholder") this.placeholderKeys.add(key);
				if (rule.starting) this.hasStartingStyles = true;
				if (pe === undefined && rule.decls.some((d) => d.prop === "translate" || (d.prop === "transform" && d.value.find("translate", 1, true)[0] !== undefined)))
					this.movingKeys.add(key);
				const placed = rule.decls.find((d) => d.prop === "position")?.value;
				if (pe === undefined && key !== "*" && (placed === undefined || placed === "relative") && rule.decls.some((d) => SIDES.includes(d.prop))) this.offsetKeys.add(key);
				stateTargets(selector, (pseudo, stateKey) => {
					let keys = this.stateKeys.get(pseudo);
					if (keys === undefined) {
						keys = new Set();
						this.stateKeys.set(pseudo, keys);
					}
					keys.add(stateKey);
				});
			}
		}
	}

	/** Whether any rule could give this element a ::before or ::after box. */
	mayHavePseudo(el: El): boolean {
		return hasKeyOf(this.pseudoKeys, el);
	}

	/** Whether any rule styles this element's ::placeholder. */
	mayHavePlaceholder(el: El): boolean {
		return hasKeyOf(this.placeholderKeys, el);
	}

	/** Whether a rule could move this element now, or after a state, class or attribute change. */
	mayMove(el: El, relative: boolean): boolean {
		return hasKeyOf(this.movingKeys, el) || (relative && hasKeyOf(this.offsetKeys, el));
	}

	/** Whether any rule could react to this element's :hover, :active or focus ("hover" | "active" | "focus"). */
	tracksState(el: El, state: string): boolean {
		const keys = this.stateKeys.get(state);
		if (keys === undefined) return false;
		if (hasKeyOf(keys, el)) return true;
		for (const [name] of el.attrs) if (keys.has("[" + name + "]")) return true;
		return false;
	}

	/** The stops of an @keyframes rule, or undefined. */
	keyframes(name: string): Keyframe[] | undefined {
		return this.state.keyframes.get(name);
	}

	/** Which relational rules match this element, as 0s and 1s, so the cache tells those cases apart. */
	private relationalBits(el: El): string {
		if (this.relational.size() === 0 || el.pseudo !== undefined) return "";
		let bits = "";
		const scan = (key: string) => {
			const list = this.relational.get(key);
			if (list !== undefined) for (const e of list) bits += matches(e.selector, el) ? "1" : "0";
		};
		scan("*");
		scan(el.tag);
		if (el.id !== undefined) scan("#" + el.id);
		for (const cls of el.classes) scan("." + cls);
		return bits === "" ? "" : "|rel" + bits;
	}

	private matching(el: El, starting: boolean): Entry[] {
		const found: Entry[] = [];
		const scan = (key: string) => {
			const bucket = this.buckets.get(key);
			if (bucket !== undefined)
				for (const e of bucket) if ((starting || !e.rule.starting) && matches(e.selector, el)) found.push(e);
		};
		scan("*");
		scan(el.tag);
		if (el.id !== undefined) scan("#" + el.id);
		for (const cls of el.classes) scan("." + cls);
		found.sort((a, b) => {
			if (a.origin !== b.origin) return a.origin < b.origin;
			if (a.rule.layer !== b.rule.layer) return a.rule.layer < b.rule.layer;
			if (a.selector.specificity !== b.selector.specificity) return a.selector.specificity < b.selector.specificity;
			return a.rule.order < b.rule.order;
		});
		return found;
	}

	private inline(style: string | undefined): Decl[] {
		if (style === undefined || style === "") return [];
		let decls = this.inlineCache.get(style);
		if (decls === undefined) {
			decls = parseInlineStyle(style);
			// shortcut: the cache is dropped whole when full instead of evicting least-recently-used entries.
			if (this.inlineCacheSize >= INLINE_CACHE_LIMIT) {
				this.inlineCache.clear();
				this.inlineCacheSize = 0;
			}
			this.inlineCache.set(style, decls);
			this.inlineCacheSize++;
		}
		return decls;
	}

	/**
	 * Computes an element's style. `style` is its inline style attribute. `starting` adds @starting-style rules
	 * (the style an element enters from); `extra` declarations go last, as an animation's keyframe does.
	 */
	compute(el: El, parent: Computed | undefined, style?: string, starting = false, extra?: Decl[]): Computed {
		const key = extra === undefined ? cacheKey(el, parent, style, starting) + this.relationalBits(el) : undefined;
		this.stats.lookups++;
		if (key !== undefined) {
			const hit = this.cache.get(key);
			if (hit !== undefined) {
				this.stats.hits++;
				return hit;
			}
		}
		const result = this.computeUncached(el, parent, style, starting, extra);
		if (key !== undefined) {
			// shortcut: the cache is dropped whole when full instead of evicting least-recently-used entries.
			if (this.cacheSize >= CACHE_LIMIT) {
				this.cache.clear();
				this.cacheSize = 0;
			}
			this.cache.set(key, result);
			this.cacheSize++;
		}
		return result;
	}

	private computeUncached(el: El, parent: Computed | undefined, style: string | undefined, starting: boolean, extra?: Decl[]): Computed {
		// Cascade order: normal declarations by rule order, then inline, then !important ones.
		// shortcut: !important does not reverse layer order as the spec says; nothing in the shipped sheets relies on it.
		const ordered: Decl[] = [];
		const entries = this.matching(el, starting);
		const inline = this.inline(style);
		for (const e of entries) for (const d of e.rule.decls) if (!d.important) ordered.push(d);
		for (const d of inline) if (!d.important) ordered.push(d);
		if (extra !== undefined) for (const d of extra) ordered.push(d);
		for (const e of entries) for (const d of e.rule.decls) if (d.important) ordered.push(d);
		for (const d of inline) if (d.important) ordered.push(d);

		// Custom properties: own declarations resolve against each other and the parent's, then inherit as text.
		const ownVars = new Map<string, string>();
		for (const d of ordered) if (d.prop.sub(1, 2) === "--") ownVars.set(d.prop, d.value);
		let vars = parent?.vars ?? new Map<string, string>();
		if (ownVars.size() > 0) {
			const parentVars = vars;
			vars = table.clone(parentVars);
			const resolving = new Set<string>();
			const lookup = (name: string): string | undefined => {
				const raw = ownVars.get(name);
				if (raw === undefined || resolving.has(name)) return parentVars.get(name);
				resolving.add(name);
				const resolved = substituteVars(raw, lookup);
				resolving.delete(name);
				return resolved;
			};
			for (const [name] of ownVars) {
				const resolved = lookup(name);
				if (resolved !== undefined) vars.set(name, resolved);
				else vars.delete(name);
			}
		}

		const props = new Map<string, string>();
		const getVar = (name: string) => vars.get(name);
		for (const d of ordered) {
			if (d.prop.sub(1, 2) === "--") continue;
			const value = substituteVars(d.value, getVar);
			if (value === undefined) {
				props.delete(d.prop); // invalid at computed-value time: behaves as unset
				continue;
			}
			const keyword = value.lower();
			if (keyword === "inherit" || (keyword === "unset" && INHERITED.has(d.prop))) {
				const targetProp = d.prop === "background" ? "background-color" : d.prop;
				const inherited = parent?.props.get(targetProp);
				if (inherited !== undefined) props.set(targetProp, inherited);
				else props.delete(targetProp);
			} else if (keyword === "initial" || keyword === "unset" || keyword === "revert" || keyword === "revert-layer") {
				props.delete(d.prop);
			} else setProp(props, d.prop, value);
		}

		if (parent !== undefined) {
			for (const prop of INHERITED) {
				if (!props.has(prop)) {
					const inherited = parent.props.get(prop);
					if (inherited !== undefined) props.set(prop, inherited);
				}
			}
		}

		// font-size becomes absolute here so children's em units and inheritance use pixels.
		const fontSize = resolveFontSize(props.get("font-size"), parent?.fontSize ?? ROOT_FONT_SIZE);
		props.set("font-size", `${fontSize}px`);
		let matchedRules: string | undefined;
		if (this.inspectRules) {
			let summary = inline.size() > 0 ? "[inline]" : "";
			for (let i = entries.size() - 1; i >= 0; i--) {
				const entry = entries[i];
				if (entry.origin === 0) break;
				const selector = entry.rule.selector;
				if (selector.size() + summary.size() + 3 > 180) break;
				summary = summary === "" ? selector : selector + " | " + summary;
			}
			if (summary !== "") matchedRules = summary;
		}
		return { props, vars, fontSize, matchedRules, id: ++this.nextId };
	}
}
