// Build the Luau compatibility layer for one isolated host run.
import { Color3, Vector2, UDim, UDim2 } from "./datatypes";

// ---- Lua pattern -> JS RegExp translator (covers all patterns used in Hula's CSS engine) ----
function luaPatternToRegex(pat: string, global = false): { re: RegExp; anchored: boolean } {
	let anchored = false;
	let i = 0;
	if (pat[0] === "^") {
		anchored = true;
		i = 1;
	}
	let out = anchored ? "^" : "";
	let inClass = false;
	const classMap: Record<string, string> = {
		a: "A-Za-z",
		c: "\\x00-\\x1f\\x7f",
		d: "0-9",
		l: "a-z",
		p: "!-/:-@\\[-`{-~",
		s: "\\s",
		u: "A-Z",
		w: "A-Za-z0-9",
		x: "0-9A-Fa-f",
	};
	while (i < pat.length) {
		const ch = pat[i];
		if (ch === "%" && i + 1 < pat.length) {
			const nxt = pat[i + 1];
			i += 2;
			if (nxt === "b" && i + 1 < pat.length) {
				// %b() balanced parens (single-level approximation for transform functions)
				const open = pat[i];
				const close = pat[i + 1];
				i += 2;
				const eo = open.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				const ec = close.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				out += `${eo}[^${ec}]*${ec}`;
				continue;
			}
			const lower = nxt.toLowerCase();
			if (classMap[lower]) {
				const isUpper = nxt !== lower;
				if (inClass) {
					out += isUpper ? `^${classMap[lower]}` : classMap[lower];
				} else {
					out += isUpper ? `[^${classMap[lower]}]` : `[${classMap[lower]}]`;
				}
			} else {
				out += nxt.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
			}
		} else if (ch === "[" && !inClass) {
			inClass = true;
			out += "[";
			i++;
			if (pat[i] === "^") {
				out += "^";
				i++;
			}
		} else if (ch === "]" && inClass) {
			inClass = false;
			out += "]";
			i++;
		} else if (!inClass && ch === "-" && i > 0 && pat[i - 1] !== "[" && pat[i - 1] !== "^") {
			// Lua lazy quantifier `-` (0 or more, non-greedy)
			out += "*?";
			i++;
		} else if (!inClass && ch === "$" && i === pat.length - 1) {
			out += "$";
			i++;
		} else if (!inClass && (ch === "(" || ch === ")" || ch === "*" || ch === "+" || ch === "?" || ch === ".")) {
			out += ch;
			i++;
		} else if (inClass && ch === "-") {
			const isRange = i > 0 && pat[i - 1] !== "[" && pat[i - 1] !== "^" && i + 1 < pat.length && pat[i + 1] !== "]";
			out += isRange ? "-" : "\\-";
			i++;
		} else {
			out += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			i++;
		}
	}
	return { re: new RegExp(out, global ? "gs" : "s"), anchored };
}

