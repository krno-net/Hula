// Production-quality, Studio-free Roblox UI Runtime for Bun/Node.
// Extends the Luau prototype shims from ../luau-shim.ts with full Roblox datatypes,
// RBXScriptSignal, Instance/GuiObject hierarchy, and mock Roblox Services.
import "../luau-shim";

// ============================================================================
// 1. Extended Luau Prototype Shims & Globals
// ============================================================================

const COROUTINE_YIELD = Symbol("COROUTINE_YIELD");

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

// String.prototype extensions
const sp = String.prototype as unknown as Record<string, unknown>;
sp.format = function (this: string, ...args: unknown[]) {
	return formatPrintf(this, args);
};

// Array.prototype extensions
const ap = Array.prototype as unknown as Record<string, unknown>;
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

// Map / Set extensions
(Map.prototype as unknown as Record<string, unknown>).isEmpty = function (this: Map<unknown, unknown>) {
	return (this.size as unknown as () => number)() === 0;
};
(Set.prototype as unknown as Record<string, unknown>).isEmpty = function (this: Set<unknown>) {
	return (this.size as unknown as () => number)() === 0;
};

// ============================================================================
// 2. Roblox Datatypes & Enums
// ============================================================================

export class EnumItem {
	readonly Name: string;
	readonly Value: number;
	readonly EnumType: Record<string, EnumItem>;
	constructor(name: string, value: number, enumType: Record<string, EnumItem>) {
		this.Name = name;
		this.Value = value;
		this.EnumType = enumType;
	}
	toString() {
		return this.Name;
	}
}

function makeEnum<const K extends readonly string[]>(names: K): Record<K[number], EnumItem> & { GetEnumItems(): EnumItem[] } {
	const group = {} as Record<string, EnumItem> & { GetEnumItems(): EnumItem[] };
	const items: EnumItem[] = [];
	names.forEach((name, idx) => {
		const item = new EnumItem(name, idx, group);
		group[name] = item;
		items.push(item);
	});
	group.GetEnumItems = () => [...items];
	return group as Record<K[number], EnumItem> & { GetEnumItems(): EnumItem[] };
}

function makeValuedEnum<T extends Record<string, number>>(entries: T): Record<keyof T, EnumItem> & { GetEnumItems(): EnumItem[] } {
	const group = {} as Record<string, EnumItem> & { GetEnumItems(): EnumItem[] };
	const items: EnumItem[] = [];
	for (const [name, val] of Object.entries(entries)) {
		const item = new EnumItem(name, val, group);
		group[name] = item;
		items.push(item);
	}
	group.GetEnumItems = () => [...items];
	return group as Record<keyof T, EnumItem> & { GetEnumItems(): EnumItem[] };
}

export const Enum = {
	AutomaticSize: makeEnum(["None", "X", "Y", "XY"] as const),
	FillDirection: makeEnum(["Horizontal", "Vertical"] as const),
	SortOrder: makeEnum(["Name", "Custom", "LayoutOrder"] as const),
	HorizontalAlignment: makeEnum(["Center", "Left", "Right"] as const),
	VerticalAlignment: makeEnum(["Center", "Top", "Bottom"] as const),
	ItemLineAlignment: makeEnum(["Automatic", "Start", "Center", "End", "Stretch"] as const),
	UIFlexAlignment: makeEnum(["None", "Fill", "SpaceAround", "SpaceBetween", "SpaceEvenly"] as const),
	UIFlexMode: makeEnum(["None", "Grow", "Shrink", "Fill", "Custom"] as const),
	TextXAlignment: makeEnum(["Left", "Right", "Center"] as const),
	TextYAlignment: makeEnum(["Top", "Center", "Bottom"] as const),
	ApplyStrokeMode: makeEnum(["Contextual", "Border"] as const),
	BorderStrokePosition: makeEnum(["Outer", "Center", "Inner"] as const),
	LineJoinMode: makeEnum(["Round", "Bevel", "Miter"] as const),
	ScaleType: makeEnum(["Stretch", "Slice", "Tile", "Fit", "Crop"] as const),
	ScrollingDirection: makeEnum(["X", "Y", "XY"] as const),
	ScrollBarInset: makeEnum(["None", "ScrollBar", "Always"] as const),
	ElasticBehavior: makeEnum(["WhenScrollable", "Always", "Never"] as const),
	TextTruncate: makeEnum(["None", "AtEnd", "SplitWord"] as const),
	AspectType: makeEnum(["FitWithinMaxSize", "ScaleWithParentSize"] as const),
	DominantAxis: makeEnum(["Width", "Height"] as const),
	EasingStyle: makeEnum([
		"Linear",
		"Sine",
		"Back",
		"Quad",
		"Quart",
		"Quint",
		"Bounce",
		"Elastic",
		"Exponential",
		"Circular",
		"Cubic",
	] as const),
	EasingDirection: makeEnum(["In", "Out", "InOut"] as const),
	PlaybackState: makeEnum(["Begin", "Delayed", "Playing", "Paused", "Completed", "Cancelled"] as const),
	Material: makeEnum(["Plastic", "SmoothPlastic", "Neon", "Glass", "ForceField"] as const),
	MeshType: makeEnum(["Head", "Torso", "Wedge", "Sphere", "Cylinder", "FileMesh", "Brick"] as const),
	RenderPriority: makeEnum(["First", "Input", "Camera", "Character", "Last"] as const),
	CameraMode: makeEnum(["Classic", "LockFirstPerson"] as const),
	CameraType: makeEnum(["Fixed", "Attach", "Watch", "Track", "Follow", "Custom", "Scriptable", "Orbital"] as const),
	MouseBehavior: makeEnum(["Default", "LockCenter", "LockCurrentPosition"] as const),
	RaycastFilterType: makeEnum(["Exclude", "Include", "Blacklist", "Whitelist"] as const),
	RotationType: makeEnum(["MovementRelative", "CameraRelative"] as const),
	Font: makeEnum([
		"Legacy",
		"Arial",
		"ArialBold",
		"SourceSans",
		"SourceSansBold",
		"SourceSansSemibold",
		"SourceSansLight",
		"SourceSansItalic",
		"Bodoni",
		"Garamond",
		"Cartoon",
		"Code",
		"Highway",
		"SciFi",
		"Arcade",
		"Fantasy",
		"Antique",
		"Gotham",
		"GothamMedium",
		"GothamBold",
		"GothamBlack",
		"AmaticSC",
		"Bangers",
		"Creepster",
		"DenkOne",
		"Fondamento",
		"FredokaOne",
		"GrenzeGotisch",
		"IndieFlower",
		"JosefinSans",
		"Jura",
		"Kalam",
		"LuckiestGuy",
		"Merriweather",
		"Michroma",
		"Nunito",
		"Oswald",
		"PatrickHand",
		"PermanentMarker",
		"Roboto",
		"RobotoCondensed",
		"RobotoMono",
		"Sarpanch",
		"SpecialElite",
		"TitilliumWeb",
		"Ubuntu",
		"BuilderSans",
		"BuilderSansMedium",
		"BuilderSansBold",
		"BuilderSansExtraBold",
		"Arimo",
		"ArimoBold",
		"Unknown",
	] as const),
	FontWeight: makeValuedEnum({
		Thin: 100,
		ExtraLight: 200,
		Light: 300,
		Regular: 400,
		Medium: 500,
		SemiBold: 600,
		Bold: 700,
		ExtraBold: 800,
		Heavy: 900,
	}),
	FontStyle: makeEnum(["Normal", "Italic"] as const),
	ZIndexBehavior: makeEnum(["Global", "Sibling"] as const),
	UserInputType: makeEnum([
		"MouseButton1",
		"MouseButton2",
		"MouseButton3",
		"MouseWheel",
		"MouseMovement",
		"Touch",
		"Keyboard",
		"Focus",
		"TextInput",
		"None",
	] as const),
	UserInputState: makeEnum(["Begin", "Change", "End", "Cancel", "None"] as const),
	KeyCode: makeEnum([
		"Unknown",
		"Backspace",
		"Tab",
		"Return",
		"Escape",
		"Space",
		"Zero",
		"One",
		"Two",
		"Three",
		"Four",
		"Five",
		"Six",
		"Seven",
		"Eight",
		"Nine",
		"Minus",
		"Equals",
		"KeypadZero",
		"KeypadPlus",
		"KeypadMinus",
		"LeftControl",
		"RightControl",
		"LeftShift",
		"RightShift",
		"LeftAlt",
		"RightAlt",
		"Up",
		"Down",
		"Left",
		"Right",
		"Home",
		"End",
		"PageUp",
		"PageDown",
		"Delete",
		"A",
		"B",
		"C",
		"D",
		"E",
		"F",
		"G",
		"H",
		"I",
		"J",
		"K",
		"L",
		"M",
		"N",
		"O",
		"P",
		"Q",
		"R",
		"S",
		"T",
		"U",
		"V",
		"W",
		"X",
		"Y",
		"Z",
		"F1",
		"F2",
		"F3",
		"F4",
		"F5",
		"F6",
		"F7",
		"F8",
		"F9",
		"F10",
		"F11",
		"F12",
	] as const),
};

