// Roblox-specific extensions for a disposable Luau host.
import { installBindings } from "./bindings";
import {
	EnumItem, Enum, Color3, Vector2, Vector3, UDim, UDim2, TweenInfo, Rect, ColorSequenceKeypoint,
	ColorSequence, NumberSequenceKeypoint, NumberSequence, Font, MockCFrame,
} from "./datatypes";
import { task } from "./scheduler";
import { RaycastParams, Instance, createRobloxInstance } from "./instances";
import { userGameSettings, game } from "./services";

function formatPrintf(fmt: string, args: unknown[]): string {
	let argIdx = 0;
	let out = "";
	let i = 0;
	while (i < fmt.length) {
		if (fmt[i] !== "%") {
			out += fmt[i++];
			continue;
		}
		if (fmt[i + 1] === "%") {
			out += "%";
			i += 2;
			continue;
		}
		const start = i;
		i++; // skip '%'
		let leftAlign = false;
		let forceSign = false;
		let spaceSign = false;
		let zeroPad = false;
		let altForm = false;
		while (i < fmt.length) {
			const c = fmt[i];
			if (c === "-") leftAlign = true;
			else if (c === "+") forceSign = true;
			else if (c === " ") spaceSign = true;
			else if (c === "0") zeroPad = true;
			else if (c === "#") altForm = true;
			else break;
			i++;
		}
		let widthStr = "";
		while (i < fmt.length && fmt[i] >= "0" && fmt[i] <= "9") widthStr += fmt[i++];
		const width = widthStr.length > 0 ? parseInt(widthStr, 10) : 0;

		let precision = -1;
		if (fmt[i] === ".") {
			i++;
			let precStr = "";
			while (i < fmt.length && fmt[i] >= "0" && fmt[i] <= "9") precStr += fmt[i++];
			precision = precStr.length > 0 ? parseInt(precStr, 10) : 0;
		}

		const spec = fmt[i++];
		if (!spec) {
			out += fmt.slice(start);
			break;
		}

		const raw = args[argIdx++];
		let str = "";
		let sign = "";

		switch (spec) {
			case "d":
			case "i": {
				const n = Math.trunc(Number(raw ?? 0));
				if (n < 0) {
					sign = "-";
					str = String(Math.abs(n));
				} else {
					if (forceSign) sign = "+";
					else if (spaceSign) sign = " ";
					str = String(n);
				}
				if (precision > str.length) str = str.padStart(precision, "0");
				break;
			}
			case "u": {
				const n = Math.trunc(Number(raw ?? 0)) >>> 0;
				str = String(n);
				if (precision > str.length) str = str.padStart(precision, "0");
				break;
			}
			case "x":
			case "X": {
				const n = Math.trunc(Number(raw ?? 0)) >>> 0;
				str = n.toString(16);
				if (spec === "X") str = str.toUpperCase();
				if (precision > str.length) str = str.padStart(precision, "0");
				if (altForm && n !== 0) sign = spec === "X" ? "0X" : "0x";
				break;
			}
			case "o": {
				const n = Math.trunc(Number(raw ?? 0)) >>> 0;
				str = n.toString(8);
				if (altForm && !str.startsWith("0")) str = "0" + str;
				if (precision > str.length) str = str.padStart(precision, "0");
				break;
			}
			case "f":
			case "F": {
				const n = Number(raw ?? 0);
				const prec = precision >= 0 ? precision : 6;
				if (n < 0) {
					sign = "-";
					str = Math.abs(n).toFixed(prec);
				} else {
					if (forceSign) sign = "+";
					else if (spaceSign) sign = " ";
					str = n.toFixed(prec);
				}
				break;
			}
			case "e":
			case "E": {
				const n = Number(raw ?? 0);
				const prec = precision >= 0 ? precision : 6;
				if (n < 0) {
					sign = "-";
					str = Math.abs(n).toExponential(prec);
				} else {
					if (forceSign) sign = "+";
					else if (spaceSign) sign = " ";
					str = n.toExponential(prec);
				}
				if (spec === "E") str = str.toUpperCase();
				break;
			}
			case "g":
			case "G": {
				const n = Number(raw ?? 0);
				const prec = precision >= 0 ? Math.max(precision, 1) : 6;
				if (n < 0) {
					sign = "-";
					str = Number(Math.abs(n).toPrecision(prec)).toString();
				} else {
					if (forceSign) sign = "+";
					else if (spaceSign) sign = " ";
					str = Number(n.toPrecision(prec)).toString();
				}
				if (spec === "G") str = str.toUpperCase();
				break;
			}
			case "c": {
				str = String.fromCharCode(Number(raw ?? 0));
				break;
			}
			case "q": {
				str = JSON.stringify(String(raw ?? ""));
				break;
			}
			case "s":
			default: {
				str = String(raw ?? "");
				if (precision >= 0 && str.length > precision) str = str.slice(0, precision);
				break;
			}
		}

		const fullLen = sign.length + str.length;
		if (width > fullLen) {
			const padCount = width - fullLen;
			if (leftAlign) {
				out += sign + str + " ".repeat(padCount);
			} else if (zeroPad && precision < 0 && "diuxXofFeEgG".includes(spec)) {
				out += sign + "0".repeat(padCount) + str;
			} else {
				out += " ".repeat(padCount) + sign + str;
			}
		} else {
			out += sign + str;
		}
	}
	return out;
}

