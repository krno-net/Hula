// One service registry shared by game, the headless renderer and test hosts.
import { EnumItem, Enum, Vector2, Vector3, TweenInfo, MockCFrame } from "./datatypes";
import { RBXScriptSignal } from "./scheduler";
import { RaycastParams, Instance, Folder, type InputObject, GuiObject } from "./instances";

class MockUserInputService extends Instance {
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

	constructor() {
		super("UserInputService", "UserInputService");
	}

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
		this.TouchEnabled = this.GamepadEnabled = false;
		this.KeyboardEnabled = this.MouseEnabled = true;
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

class MockTweenService extends Instance {
	constructor() {
		super("TweenService", "TweenService");
	}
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

class MockRunService extends Instance {
	readonly RenderStepped = new RBXScriptSignal<[number]>();
	readonly Heartbeat = new RBXScriptSignal<[number]>();
	readonly Stepped = new RBXScriptSignal<[number, number]>();
	private elapsed = 0;
	private readonly renderSteps = new Map<string, (dt: number) => void>();

	constructor() {
		super("RunService", "RunService");
	}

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
		this.renderSteps.clear();
		this.RenderStepped.DisconnectAll();
		this.Heartbeat.DisconnectAll();
		this.Stepped.DisconnectAll();
	}
}

class MockGuiService extends Instance {
	SelectedObject: GuiObject | undefined = undefined;
	MenuIsOpen = false;
	readonly MenuOpened = new RBXScriptSignal<[]>();
	readonly MenuClosed = new RBXScriptSignal<[]>();
	private insetTopLeft = new Vector2(0, 0);
	private insetBottomRight = new Vector2(0, 0);

	constructor() {
		super("GuiService", "GuiService");
	}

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

class MockPlayers extends Instance {
	LocalPlayer = new MockPlayer("TestPlayer", "TestPlayer", 1);
	readonly PlayerAdded = new RBXScriptSignal<[MockPlayer]>();
	readonly PlayerRemoving = new RBXScriptSignal<[MockPlayer]>();
	constructor() {
		super("Players", "Players");
	}
	GetPlayers() {
		return [this.LocalPlayer];
	}
	GetPlayerFromCharacter(character: Instance) {
		return character === this.LocalPlayer.Character ? this.LocalPlayer : undefined;
	}
}

export const UserInputService = new MockUserInputService();
export const TweenService = new MockTweenService();
export const RunService = new MockRunService();
export const GuiService = new MockGuiService();
export const Players = new MockPlayers();
export const ReplicatedStorage = new Folder("ReplicatedStorage");
export const StarterGui = new Folder("StarterGui");
export const Lighting = new Folder("Lighting");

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

class MockWorkspace extends Instance {
	private _currentCamera = new MockCamera();
	Gravity = 196.2;
	constructor() {
		super("Workspace", "Workspace");
	}
	get CurrentCamera(): MockCamera {
		return this._currentCamera;
	}
	set CurrentCamera(cam: MockCamera) {
		if (this._currentCamera === cam) return;
		this._currentCamera = cam;
		this._notifyPropertyChanged("CurrentCamera");
	}
	Raycast(_origin: Vector3, _direction: Vector3, _params?: RaycastParams) {
		return undefined;
	}
}

export const Workspace = new MockWorkspace();

export const services = {
	Workspace,
	UserInputService,
	TweenService,
	RunService,
	GuiService,
	Players,
	ReplicatedStorage,
	StarterGui,
	Lighting,
};

class MockUserGameSettings extends Instance {
	RotationType: EnumItem = Enum.RotationType.MovementRelative;
	MouseSensitivity = 1;
	constructor() {
		super("UserGameSettings", "UserGameSettings");
	}
}
export const userGameSettings = new MockUserGameSettings();

function lookupService(name: string) {
	return Object.hasOwn(services, name) ? services[name as keyof typeof services] : undefined;
}

export const game = { Workspace, GetService: lookupService, FindFirstChild: lookupService };

// Keep service identity stable for cached imports, while replacing per-run state.
export function resetServices(): void {
	for (const service of Object.values(services)) service.Destroy();
	UserInputService.reset();
	RunService.reset();
	GuiService.SelectedObject = undefined;
	GuiService.MenuIsOpen = false;
	GuiService.setGuiInset(Vector2.zero, Vector2.zero);
	Players.LocalPlayer.Character.Destroy();
	Players.LocalPlayer.Destroy();
	Players.LocalPlayer = new MockPlayer();
	Workspace.CurrentCamera.Destroy();
	Workspace.CurrentCamera = new MockCamera();
	Workspace.Gravity = 196.2;
	userGameSettings.Destroy();
	userGameSettings.MouseSensitivity = 1;
	userGameSettings.RotationType = Enum.RotationType.MovementRelative;
}