export function luauBindings() {
	const strings: Record<string, unknown> = {};
	const arrays: Record<string, unknown> = {};
	const globals: Record<string, unknown> = {};
	const cacheLimit = 1024;
	let cached = 0;
	const regexCache = new Map<string, { re: RegExp; anchored: boolean }>();
	function getRegex(pat: string, global = false) {
		const key = (global ? "g:" : "s:") + pat;
		let hit = regexCache.get(key);
		if (!hit) {
			hit = luaPatternToRegex(pat, global);
			if (cached === cacheLimit) {
				regexCache.clear();
				cached = 0;
			}
			regexCache.set(key, hit);
			cached++;
		}
		return hit;
	}

	// ---- String prototype Luau methods ----
	strings.size = function (this: string) {
		return this.length;
	};
	strings.lower = function (this: string) {
		return this.toLowerCase();
	};
	strings.upper = function (this: string) {
		return this.toUpperCase();
	};
	strings.sub = function (this: string, i: number, j?: number) {
		const len = this.length;
		const start = i < 0 ? Math.max(len + i, 0) : Math.max(i - 1, 0);
		const end = j === undefined ? len : j < 0 ? len + j + 1 : j;
		if (end < start) return "";
		return this.slice(start, end);
	};
	strings.find = function (this: string, pattern: string, init = 1, plain = false) {
		const start = init < 0 ? Math.max(this.length + init, 0) : Math.max(init - 1, 0);
		if (plain) {
			const idx = this.indexOf(pattern, start);
			return idx === -1 ? [undefined, undefined] : [idx + 1, idx + pattern.length];
		}
		const { re } = getRegex(pattern, false);
		const slice = this.slice(start);
		const m = re.exec(slice);
		if (!m) return [undefined, undefined];
		return [start + m.index + 1, start + m.index + m[0].length, ...m.slice(1)];
	};
	strings.match = function (this: string, pattern: string, init = 1) {
		const start = init < 0 ? Math.max(this.length + init, 0) : Math.max(init - 1, 0);
		const { re } = getRegex(pattern, false);
		const slice = this.slice(start);
		const m = re.exec(slice);
		if (!m) return [undefined];
		return m.length > 1 ? m.slice(1) : [m[0]];
	};
	strings.gmatch = function (this: string, pattern: string) {
		const { re } = getRegex(pattern, true);
		re.lastIndex = 0;
		const results: string[][] = [];
		let m: RegExpExecArray | null;
		while ((m = re.exec(this)) !== null) {
			if (m[0].length === 0) {
				re.lastIndex++;
				continue;
			}
			results.push(m.length > 1 ? m.slice(1) : [m[0]]);
		}
		return results;
	};
	strings.byte = function (this: string, i = 1) {
		const code = this.charCodeAt(i - 1);
		return [Number.isNaN(code) ? undefined : code];
	};
	strings.gsub = function (this: string, pattern: string, repl: string | ((...args: string[]) => string | undefined)) {
		const { re } = getRegex(pattern, true);
		let count = 0;
		if (typeof repl === "function") {
			const out = this.replace(re, (...args) => {
				count++;
				const full = args[0] as string;
				const groups = args.slice(1, -2) as string[];
				const res = groups.length > 0 ? repl(...groups) : repl(full);
				return res !== undefined ? res : full;
			});
			return [out, count];
		}
		const jsRepl = repl.replace(/%([0-9%])/g, (_, d) => (d === "%" ? "$$" : d === "0" ? "$&" : `$${d}`));
		const out = this.replace(re, (...args) => {
			count++;
			const full = args[0] as string;
			const groups = args.slice(1, -2) as string[];
			return jsRepl.replace(/\$([$&0-9])/g, (__, tok) => {
				if (tok === "$") return "$";
				if (tok === "&") return full;
				return groups[Number(tok) - 1] ?? "";
			});
		});
		return [out, count];
	};

	// ---- Array / Set / Map Luau methods ----
	arrays.size = function (this: unknown[]) {
		return this.length;
	};
	const origSort = Array.prototype.sort;
	arrays.sort = function (
		this: unknown[],
		cmp?: (a: unknown, b: unknown) => boolean | number,
	) {
		if (!cmp) return origSort.call(this);
		return origSort.call(this, (a, b) => {
			const r = cmp(a, b);
			if (typeof r === "boolean") return r ? -1 : cmp(b, a) ? 1 : 0;
			return r;
		});
	};
	globals.math = {
		min: Math.min,
		max: Math.max,
		abs: Math.abs,
		floor: Math.floor,
		ceil: Math.ceil,
		round: Math.round,
		pow: Math.pow,
		cos: Math.cos,
		sin: Math.sin,
		rad: (d: number) => (d * Math.PI) / 180,
		deg: (r: number) => (r * 180) / Math.PI,
		clamp: (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi),
		huge: Infinity,
	};
	globals.table = {
		clone: <T>(x: T): T => {
			if (x instanceof Map) return new Map(x) as unknown as T;
			if (x instanceof Set) return new Set(x) as unknown as T;
			if (Array.isArray(x)) return [...x] as unknown as T;
			return { ...(x as Record<string, unknown>) } as unknown as T;
		},
	};
	globals.tonumber = (v: unknown, base?: number): number | undefined => {
		if (typeof v === "number") return Number.isNaN(v) ? undefined : v;
		if (typeof v !== "string") return undefined;
		const s = v.trim();
		if (s === "") return undefined;
		const n = base !== undefined ? parseInt(s, base) : Number(s);
		return Number.isNaN(n) ? undefined : n;
	};
	globals.tostring = (v: unknown) => String(v);
	globals.$tuple = (...args: unknown[]) => args;
	globals.typeIs = (v: unknown, t: string) => typeof v === t;
	globals.pairs = (obj: Record<string, unknown>) => Object.entries(obj);
	globals.os = { clock: () => performance.now() / 1000 };

	Object.assign(globals, { Color3, Vector2, UDim, UDim2 });
	return { strings, arrays, globals };
}