export class Color3 {
	readonly R: number;
	readonly G: number;
	readonly B: number;
	constructor(r = 0, gVal = 0, b = 0) {
		this.R = r;
		this.G = gVal;
		this.B = b;
	}
	static fromRGB(r: number, gVal: number, b: number) {
		return new Color3(r / 255, gVal / 255, b / 255);
	}
	static fromHSV(h: number, s: number, v: number) {
		const i = Math.floor(h * 6);
		const f = h * 6 - i;
		const p = v * (1 - s);
		const q = v * (1 - f * s);
		const t = v * (1 - (1 - f) * s);
		switch (i % 6) {
			case 0:
				return new Color3(v, t, p);
			case 1:
				return new Color3(q, v, p);
			case 2:
				return new Color3(p, v, t);
			case 3:
				return new Color3(p, q, v);
			case 4:
				return new Color3(t, p, v);
			default:
				return new Color3(v, p, q);
		}
	}
	static fromHex(hex: string) {
		const clean = hex.replace(/^#/, "");
		const n = parseInt(clean, 16);
		return Color3.fromRGB((n >> 16) & 255, (n >> 8) & 255, n & 255);
	}
	Lerp(other: Color3, alpha: number) {
		return new Color3(
			this.R + (other.R - this.R) * alpha,
			this.G + (other.G - this.G) * alpha,
			this.B + (other.B - this.B) * alpha,
		);
	}
	ToHex() {
		const c = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, "0");
		return `${c(this.R)}${c(this.G)}${c(this.B)}`;
	}
}

export class Vector2 {
	readonly X: number;
	readonly Y: number;
	static readonly zero = new Vector2(0, 0);
	static readonly one = new Vector2(1, 1);
	constructor(x = 0, y = 0) {
		this.X = x;
		this.Y = y;
	}
	get Magnitude() {
		return Math.hypot(this.X, this.Y);
	}
	get Unit() {
		const m = this.Magnitude;
		return m === 0 ? Vector2.zero : new Vector2(this.X / m, this.Y / m);
	}
	add(o: Vector2) {
		return new Vector2(this.X + o.X, this.Y + o.Y);
	}
	sub(o: Vector2) {
		return new Vector2(this.X - o.X, this.Y - o.Y);
	}
	mul(s: number | Vector2) {
		return typeof s === "number" ? new Vector2(this.X * s, this.Y * s) : new Vector2(this.X * s.X, this.Y * s.Y);
	}
	div(s: number | Vector2) {
		return typeof s === "number" ? new Vector2(this.X / s, this.Y / s) : new Vector2(this.X / s.X, this.Y / s.Y);
	}
	Lerp(goal: Vector2, alpha: number) {
		return new Vector2(this.X + (goal.X - this.X) * alpha, this.Y + (goal.Y - this.Y) * alpha);
	}
}

export class Vector3 {
	readonly X: number;
	readonly Y: number;
	readonly Z: number;
	static readonly zero = new Vector3(0, 0, 0);
	static readonly one = new Vector3(1, 1, 1);
	constructor(x = 0, y = 0, z = 0) {
		this.X = x;
		this.Y = y;
		this.Z = z;
	}
	get Magnitude() {
		return Math.hypot(this.X, this.Y, this.Z);
	}
	get Unit() {
		const m = this.Magnitude;
		return m === 0 ? Vector3.zero : new Vector3(this.X / m, this.Y / m, this.Z / m);
	}
	add(o: Vector3) {
		return new Vector3(this.X + o.X, this.Y + o.Y, this.Z + o.Z);
	}
	sub(o: Vector3) {
		return new Vector3(this.X - o.X, this.Y - o.Y, this.Z - o.Z);
	}
	mul(s: number | Vector3) {
		return typeof s === "number"
			? new Vector3(this.X * s, this.Y * s, this.Z * s)
			: new Vector3(this.X * s.X, this.Y * s.Y, this.Z * s.Z);
	}
	div(s: number | Vector3) {
		return typeof s === "number"
			? new Vector3(this.X / s, this.Y / s, this.Z / s)
			: new Vector3(this.X / s.X, this.Y / s.Y, this.Z / s.Z);
	}
	Dot(o: Vector3) {
		return this.X * o.X + this.Y * o.Y + this.Z * o.Z;
	}
	Cross(o: Vector3) {
		return new Vector3(
			this.Y * o.Z - this.Z * o.Y,
			this.Z * o.X - this.X * o.Z,
			this.X * o.Y - this.Y * o.X,
		);
	}
	Lerp(goal: Vector3, alpha: number) {
		return new Vector3(
			this.X + (goal.X - this.X) * alpha,
			this.Y + (goal.Y - this.Y) * alpha,
			this.Z + (goal.Z - this.Z) * alpha,
		);
	}
}

export class RaycastParams {
	FilterType: EnumItem = Enum.RaycastFilterType.Exclude;
	FilterDescendantsInstances: Instance[] = [];
	IgnoreWater = false;
	CollisionGroup = "Default";
	RespectCanCollide = false;
	BruteForceAllSlow = false;
}

export class UDim {
	readonly Scale: number;
	readonly Offset: number;
	constructor(scale = 0, offset = 0) {
		this.Scale = scale;
		this.Offset = offset;
	}
}

