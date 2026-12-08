// Experimental CSS backdrop-filter: blur(Npx) engine for Roblox GUI.
// Uses Lighting DepthOfFieldEffect + Camera-plane Glass quads projected to each GuiObject's screen rect.
// shortcut: Roblox's native UIBlur is not yet active on live clients (confirmed by staff Nov 2026);
// upgrade to native UIBlur once Roblox flips UIBlur out of internal development.
// Limitations: requires Roblox Graphics Quality >= 8 and blurs the 3D world behind the panel (not 2D ScreenGuis).
import { Lighting, RunService, Workspace } from "@rbxts/services";
import { parseLength, splitTop, trim, type LenContext } from "../css/values";

const DEPTH = 0.25;
const DOF_NAME = "__HulaBackdropBlurDoF";
const FOLDER_NAME = "__HulaBackdropBlur";
let nextManagerId = 1;

interface BlurEntry {
	gui: GuiObject;
	blurPx: number;
	cornerRadiusPx: number;
	part?: Part;
	mesh?: SpecialMesh;
	hidden?: boolean;
	lastX0?: number;
	lastY0?: number;
	lastX1?: number;
	lastY1?: number;
}

const DEFAULT_CTX: LenContext = { em: 16, rem: 16, vw: 1280, vh: 720 };

/** Parses CSS `backdrop-filter: blur(12px)` (or `-webkit-backdrop-filter`) into blur radius in px, or 0 if none. */
export function parseBackdropBlur(value: string | undefined, ctx: LenContext = DEFAULT_CTX): number {
	if (value === undefined) return 0;
	const raw = trim(value).lower();
	if (raw === "" || raw === "none") return 0;
	for (const tok of splitTop(raw, " ")) {
		const [inner] = tok.match("^blur%((.-)%)$");
		if (inner !== undefined) {
			const clean = trim(tostring(inner));
			const len = parseLength(clean, ctx);
			if (len !== undefined && len.px > 0) return len.px;
			const num = tonumber(clean);
			if (num !== undefined && num > 0) return num;
		}
	}
	return 0;
}

function isGuiVisible(gui: GuiObject): boolean {
	if (gui.Parent === undefined) return false;
	const size = gui.AbsoluteSize;
	if (size.X <= 2 || size.Y <= 2) return false;
	let cur: Instance | undefined = gui;
	while (cur !== undefined) {
		if (cur.IsA("GuiObject") && !cur.Visible) return false;
		if (cur.IsA("LayerCollector") && !cur.Enabled) return false;
		cur = cur.Parent;
	}
	return true;
}

function intersectCamPlane(ray: Ray, camLook: Vector3, depth: number): Vector3 {
	const denom = math.max(ray.Direction.Dot(camLook), 0.001);
	return ray.Origin.add(ray.Direction.mul(depth / denom));
}

function createGlassQuad(parent: Instance): [Part, SpecialMesh] {
	const part = new Instance("Part");
	part.Name = "BackdropBlurQuad";
	part.Anchored = true;
	part.CanCollide = false;
	part.CanQuery = false;
	part.CanTouch = false;
	part.CastShadow = false;
	part.Material = Enum.Material.Glass;
	part.Color = Color3.fromRGB(0, 0, 0);
	part.Transparency = 1;
	part.Reflectance = 0;
	// Keep Part.Size constant forever (1x1x0.05) and scale purely via SpecialMesh.Scale (pure GPU transform, zero BVH/geometry rebuild per frame!).
	part.Size = new Vector3(1, 1, 0.05);
	part.CFrame = new CFrame(0, -1e6, 0);

	// Zero Z scale collapses all 4 grazing-angle side faces so they cannot catch bright sky/sun rim reflections.
	const mesh = new Instance("SpecialMesh");
	mesh.MeshType = Enum.MeshType.Brick;
	mesh.Scale = new Vector3(0.1, 0.1, 0);
	mesh.Parent = part;

	part.Parent = parent;
	return [part, mesh];
}

/**
 * Document-scoped experimental backdrop blur manager owned by DocumentRegistry.
 * Opt-in via `experimentalBackdropBlur` (or `doc.blur.setEnabled(true)`).
 * Zero overhead when disabled: creates no Lighting effects, Camera parts, or RenderStep bindings.
 */
export class BackdropBlurManager {
	private enabled: boolean;
	private readonly bindName: string;
	private readonly entries = new Map<GuiObject, BlurEntry>();
	private readonly listeners = new Set<(enabled: boolean) => void>();
	private dof: DepthOfFieldEffect | undefined;
	private folder: Folder | undefined;
	private bound = false;
	private lastCamCf: CFrame | undefined;
	private lastCamFov = -1;
	private lastDofEnabled = false;
	private lastDofIntensity = -1;

