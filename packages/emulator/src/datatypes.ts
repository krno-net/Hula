// Roblox value types and enums shared by instances, services and the Luau environment.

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
		"LeftMeta",
		"RightMeta",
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

// Roblox compares these values by content. Sharing one object per content gives === the same meaning here.
const shared = new Map<string, object>();

function share<T extends object>(key: string, made: T): T {
	const known = shared.get(key) as T | undefined;
	if (known) return known;
	// shortcut: a full table starts over, so a value from before is no longer === to a new one. Raise it if that shows.
	if (shared.size >= 100_000) shared.clear();
	shared.set(key, made);
	return made;
}

export class Color3 {
	readonly R: number;
	readonly G: number;
	readonly B: number;
	constructor(r = 0, gVal = 0, b = 0) {
		this.R = r;
		this.G = gVal;
		this.B = b;
		return share(`c${r},${gVal},${b}`, this);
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
		return share(`v${x},${y}`, this);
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

// Off by default: layout tests compare the exact offsets Hula asks for.
let wholeOffsets = false;

/** Drop fractions from UDim offsets, as Roblox does. */
export function setWholeOffsets(value: boolean): void {
	wholeOffsets = value;
}

export class UDim {
	readonly Scale: number;
	readonly Offset: number;
	constructor(scale = 0, offset = 0) {
		this.Scale = scale;
		this.Offset = wholeOffsets ? Math.trunc(offset) : offset;
		return share(`d${this.Scale},${this.Offset}`, this);
	}
}

export class UDim2 {
	readonly X: UDim;
	readonly Y: UDim;
	readonly Width: UDim;
	readonly Height: UDim;
	constructor(xScaleOrUDim: number | UDim = 0, xOffOrYUDim: number | UDim = 0, yScale = 0, yOff = 0) {
		if (typeof xScaleOrUDim === "object" && xScaleOrUDim !== null && "Scale" in xScaleOrUDim) {
			const ux = xScaleOrUDim;
			const uy = typeof xOffOrYUDim === "object" && xOffOrYUDim !== null && "Scale" in xOffOrYUDim
				? xOffOrYUDim : new UDim();
			this.X = new UDim(ux.Scale, ux.Offset);
			this.Y = new UDim(uy.Scale, uy.Offset);
		} else {
			this.X = new UDim(typeof xScaleOrUDim === "number" ? xScaleOrUDim : 0, typeof xOffOrYUDim === "number" ? xOffOrYUDim : 0);
			this.Y = new UDim(yScale, yOff);
		}
		this.Width = this.X;
		this.Height = this.Y;
		return share(`u${this.X.Scale},${this.X.Offset},${this.Y.Scale},${this.Y.Offset}`, this);
	}
	static fromOffset(x: number, y: number) {
		return new UDim2(0, x, 0, y);
	}
	static fromScale(x: number, y: number) {
		return new UDim2(x, 0, y, 0);
	}
	add(o: UDim2) {
		return new UDim2(this.X.Scale + o.X.Scale, this.X.Offset + o.X.Offset, this.Y.Scale + o.Y.Scale, this.Y.Offset + o.Y.Offset);
	}
	sub(o: UDim2) {
		return new UDim2(this.X.Scale - o.X.Scale, this.X.Offset - o.X.Offset, this.Y.Scale - o.Y.Scale, this.Y.Offset - o.Y.Offset);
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
}

export class MockCFrame {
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