export class UDim2 {
	readonly X: UDim;
	readonly Y: UDim;
	readonly Width: UDim;
	readonly Height: UDim;
	constructor(xScaleOrUDim: number | UDim = 0, xOffOrYUDim: number | UDim = 0, yScale = 0, yOff = 0) {
		if (xScaleOrUDim instanceof UDim || (typeof xScaleOrUDim === "object" && xScaleOrUDim !== null && "Scale" in xScaleOrUDim)) {
			const ux = xScaleOrUDim as UDim;
			const uy =
				xOffOrYUDim instanceof UDim || (typeof xOffOrYUDim === "object" && xOffOrYUDim !== null && "Scale" in xOffOrYUDim)
					? (xOffOrYUDim as UDim)
					: new UDim(0, 0);
			this.X = new UDim(ux.Scale, ux.Offset);
			this.Y = new UDim(uy.Scale, uy.Offset);
		} else {
			this.X = new UDim(xScaleOrUDim, typeof xOffOrYUDim === "number" ? xOffOrYUDim : 0);
			this.Y = new UDim(yScale, yOff);
		}
		this.Width = this.X;
		this.Height = this.Y;
	}
	static fromOffset(x: number, y: number) {
		return new UDim2(0, x, 0, y);
	}
	static fromScale(x: number, y: number) {
		return new UDim2(x, 0, y, 0);
	}
	Lerp(goal: UDim2, alpha: number) {
		return new UDim2(
			this.X.Scale + (goal.X.Scale - this.X.Scale) * alpha,
			this.X.Offset + (goal.X.Offset - this.X.Offset) * alpha,
			this.Y.Scale + (goal.Y.Scale - this.Y.Scale) * alpha,
			this.Y.Offset + (goal.Y.Offset - this.Y.Offset) * alpha,
		);
	}
}

export class TweenInfo {
	readonly Time: number;
	readonly EasingStyle: EnumItem;
	readonly EasingDirection: EnumItem;
	readonly RepeatCount: number;
	readonly Reverses: boolean;
	readonly DelayTime: number;
	constructor(
		time = 1,
		easingStyle: EnumItem = Enum.EasingStyle.Quad,
		easingDirection: EnumItem = Enum.EasingDirection.Out,
		repeatCount = 0,
		reverses = false,
		delayTime = 0,
	) {
		this.Time = time;
		this.EasingStyle = easingStyle;
		this.EasingDirection = easingDirection;
		this.RepeatCount = repeatCount;
		this.Reverses = reverses;
		this.DelayTime = delayTime;
	}
}

export class Rect {
	readonly Min: Vector2;
	readonly Max: Vector2;
	readonly Width: number;
	readonly Height: number;
	constructor(minX: number | Vector2, minY?: number | Vector2, maxX?: number, maxY?: number) {
		if (minX instanceof Vector2 && minY instanceof Vector2) {
			this.Min = minX;
			this.Max = minY;
		} else {
			this.Min = new Vector2(Number(minX ?? 0), Number(minY ?? 0));
			this.Max = new Vector2(Number(maxX ?? 0), Number(maxY ?? 0));
		}
		this.Width = this.Max.X - this.Min.X;
		this.Height = this.Max.Y - this.Min.Y;
	}
}

export class ColorSequenceKeypoint {
	constructor(
		public readonly Time: number,
		public readonly Value: Color3,
	) {}
}

export class ColorSequence {
	public readonly Keypoints: ColorSequenceKeypoint[];
	constructor(a: Color3 | ColorSequenceKeypoint[], b?: Color3) {
		if (Array.isArray(a)) this.Keypoints = a;
		else this.Keypoints = [new ColorSequenceKeypoint(0, a), new ColorSequenceKeypoint(1, b ?? a)];
	}
}

export class NumberSequenceKeypoint {
	constructor(
		public readonly Time: number,
		public readonly Value: number,
		public readonly Envelope = 0,
	) {}
}

export class NumberSequence {
	public readonly Keypoints: NumberSequenceKeypoint[];
	constructor(a: number | NumberSequenceKeypoint[], b?: number) {
		if (Array.isArray(a)) this.Keypoints = a;
		else this.Keypoints = [new NumberSequenceKeypoint(0, a), new NumberSequenceKeypoint(1, b ?? a)];
	}
}

export class Font {
	readonly Family: string;
	readonly Weight: EnumItem;
	readonly Style: EnumItem;
	readonly Bold: boolean;
	constructor(family: string, weight: EnumItem = Enum.FontWeight.Regular, style: EnumItem = Enum.FontStyle.Normal) {
		this.Family = family;
		this.Weight = weight;
		this.Style = style;
		this.Bold = weight.Value >= Enum.FontWeight.Bold.Value;
	}
	static fromEnum(fontEnum: EnumItem) {
		const name = fontEnum?.Name ?? "BuilderSans";
		const weight = name.includes("Bold")
			? Enum.FontWeight.Bold
			: name.includes("Medium")
				? Enum.FontWeight.Medium
				: name.includes("Light")
					? Enum.FontWeight.Light
					: Enum.FontWeight.Regular;
		const style = name.includes("Italic") ? Enum.FontStyle.Italic : Enum.FontStyle.Normal;
		return new Font(`rbxasset://fonts/families/${name}.json`, weight, style);
	}
	static fromName(name: string, weight: EnumItem = Enum.FontWeight.Regular, style: EnumItem = Enum.FontStyle.Normal) {
		return new Font(`rbxasset://fonts/families/${name}.json`, weight, style);
	}
	static fromId(id: number, weight: EnumItem = Enum.FontWeight.Regular, style: EnumItem = Enum.FontStyle.Normal) {
		return new Font(`rbxassetid://${id}`, weight, style);
	}
	static fromId(id: number, weight: EnumItem = Enum.FontWeight.Regular, style: EnumItem = Enum.FontStyle.Normal) {
		return new Font(`rbxassetid://${id}`, weight, style);
	}
}

// ============================================================================
// 3. Signals & Task Scheduler
// ============================================================================

let inTaskSpawnDepth = 0;

export interface RBXScriptConnection {
	Connected: boolean;
	Disconnect(): void;
}

export class RBXScriptSignal<Args extends unknown[] = unknown[]> {
	private listeners = new Set<(...args: Args) => void>();

	Connect(callback: (...args: Args) => void): RBXScriptConnection {
		this.listeners.add(callback);
		const conn: RBXScriptConnection = {
			Connected: true,
			Disconnect: () => {
				if (!conn.Connected) return;
				conn.Connected = false;
				this.listeners.delete(callback);
			},
		};
		return conn;
	}

	Once(callback: (...args: Args) => void): RBXScriptConnection {
		const conn = this.Connect((...args) => {
			conn.Disconnect();
			callback(...args);
		});
		return conn;
	}

	Fire(...args: Args): void {
		for (const listener of [...this.listeners]) {
			if (this.listeners.has(listener)) listener(...args);
		}
	}

	Wait(): unknown {
		if (inTaskSpawnDepth > 0) throw COROUTINE_YIELD;
		return undefined;
	}

	DisconnectAll(): void {
		this.listeners.clear();
	}
}

export interface TaskHandle {
	cancelled: boolean;
	dueAt: number;
	fn: () => void;
}

let virtualClock = 0;
const scheduledTasks: TaskHandle[] = [];

export const task = {
	delay(seconds: number, fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		const handle: TaskHandle = {
			cancelled: false,
			dueAt: virtualClock + Math.max(seconds, 0),
			fn: () => fn(...args),
		};
		scheduledTasks.push(handle);
		return handle;
	},
	defer(fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		return task.delay(0, fn, ...args);
	},
	spawn(fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		const handle: TaskHandle = { cancelled: false, dueAt: virtualClock, fn: () => {} };
		inTaskSpawnDepth++;
		try {
			fn(...args);
		} catch (err) {
			if (err !== COROUTINE_YIELD) throw err;
		} finally {
			inTaskSpawnDepth--;
		}
		return handle;
	},
	cancel(handle: TaskHandle | undefined): void {
		if (handle) handle.cancelled = true;
	},
	wait(seconds?: number): number {
		if (inTaskSpawnDepth > 0) throw COROUTINE_YIELD;
		return seconds ?? 1 / 60;
	},
};

