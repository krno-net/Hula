// Roblox instance hierarchy, property notifications and native GUI factories.
import { EnumItem, Enum, Color3, Vector2, Vector3, UDim, UDim2, Font } from "./datatypes";
import { RBXScriptSignal } from "./scheduler";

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
	Camera: "Instance",
	Model: "Instance",
	PVInstance: "Instance",
	BasePart: "PVInstance",
	Part: "BasePart",
	Humanoid: "Instance",
	Workspace: "Instance",
	Players: "Instance",
	UserInputService: "Instance",
	TweenService: "Instance",
	RunService: "Instance",
	GuiService: "Instance",
	UserGameSettings: "Instance",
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
		this._propSignals.clear();
		this._attrSignals.clear();
		this._attrs.clear();
		for (const value of Object.values(this)) {
			if (value instanceof RBXScriptSignal) value.DisconnectAll();
		}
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

export class RaycastParams {
	FilterType: EnumItem = Enum.RaycastFilterType.Exclude;
	FilterDescendantsInstances: Instance[] = [];
	IgnoreWater = false;
	CollisionGroup = "Default";
	RespectCanCollide = false;
	BruteForceAllSlow = false;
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
		this.applyLayout(v, this._absoluteSize);
	}

	get AbsoluteSize(): Vector2 {
		return this._absoluteSize;
	}
	set AbsoluteSize(v: Vector2) {
		this.applyLayout(this._absolutePosition, v);
	}

	// The solver publishes all geometry before any listener can trigger another render.
	applyLayout(position: Vector2, size: Vector2, pending?: (() => void)[]): void {
		const moved = vectorChanged(this._absolutePosition, position);
		const resized = vectorChanged(this._absoluteSize, size);
		this._absolutePosition = position;
		this._absoluteSize = size;
		if (!moved && !resized) return;
		const notify = () => {
			if (moved) this._notifyPropertyChanged("AbsolutePosition");
			if (resized) this._notifyPropertyChanged("AbsoluteSize");
		};
		if (pending) pending.push(notify);
		else notify();
	}
}

function vectorChanged(a: Vector2, b: Vector2): boolean {
	return Math.abs(a.X - b.X) >= 0.01 || Math.abs(a.Y - b.Y) >= 0.01;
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
	static focused: TextBox | undefined;

	readonly Focused = new RBXScriptSignal<[]>();
	readonly FocusLost = new RBXScriptSignal<[boolean, InputObject | undefined]>();

	constructor(name?: string) {
		super("TextBox", name);
		this.Active = true;
		this.Selectable = true;
	}

	override Destroy(): void {
		if (this.IsFocused()) TextBox.focused = undefined;
		super.Destroy();
	}

	IsFocused(): boolean {
		return TextBox.focused === this;
	}

	CaptureFocus(): void {
		if (this.IsFocused()) return;
		TextBox.focused?.ReleaseFocus();
		TextBox.focused = this;
		if (this.ClearTextOnFocus) this.Text = "";
		this.Focused.Fire();
	}

	ReleaseFocus(submitted = false, input?: InputObject): void {
		if (!this.IsFocused()) return;
		TextBox.focused = undefined;
		this.FocusLost.Fire(submitted, input);
	}
}

export class ImageLabel extends GuiObject {
	Image = "";
	ImageRectOffset = new Vector2(0, 0);
	ImageRectSize = new Vector2(0, 0);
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
	BorderOffset = new UDim(0, 0);
	ZIndex = 1;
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
	Scale = 1;
	Offset = new Vector2(0, 0);
	Enabled = true;

	constructor(name?: string) {
		super("UIGradient", name);
	}
}

class UIShadow extends Instance {
	BlurRadius = new UDim(0, 0);
	Color = new Color3(0, 0, 0);
	Enabled = true;
	Inset = false;
	Offset = new UDim2(0, 0, 0, 0);
	ShowBehindParent = false;
	Spread = new UDim2(0, 0, 0, 0);
	Transparency = 0;

	constructor() {
		super("UIShadow");
	}
}

// Off by default so layout tests keep covering Hula's fallback for clients without these.
let nativeEffects = false;

/** Offer UIShadow and per-corner UICorner radii, as current Studio does. */
export function setNativeEffects(value: boolean): void {
	nativeEffects = value;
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
	const key = className.toLowerCase();
	if (nativeEffects && key === "uishadow") return new UIShadow();
	if (nativeEffects && key === "uicorner") {
		const radii = { TopLeftRadius: null, TopRightRadius: null, BottomRightRadius: null, BottomLeftRadius: null };
		return Object.assign(new UICorner(), radii);
	}
	if (Object.hasOwn(INSTANCE_FACTORIES, key)) return INSTANCE_FACTORIES[key]();
	return new Instance(className);
}