interface LuaDateTable {
	year: number;
	month: number;
	day: number;
	wday: number;
	yday: number;
	hour: number;
	min: number;
	sec: number;
	isdst: boolean;
}

function toLuaDateTable(d: Date, utc: boolean): LuaDateTable {
	const year = utc ? d.getUTCFullYear() : d.getFullYear();
	const month = (utc ? d.getUTCMonth() : d.getMonth()) + 1;
	const day = utc ? d.getUTCDate() : d.getDate();
	const wday = (utc ? d.getUTCDay() : d.getDay()) + 1; // Lua: 1 = Sunday
	const startOfYear = utc ? Date.UTC(year, 0, 1) : new Date(year, 0, 1).getTime();
	const current = utc ? Date.UTC(year, month - 1, day) : new Date(year, month - 1, day).getTime();
	const yday = Math.floor((current - startOfYear) / 86400000) + 1;
	return {
		year,
		month,
		day,
		wday,
		yday,
		hour: utc ? d.getUTCHours() : d.getHours(),
		min: utc ? d.getUTCMinutes() : d.getMinutes(),
		sec: utc ? d.getUTCSeconds() : d.getSeconds(),
		isdst: false,
	};
}

export function installRobloxBindings() {
	return installBindings(({ strings: sp, arrays: ap, globals: g }) => {
		sp.format = function (this: string, ...args: unknown[]) {
			return formatPrintf(this, args);
		};

		// roblox-ts represents JSX rest arguments as one-based Luau tables.
		if (typeof ap.get !== "function") {
			ap.get = function (this: unknown[], key: number) {
				return this[key - 1];
			};
		}
		ap.remove = function (this: unknown[], index?: number) {
			if (this.length === 0) return undefined;
			if (index === undefined) return this.pop();
			if (index < 0 || index >= this.length) return undefined;
			return this.splice(index, 1)[0];
		};
		ap.clear = function (this: unknown[]) {
			this.length = 0;
		};
		ap.move = function (this: unknown[], srcStart: number, srcEnd: number, dstStart: number, dst?: unknown[]) {
			const target = dst ?? this;
			const slice = this.slice(srcStart, srcEnd + 1);
			for (let i = 0; i < slice.length; i++) {
				target[dstStart + i] = slice[i];
			}
			return target;
		};
		ap.isEmpty = function (this: unknown[]) {
			return this.length === 0;
		};

		// Extended math
		g.math = {
			...(g.math as Record<string, unknown>),
			sqrt: Math.sqrt,
			log: Math.log,
			log10: Math.log10,
			exp: Math.exp,
			atan2: Math.atan2,
			atan: Math.atan,
			asin: Math.asin,
			acos: Math.acos,
			tan: Math.tan,
			pi: Math.PI,
			sign: Math.sign,
			random: (m?: number, n?: number) => {
				if (m === undefined) return Math.random();
				if (n === undefined) return Math.floor(Math.random() * m) + 1;
				return Math.floor(Math.random() * (n - m + 1)) + m;
			},
			fmod: (x: number, y: number) => x % y,
			modf: (x: number) => [Math.trunc(x), x - Math.trunc(x)],
		};

		// Extended os
		g.os = {
			clock: () => performance.now() / 1000,
			time: (tbl?: { year: number; month: number; day: number; hour?: number; min?: number; sec?: number }) => {
				if (!tbl) return Math.floor(Date.now() / 1000);
				const d = new Date(tbl.year, tbl.month - 1, tbl.day, tbl.hour ?? 12, tbl.min ?? 0, tbl.sec ?? 0);
				return Math.floor(d.getTime() / 1000);
			},
			date: (format = "%c", time?: number) => {
				const d = time !== undefined ? new Date(time * 1000) : new Date();
				const utc = format.startsWith("!");
				const fmt = utc ? format.slice(1) : format;
				if (fmt === "*t") return toLuaDateTable(d, utc);
				const t = toLuaDateTable(d, utc);
				const pad2 = (n: number) => String(n).padStart(2, "0");
				return fmt
					.replace(/%Y/g, String(t.year))
					.replace(/%m/g, pad2(t.month))
					.replace(/%d/g, pad2(t.day))
					.replace(/%H/g, pad2(t.hour))
					.replace(/%M/g, pad2(t.min))
					.replace(/%S/g, pad2(t.sec));
			},
		};

		// Luau string library global
		g.string = {
			format: (fmt: string, ...args: unknown[]) => formatPrintf(fmt, args),
			lower: (s: string) => s.toLowerCase(),
			upper: (s: string) => s.toUpperCase(),
			len: (s: string) => s.length,
			rep: (s: string, n: number) => s.repeat(Math.max(n, 0)),
			sub: (s: string, i: number, j?: number) => (s as unknown as { sub(a: number, b?: number): string }).sub(i, j),
			find: (s: string, p: string, init?: number, plain?: boolean) =>
				(s as unknown as { find(p: string, i?: number, pl?: boolean): unknown }).find(p, init, plain),
			match: (s: string, p: string, init?: number) => (s as unknown as { match(p: string, i?: number): unknown }).match(p, init),
			gmatch: (s: string, p: string) => (s as unknown as { gmatch(p: string): unknown }).gmatch(p),
			gsub: (s: string, p: string, r: string) => (s as unknown as { gsub(p: string, r: string): unknown }).gsub(p, r),
			byte: (s: string, i = 1) => s.charCodeAt(i - 1),
			char: (...codes: number[]) => String.fromCharCode(...codes),
		};

		g.pairs = (obj: unknown): Array<[unknown, unknown]> => {
			if (Array.isArray(obj)) {
				const entries: Array<[number, unknown]> = [];
				for (let i = 0; i < obj.length; i++) {
					if (obj[i] !== undefined) entries.push([i + 1, obj[i]]);
				}
				return entries;
			}
			if (obj instanceof Map) return Array.from(obj.entries());
			if (obj instanceof Set) return Array.from(obj.values()).map((v) => [v, true]);
			if (obj !== null && typeof obj === "object") return Object.entries(obj as Record<string, unknown>);
			return [];
		};

		g.typeIs = (v: unknown, t: string): boolean => {
			if (t === "nil") return v === undefined || v === null;
			if (t === "table") return typeof v === "object" && v !== null;
			if (t === "Color3") return v instanceof Color3;
			if (t === "Vector2") return v instanceof Vector2;
			if (t === "Vector3") return v instanceof Vector3;
			if (t === "UDim") return v instanceof UDim;
			if (t === "UDim2") return v instanceof UDim2;
			if (t === "TweenInfo") return v instanceof TweenInfo;
			if (t === "Font") return v instanceof Font;
			if (t === "EnumItem") return v instanceof EnumItem;
			if (t === "Instance") return v instanceof Instance;
			return typeof v === t;
		};

		g.error = (msg: unknown): never => {
			throw new Error(String(msg));
		};
		g.warn = (...args: unknown[]) => console.warn(...args);
		g.print = (...args: unknown[]) => console.log(...args);
		g.task = task;
		g.setmetatable = <T extends object>(tbl: T, mt: Record<string, unknown> | null): T => {
			if (!mt) return tbl;
			const idx = mt.__index;
			if (idx && typeof idx === "object") {
				Object.setPrototypeOf(tbl, idx);
				return tbl;
			}
			if (typeof idx === "function") {
				return new Proxy(tbl, {
					get(target, prop, receiver) {
						if (Reflect.has(target, prop)) return Reflect.get(target, prop, receiver);
						return (idx as (t: T, k: PropertyKey) => unknown)(target, prop);
					},
				});
			}
			return tbl;
		};

		// Roblox globals for this session.
		g.pcall = <T>(fn: (...args: unknown[]) => T, ...args: unknown[]): [boolean, T | unknown] => {
			try {
				return [true, fn(...args)];
			} catch (err) {
				return [false, err];
			}
		};
		g.CFrame = MockCFrame;
		g.RaycastParams = RaycastParams;
		g.UserSettings = () => ({
			GetService(serviceName: string) {
				if (serviceName === "UserGameSettings") {
					return userGameSettings;
				}
				return new Instance(serviceName, serviceName);
			},
		});
		g.Enum = Enum;
		g.Color3 = Color3;
		g.ColorSequence = ColorSequence;
		g.ColorSequenceKeypoint = ColorSequenceKeypoint;
		g.NumberSequence = NumberSequence;
		g.NumberSequenceKeypoint = NumberSequenceKeypoint;
		g.Rect = Rect;
		g.Vector2 = Vector2;
		g.Vector3 = Vector3;
		g.UDim = UDim;
		g.UDim2 = UDim2;
		g.TweenInfo = TweenInfo;
		g.Font = Font;
		// TSX and imperative constructors must use the same class-specific properties.
		g.Instance = new Proxy(Instance, {
			construct(_target, [className, parent]) {
				const instance = createRobloxInstance(className);
				if (parent instanceof Instance) instance.Parent = parent;
				return instance;
			},
		});
		g.game = game;
		g._G = {};
		g.gethui = undefined;
		g.request = undefined;
		g.http_request = undefined;
		g.writefile = undefined;
		g.isfile = undefined;
		g.isfolder = undefined;
		g.makefolder = undefined;
		g.getcustomasset = undefined;

	});
}