/** Advances the virtual task clock and executes due `task.delay` / `task.defer` callbacks. */
export function advanceTasks(seconds: number, maxSteps = 1000): number {
	virtualClock += Math.max(seconds, 0);
	let ran = 0;
	while (ran < maxSteps) {
		const idx = scheduledTasks.findIndex((t) => !t.cancelled && t.dueAt <= virtualClock);
		if (idx === -1) break;
		const [item] = scheduledTasks.splice(idx, 1);
		if (item.cancelled) continue;
		ran++;
		inTaskSpawnDepth++;
		try {
			item.fn();
		} catch (err) {
			if (err !== COROUTINE_YIELD) throw err;
		} finally {
			inTaskSpawnDepth--;
		}
	}
	return ran;
}

/** Runs all currently scheduled `task.delay` / `task.defer` callbacks in chronological order. */
export function flushTasks(maxSteps = 1000): number {
	let ran = 0;
	while (scheduledTasks.length > 0 && ran < maxSteps) {
		scheduledTasks.sort((a, b) => a.dueAt - b.dueAt);
		const item = scheduledTasks.shift()!;
		if (item.cancelled) continue;
		if (item.dueAt > virtualClock) virtualClock = item.dueAt;
		ran++;
		inTaskSpawnDepth++;
		try {
			item.fn();
		} catch (err) {
			if (err !== COROUTINE_YIELD) throw err;
		} finally {
			inTaskSpawnDepth--;
		}
	}
	return ran;
}

// ============================================================================
// 4. Roblox Instance & GUI Class Hierarchy
// ============================================================================

const CLASS_SUPER: Record<string, string | undefined> = {
	Instance: undefined,
	Folder: "Instance",
	ValueBase: "Instance",
	StringValue: "ValueBase",
	Player: "Instance",
	LayerCollector: "Instance",
	ScreenGui: "LayerCollector",
	GuiBase: "Instance",
	GuiBase2d: "GuiBase",
	GuiObject: "GuiBase2d",
	Frame: "GuiObject",
	CanvasGroup: "GuiObject",
	ScrollingFrame: "GuiObject",
	GuiButton: "GuiObject",
	TextLabel: "GuiObject",
	TextButton: "GuiButton",
	TextBox: "GuiObject",
	ImageLabel: "GuiObject",
	ImageButton: "GuiButton",
	UIBase: "Instance",
	UILayout: "UIBase",
	UIListLayout: "UILayout",
	UIFlexItem: "UIBase",
	UIPadding: "UIBase",
	UICorner: "UIBase",
	UIStroke: "UIBase",
	UIConstraint: "UIBase",
	UISizeConstraint: "UIConstraint",
	UIAspectRatioConstraint: "UIConstraint",
	UIScale: "UIBase",
	UIGradient: "UIBase",
};

export class Instance {
	readonly ClassName: string;
	Name: string;
	readonly Children: Instance[] = [];
	private _parent: Instance | undefined;
	private readonly _propSignals = new Map<string, RBXScriptSignal<[]>>();
	private readonly _attrs = new Map<string, unknown>();
	private readonly _attrSignals = new Map<string, RBXScriptSignal<[]>>();

	readonly Changed = new RBXScriptSignal<[string]>();
	readonly ChildAdded = new RBXScriptSignal<[Instance]>();
	readonly ChildRemoved = new RBXScriptSignal<[Instance]>();
	readonly DescendantAdded = new RBXScriptSignal<[Instance]>();
	readonly DescendantRemoving = new RBXScriptSignal<[Instance]>();
	readonly AncestryChanged = new RBXScriptSignal<[Instance, Instance | undefined]>();

	constructor(className = "Instance", name?: string) {
		this.ClassName = className;
		this.Name = name ?? className;
	}

	get Parent(): Instance | undefined {
		return this._parent;
	}

	set Parent(newParent: Instance | undefined) {
		if (this._parent === newParent) return;
		const oldParent = this._parent;
		if (oldParent) {
			// Notify old ancestors before removal
			let anc: Instance | undefined = oldParent;
			while (anc) {
				anc.DescendantRemoving.Fire(this);
				anc = anc._parent;
			}
			const idx = oldParent.Children.indexOf(this);
			if (idx !== -1) oldParent.Children.splice(idx, 1);
			oldParent.ChildRemoved.Fire(this);
		}
		this._parent = newParent;
		if (newParent) {
			newParent.Children.push(this);
			newParent.ChildAdded.Fire(this);
			let anc: Instance | undefined = newParent;
			while (anc) {
				anc.DescendantAdded.Fire(this);
				anc = anc._parent;
			}
		}
		this.AncestryChanged.Fire(this, newParent);
		this._notifyPropertyChanged("Parent");
	}

	IsA(className: string): boolean {
		let cur: string | undefined = this.ClassName;
		while (cur !== undefined) {
			if (cur === className) return true;
			cur = CLASS_SUPER[cur];
		}
		return false;
	}

	GetChildren(): Instance[] {
		return [...this.Children];
	}

	GetDescendants(): Instance[] {
		const out: Instance[] = [];
		const walk = (node: Instance) => {
			for (const ch of node.Children) {
				out.push(ch);
				walk(ch);
			}
		};
		walk(this);
		return out;
	}

	FindFirstChild(name: string, recursive = false): Instance | undefined {
		for (const ch of this.Children) {
			if (ch.Name === name) return ch;
		}
		if (recursive) {
			for (const ch of this.Children) {
				const hit = ch.FindFirstChild(name, true);
				if (hit) return hit;
			}
		}
		return undefined;
	}

	FindFirstChildOfClass(className: string): Instance | undefined {
		for (const ch of this.Children) {
			if (ch.ClassName === className) return ch;
		}
		return undefined;
	}

	FindFirstChildWhichIsA(className: string, recursive = false): Instance | undefined {
		for (const ch of this.Children) {
			if (ch.IsA(className)) return ch;
		}
		if (recursive) {
			for (const ch of this.Children) {
				const hit = ch.FindFirstChildWhichIsA(className, true);
				if (hit) return hit;
			}
		}
		return undefined;
	}

	FindFirstAncestor(name: string): Instance | undefined {
		let cur = this._parent;
		while (cur) {
			if (cur.Name === name) return cur;
			cur = cur._parent;
		}
		return undefined;
	}

	FindFirstAncestorOfClass(className: string): Instance | undefined {
		let cur = this._parent;
		while (cur) {
			if (cur.ClassName === className) return cur;
			cur = cur._parent;
		}
		return undefined;
	}

	FindFirstAncestorWhichIsA(className: string): Instance | undefined {
		let cur = this._parent;
		while (cur) {
			if (cur.IsA(className)) return cur;
			cur = cur._parent;
		}
		return undefined;
	}

	IsDescendantOf(ancestor: Instance | undefined): boolean {
		if (!ancestor) return false;
		let cur = this._parent;
		while (cur) {
			if (cur === ancestor) return true;
			cur = cur._parent;
		}
		return false;
	}