	constructor(enabled = false) {
		this.enabled = enabled;
		this.bindName = `__HulaBackdropBlur_${nextManagerId}`;
		nextManagerId += 1;
	}

	/** Returns whether experimental backdrop blur is currently enabled. */
	isEnabled(): boolean {
		return this.enabled;
	}

	/** Enables or disables experimental backdrop blur live, immediately syncing Camera quads and Lighting DoF. */
	setEnabled(enabled: boolean): void {
		if (this.enabled === enabled) return;
		this.enabled = enabled;
		this.sync();
		for (const fn of this.listeners) fn(enabled);
	}

	/** Subscribes to enabled/disabled state changes (returns unsubscribe function). */
	subscribe(fn: (enabled: boolean) => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	/** Registers a GuiObject that declares CSS `backdrop-filter: blur(...)`. Returns cleanup function. */
	register(gui: GuiObject, blurPx: number, cornerRadiusPx = 0): () => void {
		if (blurPx <= 0) return () => {};
		const existing = this.entries.get(gui);
		if (existing !== undefined) {
			existing.blurPx = blurPx;
			existing.cornerRadiusPx = cornerRadiusPx;
		} else {
			this.entries.set(gui, { gui, blurPx, cornerRadiusPx });
		}
		this.sync();

		let active = true;
		return () => {
			if (!active) return;
			active = false;
			const entry = this.entries.get(gui);
			if (entry !== undefined) {
				entry.part?.Destroy();
				entry.part = undefined;
				this.entries.delete(gui);
			}
			this.sync();
		};
	}

	private shouldRun(): boolean {
		return this.enabled && this.entries.size() > 0;
	}

	private sync(): void {
		if (!this.shouldRun()) {
			this.teardownRuntime();
			return;
		}
		this.ensureRuntime();
	}

	private ensureRuntime(): void {
		const cam = Workspace.CurrentCamera;
		if (this.folder === undefined || this.folder.Parent === undefined) {
			this.folder?.Destroy();
			const folder = new Instance("Folder");
			folder.Name = FOLDER_NAME;
			if (cam !== undefined) folder.Parent = cam;
			this.folder = folder;
		} else if (cam !== undefined && this.folder.Parent !== cam) {
			this.folder.Parent = cam;
		}

		if (this.dof === undefined || this.dof.Parent === undefined) {
			this.dof?.Destroy();
			const dof = new Instance("DepthOfFieldEffect");
			dof.Name = DOF_NAME;
			dof.FarIntensity = 0;
			dof.InFocusRadius = 50;
			dof.FocusDistance = 50.6;
			dof.NearIntensity = 0.75;
			dof.Enabled = false;
			pcall(() => {
				dof.Parent = Lighting;
			});
			this.dof = dof;
		}

		if (this.folder !== undefined) {
			for (const [, entry] of this.entries) {
				if (entry.part === undefined || entry.part.Parent !== this.folder) {
					entry.part?.Destroy();
					const [part, mesh] = createGlassQuad(this.folder);
					entry.part = part;
					entry.mesh = mesh;
					entry.hidden = true;
					entry.lastX0 = undefined;
				}
			}
		}

		if (!this.bound) {
			const [ok] = pcall(() => {
				RunService.BindToRenderStep(this.bindName, Enum.RenderPriority.Camera.Value + 1, () => this.updateFrame());
			});
			if (ok) this.bound = true;
		}
	}

	private teardownRuntime(): void {
		if (this.bound) {
			pcall(() => RunService.UnbindFromRenderStep(this.bindName));
			this.bound = false;
		}
		for (const [, entry] of this.entries) {
			entry.part?.Destroy();
			entry.part = undefined;
			entry.mesh = undefined;
			entry.hidden = undefined;
			entry.lastX0 = undefined;
		}
		this.lastCamCf = undefined;
		this.lastCamFov = -1;
		this.lastDofEnabled = false;
		this.lastDofIntensity = -1;
		if (this.folder !== undefined) {
			this.folder.Destroy();
			this.folder = undefined;
		}
		if (this.dof !== undefined) {
			this.dof.Destroy();
			this.dof = undefined;
		}
	}

	private updateFrame(): void {
		if (!this.enabled || this.entries.size() === 0) return;
		const cam = Workspace.CurrentCamera;
		if (cam === undefined) {
			if (this.dof !== undefined) this.dof.Enabled = false;
			return;
		}
		if (this.folder !== undefined && this.folder.Parent !== cam) {
			this.folder.Parent = cam;
		}

		const camCf = cam.CFrame;
		const camFov = cam.FieldOfView;
		const camChanged = this.lastCamCf === undefined || this.lastCamCf !== camCf || this.lastCamFov !== camFov;
		this.lastCamCf = camCf;
		this.lastCamFov = camFov;

		const camLook = camCf.LookVector;
		const camRight = camCf.RightVector;
		const camUp = camCf.UpVector;

		let anyVisible = false;
		let maxIntensity = 0;

		for (const [gui, entry] of this.entries) {
			if ((entry.part === undefined || entry.mesh === undefined) && this.folder !== undefined) {
				entry.part?.Destroy();
				const [part, mesh] = createGlassQuad(this.folder);
				entry.part = part;
				entry.mesh = mesh;
				entry.hidden = true;
				entry.lastX0 = undefined;
			}
			const part = entry.part;
			const mesh = entry.mesh;
			if (part === undefined || mesh === undefined) continue;

			if (!isGuiVisible(gui)) {
				if (entry.hidden !== true) {
					part.Transparency = 1;
					part.CFrame = new CFrame(0, -1e6, 0);
					entry.hidden = true;
					entry.lastX0 = undefined;
				}
				continue;
			}

			const pos = gui.AbsolutePosition;
			const size = gui.AbsoluteSize;
			// Inset inside rounded corners so Near-field DoF CoC bleed stays tucked behind the card border.
			const inset = math.clamp(math.floor(entry.cornerRadiusPx * 0.5), 4, 8);
			const x0 = math.round(pos.X + inset);
			const y0 = math.round(pos.Y + inset);
			const x1 = math.round(pos.X + size.X - inset);
			const y1 = math.round(pos.Y + size.Y - inset);

			if (x1 <= x0 || y1 <= y0) {
				if (entry.hidden !== true) {
					part.Transparency = 1;
					part.CFrame = new CFrame(0, -1e6, 0);
					entry.hidden = true;
					entry.lastX0 = undefined;
				}
				continue;
			}

			anyVisible = true;
			maxIntensity = math.max(maxIntensity, math.clamp((entry.blurPx / 24) * 0.65, 0.04, 0.65));

			// Skip all 4 raycasts and 3D transforms when neither camera nor GUI rect moved!
			if (
				!camChanged &&
				entry.hidden === false &&
				entry.lastX0 === x0 &&
				entry.lastY0 === y0 &&
				entry.lastX1 === x1 &&
				entry.lastY1 === y1
			) {
				continue;
			}

			entry.lastX0 = x0;
			entry.lastY0 = y0;
			entry.lastX1 = x1;
			entry.lastY1 = y1;

			// GuiObject.AbsolutePosition is always in GUI-inset space (even when ScreenGui.IgnoreGuiInset = true),
			// so Camera:ScreenPointToRay aligns pixel-for-pixel with the GuiObject in both IgnoreGuiInset modes.
			const rayTL = cam.ScreenPointToRay(x0, y0, 0);
			const rayTR = cam.ScreenPointToRay(x1, y0, 0);
			const rayBL = cam.ScreenPointToRay(x0, y1, 0);
			const rayBR = cam.ScreenPointToRay(x1, y1, 0);

			const pTL = intersectCamPlane(rayTL, camLook, DEPTH);
			const pTR = intersectCamPlane(rayTR, camLook, DEPTH);
			const pBL = intersectCamPlane(rayBL, camLook, DEPTH);
			const pBR = intersectCamPlane(rayBR, camLook, DEPTH);

			const center = pTL.add(pBR).mul(0.5);
			const w = pTR.sub(pTL).Magnitude;
			const h = pTL.sub(pBL).Magnitude;

			// Scale via SpecialMesh.Scale (pure GPU scale, zero Part.Size collision/BVH rebuild!)
			mesh.Scale = new Vector3(math.max(w, 0.002), math.max(h, 0.002), 0);
			part.CFrame = CFrame.fromMatrix(center, camRight, camUp);
			if (entry.hidden !== false) {
				part.Transparency = 0.995;
				entry.hidden = false;
			}
		}

		if (this.dof !== undefined) {
			if (this.lastDofEnabled !== anyVisible) {
				this.dof.Enabled = anyVisible;
				this.lastDofEnabled = anyVisible;
			}
			if (anyVisible && math.abs(this.lastDofIntensity - maxIntensity) > 0.001) {
				this.dof.NearIntensity = maxIntensity;
				this.lastDofIntensity = maxIntensity;
			}
		}
	}

	dispose(): void {
		this.teardownRuntime();
		this.entries.clear();
		this.listeners.clear();
	}
}
