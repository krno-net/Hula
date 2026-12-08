// CSS value helpers: splitting, var() substitution, lengths with calc(), and colors.

/** Splits on a separator ("," or whitespace when sep is " ") outside parentheses and quotes. */
export function splitTop(s: string, sep: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let quote: string | undefined;
	let start = 1;
	const n = s.size();
	for (let i = 1; i <= n; i++) {
		const ch = s.sub(i, i);
		if (quote !== undefined) {
			if (ch === quote) quote = undefined;
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
		else if (depth === 0 && (sep === " " ? ch.match("^%s$")[0] !== undefined : ch === sep)) {
			const part = trim(s.sub(start, i - 1));
			if (part !== "") out.push(part);
			start = i + 1;
		}
	}
	const last = trim(s.sub(start));
	if (last !== "") out.push(last);
	return out;
}

export function trim(s: string): string {
	return s.match("^%s*(.-)%s*$")[0] as string;
}

/** Index of the ")" closing the "(" at `open`, or undefined. */
export function closingParen(s: string, open: number): number | undefined {
	let depth = 0;
	for (let i = open; i <= s.size(); i++) {
		const ch = s.sub(i, i);
		if (ch === "(") depth++;
		else if (ch === ")") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return undefined;
}

/**
 * Replaces var(--name, fallback) using `lookup`. Returns undefined when a variable has no value and no fallback,
 * which CSS treats as "invalid at computed-value time".
 */
export function substituteVars(value: string, lookup: (name: string) => string | undefined, depth = 0): string | undefined {
	if (depth > 32) return undefined; // cycle guard
	let out = value;
	for (;;) {
		const [start] = out.find("var(", 1, true);
		if (start === undefined) return out;
		const close = closingParen(out, start + 3);
		if (close === undefined) return undefined;
		const args = out.sub(start + 4, close - 1);
		const [comma] = findTopComma(args);
		const name = trim(comma !== undefined ? args.sub(1, comma - 1) : args);
		const fallback = comma !== undefined ? trim(args.sub(comma + 1)) : undefined;
		let replacement = lookup(name);
		if (replacement === undefined && fallback !== undefined) replacement = substituteVars(fallback, lookup, depth + 1);
		if (replacement === undefined) return undefined;
		out = out.sub(1, start - 1) + replacement + out.sub(close + 1);
	}
}

function findTopComma(s: string): LuaTuple<[number | undefined]> {
	let depth = 0;
	for (let i = 1; i <= s.size(); i++) {
		const ch = s.sub(i, i);
		if (ch === "(") depth++;
		else if (ch === ")") depth--;
		else if (ch === "," && depth === 0) return $tuple(i);
	}
	return $tuple(undefined);
}

// ---------------------------------------------------------------- lengths

/** A resolved length: absolute pixels plus a fraction of the containing size (from %). */
export interface Len {
	px: number;
	pct: number;
}

export interface LenContext {
	em: number;
	rem: number;
	vw?: number;
	vh?: number;
}

interface CalcValue {
	px: number;
	pct: number;
	num: number;
	plain: boolean; // a bare number, only valid as a multiplier or divisor
}

function unitValue(n: number, unit: string, ctx: LenContext): CalcValue | undefined {
	const vw = ctx.vw ?? 1280;
	const vh = ctx.vh ?? 720;
	switch (unit) {
		case "":
			return { px: 0, pct: 0, num: n, plain: true };
		case "px":
			return { px: n, pct: 0, num: 0, plain: false };
		case "rem":
			return { px: n * ctx.rem, pct: 0, num: 0, plain: false };
		case "em":
			return { px: n * ctx.em, pct: 0, num: 0, plain: false };
		case "%":
			return { px: 0, pct: n / 100, num: 0, plain: false };
		case "pt":
			return { px: (n * 4) / 3, pct: 0, num: 0, plain: false };
		case "vw":
		case "dvw":
		case "svw":
		case "lvw":
			return { px: (n / 100) * vw, pct: 0, num: 0, plain: false };
		case "vh":
		case "dvh":
		case "svh":
		case "lvh":
			return { px: (n / 100) * vh, pct: 0, num: 0, plain: false };
		case "vmin":
			return { px: (n / 100) * math.min(vw, vh), pct: 0, num: 0, plain: false };
		case "vmax":
			return { px: (n / 100) * math.max(vw, vh), pct: 0, num: 0, plain: false };
	}
	return undefined;
}

/** Tokenizes and evaluates a calc() body with + - * / and parentheses. */
function evalCalc(src: string, ctx: LenContext): CalcValue | undefined {
	const tokens: string[] = [];
	let i = 1;
	const n = src.size();
	while (i <= n) {
		const ch = src.sub(i, i);
		if (ch.match("^%s$")[0] !== undefined) {
			i++;
			continue;
		}
		const prev = tokens[tokens.size() - 1];
		const expectsOperand = prev === undefined || prev === "(" || prev === "+" || prev === "-" || prev === "*" || prev === "/";
		const [num] = src.match("^%-?%d*%.?%d+[%a%%]*", i);
		if (num !== undefined && (expectsOperand || ch !== "-")) {
			tokens.push(num as string);
			i += (num as string).size();
		} else if (ch === "(" || ch === ")" || ch === "+" || ch === "-" || ch === "*" || ch === "/") {
			tokens.push(ch);
			i++;
		} else {
			const [ident] = src.match("^[%a%-]+%(", i);
			if (ident === undefined) return undefined; // nested calc( or min( etc.
			if (ident !== "calc(") return undefined;
			tokens.push("(");
			i += (ident as string).size();
		}
	}

	let p = 0;
	const parseExpr = (): CalcValue | undefined => {
		let left = parseTerm();
		while (left !== undefined && (tokens[p] === "+" || tokens[p] === "-")) {
			const op = tokens[p++];
			const right = parseTerm();
			if (right === undefined || right.plain !== left.plain) return undefined;
			const s = op === "+" ? 1 : -1;
			left = { px: left.px + s * right.px, pct: left.pct + s * right.pct, num: left.num + s * right.num, plain: left.plain };
		}
		return left;
	};
	const parseTerm = (): CalcValue | undefined => {
		let left = parseFactor();
		while (left !== undefined && (tokens[p] === "*" || tokens[p] === "/")) {
			const op = tokens[p++];
			const right = parseFactor();
			if (right === undefined) return undefined;
			if (op === "*") {
				if (!left.plain && !right.plain) return undefined;
				const [k, v] = left.plain ? [left.num, right] : [right.num, left];
				left = { px: v.px * k, pct: v.pct * k, num: v.num * k, plain: v.plain };
			} else {
				if (!right.plain || right.num === 0) return undefined;
				left = { px: left.px / right.num, pct: left.pct / right.num, num: left.num / right.num, plain: left.plain };
			}
		}
		return left;
	};
	const parseFactor = (): CalcValue | undefined => {
		const t = tokens[p++];
		if (t === undefined) return undefined;
		if (t === "(") {
			const v = parseExpr();
			if (tokens[p++] !== ")") return undefined;
			return v;
		}
		const [numText, unit] = t.match("^(%-?%d*%.?%d+)([%a%%]*)$") as LuaTuple<[string?, string?]>;
		if (numText === undefined) return undefined;
		return unitValue(tonumber(numText)!, (unit ?? "").lower(), ctx);
	};

	const result = parseExpr();
	return p === tokens.size() ? result : undefined;
}

const LENGTH_CACHE_LIMIT = 2048;
const lengthCache = new Map<string, Len | false>();
let lengthCacheSize = 0;

/** Parses a length or percentage ("1.5rem", "50%", "calc(100% - 4px)"). Returns undefined for keywords like auto. */
export function parseLength(value: string, ctx: LenContext): Len | undefined {
	if (value === "0") return { px: 0, pct: 0 };
	const vw = ctx.vw ?? 1280;
	const vh = ctx.vh ?? 720;
	// Fast cache key: only include viewport when the string contains "v" (vw/vh/dvh/vmin/vmax).
	const hasVp = value.find("v", 1, true)[0] !== undefined || value.find("V", 1, true)[0] !== undefined;
	const hasEm = value.find("e", 1, true)[0] !== undefined || value.find("E", 1, true)[0] !== undefined;
	const key = hasVp
		? `${value}|${ctx.em}|${ctx.rem}|${vw}|${vh}`
		: hasEm
			? `${value}|${ctx.em}|${ctx.rem}`
			: value;
	const cached = lengthCache.get(key);
	if (cached !== undefined) return cached === false ? undefined : cached;

	const v = trim(value).lower();
	let out: Len | undefined;
	if (v === "0") {
		out = { px: 0, pct: 0 };
	} else if (v.sub(1, 5) !== "calc(") {
		// Fast path for single-token lengths ("12px", "0.5rem", "100%"), skipping evalCalc tokenizer.
		const [numText, unit] = v.match("^(%-?%d*%.?%d+)([%a%%]+)$") as LuaTuple<[string?, string?]>;
		if (numText !== undefined && unit !== undefined) {
			const u = unitValue(tonumber(numText)!, unit, ctx);
			if (u !== undefined && !u.plain) out = { px: u.px, pct: u.pct };
		}
	}
	if (out === undefined && v !== "0") {
		const r = v.sub(1, 5) === "calc(" ? evalCalc(v.sub(5), ctx) : evalCalc(v, ctx);
		if (r !== undefined && !r.plain) out = { px: r.px, pct: r.pct };
	}

	if (lengthCacheSize >= LENGTH_CACHE_LIMIT) {
		lengthCache.clear();
		lengthCacheSize = 0;
	}
	lengthCache.set(key, out ?? false);
	lengthCacheSize++;
	return out;
}

/** Parses a bare number ("1.25") or undefined. */
export function parseNumber(value: string): number | undefined {
	const v = trim(value);
	const [m] = v.match("^%-?%d*%.?%d+$");
	return m !== undefined ? tonumber(m) : undefined;
}

// ---------------------------------------------------------------- colors

/** [color, alpha 0..1] */
export type Rgba = [Color3, number];

const NAMED: Record<string, [number, number, number]> = {
	white: [255, 255, 255],
	black: [0, 0, 0],
	red: [255, 0, 0],
	green: [0, 128, 0],
	blue: [0, 0, 255],
	gray: [128, 128, 128],
	grey: [128, 128, 128],
	silver: [192, 192, 192],
	orange: [255, 165, 0],
	yellow: [255, 255, 0],
	purple: [128, 0, 128],
};

function clamp01(x: number) {
	return math.clamp(x, 0, 1);
}

function component(token: string | undefined, percentOf: number): number | undefined {
	if (token === undefined) return undefined;
	if (token === "none") return 0;
	const [n, unit] = token.match("^(%-?%d*%.?%d+)([%a%%]*)$") as LuaTuple<[string?, string?]>;
	if (n === undefined) return undefined;
	const x = tonumber(n)!;
	if (unit === "%") return (x / 100) * percentOf;
	if (unit === "deg" || unit === "") return x;
	if (unit === "turn") return x * 360;
	if (unit === "rad") return math.deg(x);
	return undefined;
}

function alphaOf(token: string | undefined): number {
	if (token === undefined) return 1;
	return clamp01(component(token, 1) ?? 1);
}

function linearToSrgb(x: number) {
	return x <= 0.0031308 ? 12.92 * x : 1.055 * math.pow(x, 1 / 2.4) - 0.055;
}

/** OKLCH to sRGB, using Björn Ottosson's OKLab matrices. */
function oklch(l: number, c: number, hDeg: number): Color3 {
	const h = math.rad(hDeg);
	const a = c * math.cos(h);
	const b = c * math.sin(h);
	const l_ = math.pow(l + 0.3963377774 * a + 0.2158037573 * b, 3);
	const m_ = math.pow(l - 0.1055613458 * a - 0.0638541728 * b, 3);
	const s_ = math.pow(l - 0.0894841775 * a - 1.291485548 * b, 3);
	return new Color3(
		clamp01(linearToSrgb(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_)),
		clamp01(linearToSrgb(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_)),
		clamp01(linearToSrgb(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_)),
	);
}

function hsl(h: number, s: number, l: number): Color3 {
	const k = (n: number) => (n + h / 30) % 12;
	const a = s * math.min(l, 1 - l);
	const f = (n: number) => l - a * math.max(-1, math.min(k(n) - 3, 9 - k(n), 1));
	return new Color3(clamp01(f(0)), clamp01(f(8)), clamp01(f(4)));
}

/** Splits "a b c / d" or "a, b, c, d" into [components, alpha token]. */
function colorArgs(inner: string): LuaTuple<[string[], string | undefined]> {
	const [slash] = inner.find("/", 1, true);
	const main = slash !== undefined ? inner.sub(1, slash - 1) : inner;
	const parts = splitTop(main.gsub(",", " ")[0], " ");
	let alpha = slash !== undefined ? trim(inner.sub(slash + 1)) : undefined;
	if (alpha === undefined && parts.size() === 4) alpha = parts.pop();
	return $tuple(parts, alpha);
}

const COLOR_CACHE_LIMIT = 1024;
const colorCache = new Map<string, Rgba | false>();
let colorCacheSize = 0;

export function parseColor(value: string, currentColor?: Rgba): Rgba | undefined {
	const v = trim(value).lower();
	if (v === "currentcolor") return currentColor;
	const cacheable = v.find("currentcolor", 1, true)[0] === undefined;
	if (cacheable) {
		const hit = colorCache.get(v);
		if (hit !== undefined) return hit === false ? undefined : hit;
	}
	const parsed = parseColorUncached(v, currentColor);
	if (cacheable) {
		if (colorCacheSize >= COLOR_CACHE_LIMIT) {
			colorCache.clear();
			colorCacheSize = 0;
		}
		colorCache.set(v, parsed ?? false);
		colorCacheSize++;
	}
	return parsed;
}

function parseColorUncached(v: string, currentColor?: Rgba): Rgba | undefined {
	if (v === "transparent") return [new Color3(), 0];
	const named = NAMED[v] as [number, number, number] | undefined;
	if (named !== undefined) return [Color3.fromRGB(named[0], named[1], named[2]), 1];

	if (v.sub(1, 1) === "#") {
		let hex = v.sub(2);
		if (hex.size() === 3 || hex.size() === 4) hex = hex.gsub(".", "%0%0")[0];
		if ((hex.size() !== 6 && hex.size() !== 8) || hex.match("^%x+$")[0] === undefined) return undefined;
		const byte = (i: number) => tonumber(hex.sub(i, i + 1), 16)!;
		return [Color3.fromRGB(byte(1), byte(3), byte(5)), hex.size() === 8 ? byte(7) / 255 : 1];
	}

	const [fn, inner] = v.match("^([%a%-]+)%((.*)%)$") as LuaTuple<[string?, string?]>;
	if (fn === undefined || inner === undefined) return undefined;
	if (inner.sub(1, 5) === "from ") {
		// CSS relative color alpha form used by shadcn focus rings: oklch(from var(--ring) l c h / 0.2)
		const [baseExpr, alphaExpr] = inner.match("^from%s+(.-)%s+[%a%d%.%%%s]+/%s*(.+)$") as LuaTuple<[string?, string?]>;
		if (baseExpr !== undefined && alphaExpr !== undefined) {
			const base = parseColor(trim(baseExpr), currentColor);
			if (base !== undefined) return [base[0], alphaOf(trim(alphaExpr))];
		}
		return undefined;
	}

	if (fn === "color-mix") {
		// shortcut: mixes in sRGB whatever space is named; upgrade to OKLab if colors look off.
		const args = splitTop(inner, ",");
		if (args.size() !== 3) return undefined;
		const side = (s: string): LuaTuple<[Rgba | undefined, number | undefined]> => {
			const [pct] = s.match("(%d*%.?%d+)%%%s*$");
			const colorText = pct !== undefined ? s.gsub("%s*%d*%.?%d+%%%s*$", "")[0] : s;
			return $tuple(parseColor(colorText, currentColor), pct !== undefined ? tonumber(pct)! / 100 : undefined);
		};
		const [c1, p1] = side(args[1]);
		const [c2, p2] = side(args[2]);
		if (c1 === undefined || c2 === undefined) return undefined;
		const w1 = p1 ?? (p2 !== undefined ? 1 - p2 : 0.5);
		return [c2[0].Lerp(c1[0], w1), c1[1] * w1 + c2[1] * (1 - w1)];
	}

	const [parts, alphaToken] = colorArgs(inner);
	if (parts.size() < 3) return undefined;
	if (fn === "rgb" || fn === "rgba") {
		const r = component(parts[0], 255);
		const g = component(parts[1], 255);
		const b = component(parts[2], 255);
		if (r === undefined || g === undefined || b === undefined) return undefined;
		return [Color3.fromRGB(math.clamp(r, 0, 255), math.clamp(g, 0, 255), math.clamp(b, 0, 255)), alphaOf(alphaToken)];
	}
	if (fn === "hsl" || fn === "hsla") {
		const h = component(parts[0], 360);
		const s = component(parts[1], 1);
		const l = component(parts[2], 1);
		if (h === undefined || s === undefined || l === undefined) return undefined;
		return [hsl(h % 360, clamp01(s), clamp01(l)), alphaOf(alphaToken)];
	}
	if (fn === "oklch") {
		const l = component(parts[0], 1);
		const c = component(parts[1], 0.4);
		const h = component(parts[2], 360);
		if (l === undefined || c === undefined || h === undefined) return undefined;
		return [oklch(l, c, h), alphaOf(alphaToken)];
	}
	return undefined;
}