	GetFullName(): string {
		const parts: string[] = [this.Name];
		let cur = this._parent;
		while (cur) {
			parts.push(cur.Name);
			cur = cur._parent;
		}
		return parts.reverse().join(".");
	}

	WaitForChild(name: string, _timeout?: number): Instance {
		const found = this.FindFirstChild(name);
		if (found) return found;
		const folder = new Folder(name);
		folder.Parent = this;
		return folder;
	}

	GetPropertyChangedSignal(prop: string): RBXScriptSignal<[]> {
		let sig = this._propSignals.get(prop);
		if (!sig) {
			sig = new RBXScriptSignal<[]>();
			this._propSignals.set(prop, sig);
		}
		return sig;
	}

	/** Internal helper to notify property listeners and Changed signal. */
	_notifyPropertyChanged(prop: string): void {
		this._propSignals.get(prop)?.Fire();
		this.Changed.Fire(prop);
	}

	SetAttribute(name: string, value: unknown): void {
		if (value === undefined) this._attrs.delete(name);
		else this._attrs.set(name, value);
		this._attrSignals.get(name)?.Fire();
	}

	GetAttribute(name: string): unknown {
		return this._attrs.get(name);
	}

	GetAttributes(): Record<string, unknown> {
		const out: Record<string, unknown> = {};
		for (const [k, v] of this._attrs.entries()) out[k] = v;
		return out;
	}

	GetAttributeChangedSignal(name: string): RBXScriptSignal<[]> {
		let sig = this._attrSignals.get(name);
		if (!sig) {
			sig = new RBXScriptSignal<[]>();
			this._attrSignals.set(name, sig);
		}
		return sig;
	}

	ClearAllChildren(): void {
		for (const ch of [...this.Children]) ch.Destroy();
	}

	Destroy(): void {
		this.Parent = undefined;
		for (const ch of [...this.Children]) ch.Destroy();
		for (const sig of this._propSignals.values()) sig.DisconnectAll();
		for (const sig of this._attrSignals.values()) sig.DisconnectAll();
		this.Changed.DisconnectAll();
		this.ChildAdded.DisconnectAll();
		this.ChildRemoved.DisconnectAll();
		this.DescendantAdded.DisconnectAll();
		this.DescendantRemoving.DisconnectAll();
		this.AncestryChanged.DisconnectAll();
	}
}

export class Folder extends Instance {
	constructor(name?: string) {
		super("Folder", name);
	}
}

export class StringValue extends Instance {
	private _value = "";
	declare readonly Changed: RBXScriptSignal<[string]>;
	constructor(name?: string, value = "") {
		super("StringValue", name);
		this._value = value;
	}
	get Value(): string {
		return this._value;
	}
	set Value(v: string) {
		if (this._value === v) return;
		this._value = v;
		this.Changed.Fire(v);
		this.GetPropertyChangedSignal("Value").Fire();
	}
}

export class ScreenGui extends Instance {
	IgnoreGuiInset = false;
	ZIndexBehavior: EnumItem = Enum.ZIndexBehavior.Sibling;
	ResetOnSpawn = true;
	Enabled = true;
	DisplayOrder = 0;
	AbsoluteSize = new Vector2(0, 0);
	AbsolutePosition = new Vector2(0, 0);
	constructor(name?: string) {
		super("ScreenGui", name);
	}
}

export interface InputObject {
	UserInputType: EnumItem;
	KeyCode: EnumItem;
	Position: Vector3;
	Delta: Vector3;
	UserInputState: EnumItem;
}

export class GuiObject extends Instance {
	Size = new UDim2(0, 0, 0, 0);
	Position = new UDim2(0, 0, 0, 0);
	AnchorPoint = new Vector2(0, 0);
	AutomaticSize: EnumItem = Enum.AutomaticSize.None;
	BackgroundColor3 = new Color3(1, 1, 1);
	BackgroundTransparency = 0;
	BorderSizePixel = 1;
	BorderColor3 = new Color3(0, 0, 0);
	ClipsDescendants = false;
	Visible = true;
	LayoutOrder = 0;
	ZIndex = 1;
	Rotation = 0;
	Active = false;
	Selectable = false;

	private _absolutePosition = new Vector2(0, 0);
	private _absoluteSize = new Vector2(0, 0);

	readonly MouseEnter = new RBXScriptSignal<[number, number]>();
	readonly MouseLeave = new RBXScriptSignal<[number, number]>();
	readonly MouseMoved = new RBXScriptSignal<[number, number]>();
	readonly InputBegan = new RBXScriptSignal<[InputObject]>();
	readonly InputEnded = new RBXScriptSignal<[InputObject]>();
	readonly InputChanged = new RBXScriptSignal<[InputObject]>();
	readonly SelectionGained = new RBXScriptSignal<[]>();
	readonly SelectionLost = new RBXScriptSignal<[]>();

	constructor(className = "GuiObject", name?: string) {
		super(className, name);
	}

	get AbsolutePosition(): Vector2 {
		return this._absolutePosition;
	}
	set AbsolutePosition(v: Vector2) {
		const changed = Math.abs(this._absolutePosition.X - v.X) >= 0.01 || Math.abs(this._absolutePosition.Y - v.Y) >= 0.01;
		this._absolutePosition = v;
		if (changed) this._notifyPropertyChanged("AbsolutePosition");
	}

	get AbsoluteSize(): Vector2 {
		return this._absoluteSize;
	}
	set AbsoluteSize(v: Vector2) {
		const changed = Math.abs(this._absoluteSize.X - v.X) >= 0.01 || Math.abs(this._absoluteSize.Y - v.Y) >= 0.01;
		this._absoluteSize = v;
		if (changed) this._notifyPropertyChanged("AbsoluteSize");
	}
}

export class Frame extends GuiObject {
	constructor(name?: string) {
		super("Frame", name);
	}
}

export class CanvasGroup extends GuiObject {
	GroupTransparency = 0;
	GroupColor3 = new Color3(1, 1, 1);
	constructor(name?: string) {
		super("CanvasGroup", name);
	}
}

export class ScrollingFrame extends GuiObject {
	CanvasSize = new UDim2(0, 0, 2, 0);
	AutomaticCanvasSize: EnumItem = Enum.AutomaticSize.None;
	private _canvasPosition = new Vector2(0, 0);
	ScrollingDirection: EnumItem = Enum.ScrollingDirection.XY;
	ScrollingEnabled = true;
	ScrollBarThickness = 12;
	ScrollBarImageColor3 = new Color3(0, 0, 0);
	ScrollBarImageTransparency = 0;
	VerticalScrollBarInset: EnumItem = Enum.ScrollBarInset.None;
	HorizontalScrollBarInset: EnumItem = Enum.ScrollBarInset.None;
	ElasticBehavior: EnumItem = Enum.ElasticBehavior.WhenScrollable;
	AbsoluteCanvasSize = new Vector2(0, 0);
	AbsoluteWindowSize = new Vector2(0, 0);
	TopImage = "";
	MidImage = "";
	BottomImage = "";

	constructor(name?: string) {
		super("ScrollingFrame", name);
		this.ClipsDescendants = true;
	}

	get CanvasPosition(): Vector2 {
		return this._canvasPosition;
	}
	set CanvasPosition(v: Vector2) {
		const changed = this._canvasPosition.X !== v.X || this._canvasPosition.Y !== v.Y;
		this._canvasPosition = v;
		if (changed) this._notifyPropertyChanged("CanvasPosition");
	}
}

export class TextLabel extends GuiObject {
	private _text = "";
	TextColor3 = new Color3(0, 0, 0);
	TextTransparency = 0;
	TextSize = 14;
	FontFace: Font = Font.fromEnum(Enum.Font.BuilderSans);
	Font: EnumItem = Enum.Font.BuilderSans;
	TextXAlignment: EnumItem = Enum.TextXAlignment.Center;
	TextYAlignment: EnumItem = Enum.TextYAlignment.Center;
	TextWrapped = false;
	RichText = false;
	TextTruncate: EnumItem = Enum.TextTruncate.None;
	LineHeight = 1;
	TextBounds = new Vector2(0, 0);
	TextFits = true;

	constructor(className = "TextLabel", name?: string) {
		super(className, name);
	}

	get Text(): string {
		return this._text;
	}
	set Text(v: string) {
		const s = v ?? "";
		if (this._text === s) return;
		this._text = s;
		this._notifyPropertyChanged("Text");
	}
}

export class TextButton extends TextLabel {
	AutoButtonColor = true;
	Modal = false;
	readonly Activated = new RBXScriptSignal<[InputObject, number]>();
	readonly MouseButton1Click = new RBXScriptSignal<[]>();
	readonly MouseButton1Down = new RBXScriptSignal<[number, number]>();
	readonly MouseButton1Up = new RBXScriptSignal<[number, number]>();
	readonly MouseButton2Click = new RBXScriptSignal<[]>();

	constructor(name?: string) {
		super("TextButton", name);
		this.Active = true;
		this.Selectable = true;
	}
}

export class TextBox extends TextLabel {
	PlaceholderText = "";
	PlaceholderColor3 = new Color3(0.7, 0.7, 0.7);
	ClearTextOnFocus = true;
	TextEditable = true;
	MultiLine = false;
	CursorPosition = 1;
	SelectionStart = -1;
	private _focused = false;

	readonly Focused = new RBXScriptSignal<[]>();
	readonly FocusLost = new RBXScriptSignal<[boolean, InputObject | undefined]>();

	constructor(name?: string) {
		super("TextBox", name);
		this.Active = true;
		this.Selectable = true;
	}

	IsFocused(): boolean {
		return this._focused;
	}

	CaptureFocus(): void {
		if (this._focused) return;
		this._focused = true;
		if (this.ClearTextOnFocus) this.Text = "";
		this.Focused.Fire();
	}

	ReleaseFocus(submitted = false, input?: InputObject): void {
		if (!this._focused) return;
		this._focused = false;
		this.FocusLost.Fire(submitted, input);
	}
}

export class ImageLabel extends GuiObject {
	Image = "";
	ImageColor3 = new Color3(1, 1, 1);
	ImageTransparency = 0;
	ScaleType: EnumItem = Enum.ScaleType.Stretch;
	SliceCenter: unknown;
	SliceScale = 1;

	constructor(className = "ImageLabel", name?: string) {
		super(className, name);
	}
}

export class ImageButton extends ImageLabel {
	AutoButtonColor = true;
	readonly Activated = new RBXScriptSignal<[InputObject, number]>();
	readonly MouseButton1Click = new RBXScriptSignal<[]>();

	constructor(name?: string) {
		super("ImageButton", name);
		this.Active = true;
		this.Selectable = true;
	}
}

export class UIListLayout extends Instance {
	FillDirection: EnumItem = Enum.FillDirection.Vertical;
	SortOrder: EnumItem = Enum.SortOrder.LayoutOrder;
	Padding = new UDim(0, 0);
	HorizontalAlignment: EnumItem = Enum.HorizontalAlignment.Left;
	VerticalAlignment: EnumItem = Enum.VerticalAlignment.Top;
	Wraps = false;
	HorizontalFlex: EnumItem = Enum.UIFlexAlignment.None;
	VerticalFlex: EnumItem = Enum.UIFlexAlignment.None;
	ItemLineAlignment: EnumItem = Enum.ItemLineAlignment.Automatic;
	AbsoluteContentSize = new Vector2(0, 0);

	constructor(name?: string) {
		super("UIListLayout", name);
	}
}

export class UIFlexItem extends Instance {
	FlexMode: EnumItem = Enum.UIFlexMode.None;
	GrowRatio = 0;
	ShrinkRatio = 0;
	ItemLineAlignment: EnumItem = Enum.ItemLineAlignment.Automatic;

	constructor(name?: string) {
		super("UIFlexItem", name);
	}
}

export class UIPadding extends Instance {
	PaddingTop = new UDim(0, 0);
	PaddingRight = new UDim(0, 0);
	PaddingBottom = new UDim(0, 0);
	PaddingLeft = new UDim(0, 0);

	constructor(name?: string) {
		super("UIPadding", name);
	}
}

export class UICorner extends Instance {
	CornerRadius = new UDim(0, 8);

	constructor(name?: string) {
		super("UICorner", name);
	}
}

export class UIStroke extends Instance {
	Color = new Color3(0, 0, 0);
	Thickness = 1;
	Transparency = 0;
	ApplyStrokeMode: EnumItem = Enum.ApplyStrokeMode.Contextual;
	BorderStrokePosition: EnumItem = Enum.BorderStrokePosition.Outer;
	LineJoinMode: EnumItem = Enum.LineJoinMode.Round;
	Enabled = true;

	constructor(name?: string) {
		super("UIStroke", name);
	}
}

export class UISizeConstraint extends Instance {
	MinSize = new Vector2(0, 0);
	MaxSize = new Vector2(Infinity, Infinity);

	constructor(name?: string) {
		super("UISizeConstraint", name);
	}
}

export class UIScale extends Instance {
	Scale = 1;

	constructor(name?: string) {
		super("UIScale", name);
	}
}

export class UIAspectRatioConstraint extends Instance {
	AspectRatio = 1;
	AspectType: EnumItem = Enum.AspectType.FitWithinMaxSize;
	DominantAxis: EnumItem = Enum.DominantAxis.Width;

	constructor(name?: string) {
		super("UIAspectRatioConstraint", name);
	}
}

export class UIGradient extends Instance {
	Color: unknown;
	Transparency: unknown;
	Rotation = 0;
	Offset = new Vector2(0, 0);
	Enabled = true;

	constructor(name?: string) {
		super("UIGradient", name);
	}
}

const INSTANCE_FACTORIES: Record<string, () => Instance> = {
	folder: () => new Folder(),
	stringvalue: () => new StringValue(),
	screengui: () => new ScreenGui(),
	frame: () => new Frame(),
	canvasgroup: () => new CanvasGroup(),
	scrollingframe: () => new ScrollingFrame(),
	textlabel: () => new TextLabel(),
	textbutton: () => new TextButton(),
	textbox: () => new TextBox(),
	imagelabel: () => new ImageLabel(),
	imagebutton: () => new ImageButton(),
	uilistlayout: () => new UIListLayout(),
	uiflexitem: () => new UIFlexItem(),
	uipadding: () => new UIPadding(),
	uicorner: () => new UICorner(),
	uistroke: () => new UIStroke(),
	uisizeconstraint: () => new UISizeConstraint(),
	uiscale: () => new UIScale(),
	uiaspectratioconstraint: () => new UIAspectRatioConstraint(),
	uigradient: () => new UIGradient(),
};

/** Creates a Roblox Instance by PascalCase or lowercase JSX intrinsic tag name. */
export function createRobloxInstance(className: string): Instance {
	const factory = INSTANCE_FACTORIES[className.toLowerCase()];
	if (factory) return factory();
	return new Instance(className);
}

// ============================================================================
// 5. Mock Roblox Services & `game` Global
// ============================================================================

class MockUserInputService {
	MouseIcon = "";
	MouseIconEnabled = true;
	MouseBehavior: EnumItem = Enum.MouseBehavior.Default;
	TouchEnabled = false;
	KeyboardEnabled = true;
	MouseEnabled = true;
	GamepadEnabled = false;
	private mouseLocation = new Vector2(0, 0);
	private mouseDelta = new Vector2(0, 0);
	private keysDown = new Set<EnumItem>();

	readonly InputBegan = new RBXScriptSignal<[InputObject, boolean]>();
	readonly InputChanged = new RBXScriptSignal<[InputObject, boolean]>();
	readonly InputEnded = new RBXScriptSignal<[InputObject, boolean]>();

	GetMouseLocation(): Vector2 {
		return this.mouseLocation;
	}

	GetMouseDelta(): Vector2 {
		return this.mouseDelta;
	}

	IsMouseButtonPressed(_button: EnumItem): boolean {
		return false;
	}

	IsKeyDown(key: EnumItem): boolean {
		return this.keysDown.has(key);
	}

	// ---- Test Helpers ----
	setMouseLocation(x: number, y: number): void {
		this.mouseLocation = new Vector2(x, y);
	}

	setKeyDown(key: EnumItem, down: boolean): void {
		if (down) this.keysDown.add(key);
		else this.keysDown.delete(key);
	}

	fireInputBegan(input: Partial<InputObject>, gameProcessed = false): void {
		const full: InputObject = {
			UserInputType: input.UserInputType ?? Enum.UserInputType.Keyboard,
			KeyCode: input.KeyCode ?? Enum.KeyCode.Unknown,
			Position: input.Position ?? new Vector3(this.mouseLocation.X, this.mouseLocation.Y, 0),
			Delta: input.Delta ?? Vector3.zero,
			UserInputState: input.UserInputState ?? Enum.UserInputState.Begin,
		};
		if (full.KeyCode !== Enum.KeyCode.Unknown) this.keysDown.add(full.KeyCode);
		this.InputBegan.Fire(full, gameProcessed);
	}

	fireInputEnded(input: Partial<InputObject>, gameProcessed = false): void {
		const full: InputObject = {
			UserInputType: input.UserInputType ?? Enum.UserInputType.Keyboard,
			KeyCode: input.KeyCode ?? Enum.KeyCode.Unknown,
			Position: input.Position ?? new Vector3(this.mouseLocation.X, this.mouseLocation.Y, 0),
			Delta: input.Delta ?? Vector3.zero,
			UserInputState: input.UserInputState ?? Enum.UserInputState.End,
		};
		if (full.KeyCode !== Enum.KeyCode.Unknown) this.keysDown.delete(full.KeyCode);
		this.InputEnded.Fire(full, gameProcessed);
	}

	fireWheel(delta: number, gameProcessed = false): void {
		const full: InputObject = {
			UserInputType: Enum.UserInputType.MouseWheel,
			KeyCode: Enum.KeyCode.Unknown,
			Position: new Vector3(this.mouseLocation.X, this.mouseLocation.Y, delta),
			Delta: new Vector3(0, 0, delta),
			UserInputState: Enum.UserInputState.Change,
		};
		this.InputChanged.Fire(full, gameProcessed);
	}

	reset(): void {
		this.MouseIcon = "";
		this.MouseIconEnabled = true;
		this.MouseBehavior = Enum.MouseBehavior.Default;
		this.mouseLocation = new Vector2(0, 0);
		this.mouseDelta = new Vector2(0, 0);
		this.keysDown.clear();
		this.InputBegan.DisconnectAll();
		this.InputChanged.DisconnectAll();
		this.InputEnded.DisconnectAll();
	}
}

export interface MockTween {
	readonly Instance: Instance;
	readonly TweenInfo: TweenInfo;
	PlaybackState: EnumItem;
	readonly Completed: RBXScriptSignal<[EnumItem]>;
	Play(): void;
	Cancel(): void;
	Pause(): void;
}

class MockTweenService {
	Create(host: Instance, info: TweenInfo, goals: Record<string, unknown>): MockTween {
		const completed = new RBXScriptSignal<[EnumItem]>();
		const tween: MockTween = {
			Instance: host,
			TweenInfo: info,
			PlaybackState: Enum.PlaybackState.Begin,
			Completed: completed,
			Play() {
				tween.PlaybackState = Enum.PlaybackState.Playing;
				const rec = host as unknown as Record<string, unknown>;
				for (const [key, val] of Object.entries(goals)) {
					rec[key] = val;
					host._notifyPropertyChanged(key);
				}
				tween.PlaybackState = Enum.PlaybackState.Completed;
				completed.Fire(Enum.PlaybackState.Completed);
			},
			Cancel() {
				tween.PlaybackState = Enum.PlaybackState.Cancelled;
				completed.Fire(Enum.PlaybackState.Cancelled);
			},
			Pause() {
				tween.PlaybackState = Enum.PlaybackState.Paused;
			},
		};
		return tween;
	}
}

class MockRunService {
	readonly RenderStepped = new RBXScriptSignal<[number]>();
	readonly Heartbeat = new RBXScriptSignal<[number]>();
	readonly Stepped = new RBXScriptSignal<[number, number]>();
	private elapsed = 0;
	private readonly renderSteps = new Map<string, (dt: number) => void>();

	BindToRenderStep(name: string, _priority: number, fn: (dt: number) => void) {
		this.renderSteps.set(name, fn);
	}
	UnbindFromRenderStep(name: string) {
		this.renderSteps.delete(name);
	}

	IsStudio() {
		return true;
	}
	IsClient() {
		return true;
	}
	IsServer() {
		return false;
	}
	IsRunning() {
		return true;
	}
	stepFrame(dt = 1 / 60): void {
		this.elapsed += dt;
		this.RenderStepped.Fire(dt);
		this.Stepped.Fire(this.elapsed, dt);
		this.Heartbeat.Fire(dt);
	}
	reset(): void {
		this.elapsed = 0;
		this.RenderStepped.DisconnectAll();
		this.Heartbeat.DisconnectAll();
		this.Stepped.DisconnectAll();
	}
}

class MockGuiService {
	SelectedObject: GuiObject | undefined = undefined;
	MenuIsOpen = false;
	readonly MenuOpened = new RBXScriptSignal<[]>();
	readonly MenuClosed = new RBXScriptSignal<[]>();
	private insetTopLeft = new Vector2(0, 0);
	private insetBottomRight = new Vector2(0, 0);

	GetGuiInset(): [Vector2, Vector2] {
		return [this.insetTopLeft, this.insetBottomRight];
	}
	setGuiInset(topLeft: Vector2, bottomRight = Vector2.zero): void {
		this.insetTopLeft = topLeft;
		this.insetBottomRight = bottomRight;
	}
	setMenuOpen(open: boolean): void {
		if (this.MenuIsOpen === open) return;
		this.MenuIsOpen = open;
		if (open) this.MenuOpened.Fire();
		else this.MenuClosed.Fire();
	}
}

class MockCFrame {
	readonly Position: Vector3;
	readonly LookVector: Vector3;
	readonly RightVector: Vector3;
	readonly UpVector: Vector3;
	constructor(xOrPos: number | Vector3 = 0, y = 0, z = 0, look?: Vector3, right?: Vector3, up?: Vector3) {
		this.Position = xOrPos instanceof Vector3 ? xOrPos : new Vector3(xOrPos, y, z);
		this.LookVector = look ?? new Vector3(0, 0, -1);
		this.RightVector = right ?? new Vector3(1, 0, 0);
		this.UpVector = up ?? new Vector3(0, 1, 0);
	}
	static fromMatrix(pos: Vector3, vX: Vector3, vY: Vector3, vZ?: Vector3) {
		const look = vZ ? new Vector3(-vZ.X, -vZ.Y, -vZ.Z) : new Vector3(0, 0, -1);
		return new MockCFrame(pos, 0, 0, look, vX, vY);
	}
	static lookAt(at: Vector3, lookAt: Vector3) {
		const dir = lookAt.sub(at).Unit;
		const look = dir.Magnitude === 0 ? new Vector3(0, 0, -1) : dir;
		return new MockCFrame(at, 0, 0, look);
	}
	static Angles(rx = 0, ry = 0, _rz = 0) {
		const cosP = Math.cos(rx);
		const look = new Vector3(-Math.sin(ry) * cosP, Math.sin(rx), -Math.cos(ry) * cosP);
		const right = new Vector3(Math.cos(ry), 0, -Math.sin(ry));
		const up = right.Cross(look).Unit;
		return new MockCFrame(Vector3.zero, 0, 0, look, right, up);
	}
	static fromEulerAnglesYXZ(rx = 0, ry = 0, rz = 0) {
		return MockCFrame.Angles(rx, ry, rz);
	}
	mul(other: MockCFrame | Vector3): MockCFrame | Vector3 {
		if (other instanceof Vector3) {
			return this.Position.add(other);
		}
		return new MockCFrame(
			this.Position.add(other.Position),
			0,
			0,
			other.LookVector,
			other.RightVector,
			other.UpVector,
		);
	}
	add(offset: Vector3) {
		return new MockCFrame(this.Position.add(offset), 0, 0, this.LookVector, this.RightVector, this.UpVector);
	}
	sub(offset: Vector3) {
		return new MockCFrame(this.Position.sub(offset), 0, 0, this.LookVector, this.RightVector, this.UpVector);
	}
}

class MockBasePart extends Instance {
	CFrame = new MockCFrame(0, 3, 0);
	Position = new Vector3(0, 3, 0);
	Size = new Vector3(2, 2, 1);
	Transparency = 0;
	LocalTransparencyModifier = 0;
	Anchored = false;
	CanCollide = true;
	constructor(name: string, className = "Part") {
		super(className, name);
	}
	override IsA(className: string): boolean {
		if (className === "BasePart" || className === "PVInstance") return true;
		return super.IsA(className);
	}
}

class MockHumanoid extends Instance {
	AutoRotate = true;
	CameraOffset = Vector3.zero;
	WalkSpeed = 16;
	JumpPower = 50;
	Health = 100;
	MaxHealth = 100;
	constructor() {
		super("Humanoid", "Humanoid");
	}
}

class MockPlayer extends Instance {
	DisplayName = "TestPlayer";
	UserId = 1;
	CameraMode: EnumItem = Enum.CameraMode.Classic;
	DevEnableMouseLock = true;
	CameraMaxZoomDistance = 128;
	CameraMinZoomDistance = 0.5;
	Character: Instance;
	readonly CharacterAdded = new RBXScriptSignal<[Instance]>();
	readonly CharacterRemoving = new RBXScriptSignal<[Instance]>();
	constructor(name = "TestPlayer", displayName = "TestPlayer", userId = 1) {
		super("Player", name);
		this.DisplayName = displayName;
		this.UserId = userId;
		const playerGui = new Folder("PlayerGui");
		playerGui.Parent = this;
		const character = new Instance("Model", name);
		const root = new MockBasePart("HumanoidRootPart");
		root.Parent = character;
		const head = new MockBasePart("Head");
		head.Position = new Vector3(0, 4.5, 0);
		head.CFrame = new MockCFrame(0, 4.5, 0);
		head.Parent = character;
		const humanoid = new MockHumanoid();
		humanoid.Parent = character;
		this.Character = character;
	}
}

export const UserInputService = new MockUserInputService();
export const TweenService = new MockTweenService();
export const RunService = new MockRunService();
export const GuiService = new MockGuiService();
export const Players = {
	LocalPlayer: new MockPlayer("TestPlayer", "TestPlayer", 1),
	PlayerAdded: new RBXScriptSignal<[MockPlayer]>(),
	PlayerRemoving: new RBXScriptSignal<[MockPlayer]>(),
	GetPlayers() {
		return [this.LocalPlayer];
	},
	GetPlayerFromCharacter(character: Instance) {
		return character === this.LocalPlayer.Character ? this.LocalPlayer : undefined;
	},
};
export const ReplicatedStorage = new Folder("ReplicatedStorage");
export const StarterGui = new Folder("StarterGui");
export const Lighting = new Folder("Lighting");

const SERVICES: Record<string, unknown> = {
	UserInputService,
	TweenService,
	RunService,
	GuiService,
	Players,
	ReplicatedStorage,
	StarterGui,
	Lighting,
};

class MockCamera extends Instance {
	ViewportSize = new Vector2(1440, 900);
	FieldOfView = 70;
	CameraType: EnumItem = Enum.CameraType.Custom;
	CameraSubject: Instance | undefined = undefined;
	CFrame = new MockCFrame(0, 5, 12);
	Focus = new MockCFrame(0, 3, 0);
	constructor() {
		super("Camera", "Camera");
	}
	ViewportPointToRay(x: number, y: number) {
		return { Origin: new Vector3(0, 0, 0), Direction: new Vector3((x - 720) / 720, (450 - y) / 720, -1) };
	}
	ScreenPointToRay(x: number, y: number) {
		return this.ViewportPointToRay(x, y);
	}
}

export const Workspace = {
	CurrentCamera: new MockCamera(),
	Gravity: 196.2,
	Raycast(_origin: Vector3, _direction: Vector3, _params?: RaycastParams) {
		return undefined;
	},
	FindFirstChild(_name: string) {
		return undefined;
	},
	GetChildren() {
		return [] as Instance[];
	},
	GetDescendants() {
		return [] as Instance[];
	},
};

export const game = {
	Workspace,
	GetService(name: string) {
		if (name === "Workspace") return Workspace;
		return SERVICES[name];
	},
	FindFirstChild(name: string) {
		if (name === "Workspace") return Workspace;
		return SERVICES[name];
	},
};

export function resetRobloxRuntime(): void {
	UserInputService.reset();
	RunService.reset();
	GuiService.SelectedObject = undefined;
	GuiService.setGuiInset(Vector2.zero, Vector2.zero);
	scheduledTasks.length = 0;
	virtualClock = 0;
	game.Workspace.CurrentCamera.ViewportSize = new Vector2(1440, 900);
}

// ============================================================================
// 6. Install Globals on globalThis
// ============================================================================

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

const g = globalThis as unknown as Record<string, unknown>;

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

// Roblox datatype globals (overriding luau-shim's simpler UDim2 with dual-overload UDim2)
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
			return {
				RotationType: Enum.RotationType.MovementRelative,
				MouseSensitivity: 1,
			};
		}
		return {};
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
g.Instance = Instance;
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
