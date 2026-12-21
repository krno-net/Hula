// Imperative multi-agent AI cursor & component highlight overlay for Hula.
// Renders dashed/dotted component bounding boxes, corner handles, floating status/loading pills,
// smooth-gliding multiplayer cursors, and an active-agents HUD pill on a ZIndex=100 click-through layer
// with zero React re-renders of the user's UI tree.
import { RunService } from "@rbxts/services";

export type PresenceState = "looking" | "editing" | "loading" | "done" | "idle";

export interface AgentPresence {
	/** Unique identifier for this agent (e.g. "gemini", "lead", "hula-cloud"). */
	agentId: string;
	/** Display name shown inside the floating pill and cursor tag. */
	name: string;
	/** Hex accent color (e.g. "#3b82f6"). Defaults based on state or agent palette. */
	color?: string;
	/** Current visual state controlling dash style, spinner/check icon, and shimmer bar. */
	state?: PresenceState;
	/** Short status copy beside the agent name (e.g. "Inspecting", "Editing...", "Compiling..."). */
	status?: string;
	/** Optional element key matching `id`, `data-component`, or `data-hula-id` to draw a bounding box around. */
	target?: string;
	/** Optional normalized viewport X (0..1) for free-roaming cursor placement when no target is set. */
	x?: number;
	/** Optional normalized viewport Y (0..1) for free-roaming cursor placement when no target is set. */
	y?: number;
	/** Whether to render the gliding pointer cursor (defaults to true). */
	cursor?: boolean;
}

const DEFAULT_COLORS: Record<PresenceState, string> = {
	looking: "#3b82f6",
	editing: "#a855f7",
	loading: "#f59e0b",
	done: "#10b981",
	idle: "#06b6d4",
};

const DEFAULT_STATUS: Record<PresenceState, string> = {
	looking: "Inspecting",
	editing: "Editing...",
	loading: "Compiling...",
	done: "Updated",
	idle: "Active",
};

const FALLBACK_PALETTE = ["#3b82f6", "#a855f7", "#10b981", "#f59e0b", "#f43f5e", "#06b6d4"];

function parseHexColor(hex: string): Color3 {
	const cleaned = hex.sub(1, 1) === "#" ? hex.sub(2) : hex;
	if (cleaned.size() !== 6) return Color3.fromRGB(59, 130, 246);
	const r = tonumber(cleaned.sub(1, 2), 16) ?? 59;
	const g = tonumber(cleaned.sub(3, 4), 16) ?? 130;
	const b = tonumber(cleaned.sub(5, 6), 16) ?? 246;
	return Color3.fromRGB(r, g, b);
}

function resolveColorHex(agent: AgentPresence): string {
	if (agent.color !== undefined && agent.color !== "") return agent.color;
	const st = agent.state ?? "looking";
	if (DEFAULT_COLORS[st] !== undefined) return DEFAULT_COLORS[st];
	let hash = 0;
	for (let i = 1; i <= agent.agentId.size(); i++) {
		hash = (hash * 31 + string.byte(agent.agentId, i)[0]) % 100000;
	}
	return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.size()];
}

interface DashEdge {
	clip: Frame;
	dashes: Frame[];
}

interface AgentView {
	agentId: string;
	colorHex: string;
	state: PresenceState;
	// Highlight box (shown when targeting a live GuiObject)
	box: Frame;
	solidStroke: UIStroke;
	topEdge: DashEdge;
	bottomEdge: DashEdge;
	leftEdge: DashEdge;
	rightEdge: DashEdge;
	corners: [Frame, Frame, Frame, Frame];
	shimmerTrack: Frame;
	shimmerBar: Frame;
	pill: Frame;
	pillDot: Frame;
	pillSpinner: Frame;
	pillCheck: TextLabel;
	pillName: TextLabel;
	pillSep: TextLabel;
	pillStatus: TextLabel;
	lastBoxW: number;
	lastBoxH: number;
	lastDashStep: number;
	// Gliding pointer cursor
	cursorRoot: Frame;
	cursorDiamond: Frame;
	cursorTipDot: Frame;
	cursorTag: Frame;
	cursorLabel: TextLabel;
	cursorPos: Vector2;
	cursorInitialized: boolean;
}

function makeEdgeRail(parent: Instance, name: string): DashEdge {
	const clip = new Instance("Frame");
	clip.Name = name;
	clip.BackgroundTransparency = 1;
	clip.BorderSizePixel = 0;
	clip.ClipsDescendants = true;
	clip.Active = false;
	clip.Selectable = false;
	clip.Parent = parent;
	return { clip, dashes: [] };
}

function syncDashPool(
	edge: DashEdge,
	length: number,
	horizontal: boolean,
	dashLen: number,
	gapLen: number,
	color: Color3,
	phasePx: number,
) {
	const step = dashLen + gapLen;
	const needed = math.max(1, math.ceil(length / step) + 2);
	while (edge.dashes.size() < needed) {
		const seg = new Instance("Frame");
		seg.Name = "Dash";
		seg.BorderSizePixel = 0;
		seg.Active = false;
		seg.Selectable = false;
		const c = new Instance("UICorner");
		c.CornerRadius = new UDim(0, 1);
		c.Parent = seg;
		seg.Parent = edge.clip;
		edge.dashes.push(seg);
	}
	const offset = phasePx % step;
	for (let i = 0; i < edge.dashes.size(); i++) {
		const seg = edge.dashes[i];
		if (i >= needed) {
			seg.Visible = false;
			continue;
		}
		seg.Visible = true;
		seg.BackgroundColor3 = color;
		const pos = (i - 1) * step + offset;
		if (horizontal) {
			seg.Position = UDim2.fromOffset(math.floor(pos), 0);
			seg.Size = UDim2.fromOffset(dashLen, 2);
		} else {
			seg.Position = UDim2.fromOffset(0, math.floor(pos));
			seg.Size = UDim2.fromOffset(2, dashLen);
		}
	}
}

export class PresenceManager {
	private readonly targets = new Map<string, GuiObject>();
	private readonly agents = new Map<string, AgentPresence>();
	private readonly views = new Map<string, AgentView>();
	private hostFrame: Frame | undefined;
	private layer: Frame | undefined;
	private hud: Frame | undefined;
	private hudDots: Frame | undefined;
	private hudLabel: TextLabel | undefined;
	private renderConn: RBXScriptConnection | undefined;
	private elapsed = 0;

	/** Attaches the imperative ZIndex=100 overlay layer to HulaProvider's root frame. */
	attachHost(frame: Frame | undefined) {
		if (this.hostFrame === frame) return;
		this.destroyLayer();
		this.hostFrame = frame;
		if (frame === undefined) return;
		this.ensureLayer();
		this.syncViews();
		this.syncLoop();
	}

	/** Registers a mounted Hula element so AI agents can highlight it by id / data-component / data-hula-id. */
	registerTarget(key: string, gui: GuiObject) {
		this.targets.set(key, gui);
	}

	unregisterTarget(key: string, gui: GuiObject) {
		if (this.targets.get(key) === gui) this.targets.delete(key);
	}

	/** Replaces the full list of active AI agents (ideal for cloud polling or WebSocket snapshots). */
	setAgents(list: AgentPresence[]) {
		this.agents.clear();
		for (const item of list) {
			if (item.agentId !== undefined && item.agentId !== "") {
				this.agents.set(item.agentId, item);
			}
		}
		this.syncViews();
		this.syncLoop();
	}

	/** Upserts a single AI agent's presence state. */
	upsertAgent(agent: AgentPresence) {
		if (agent.agentId === undefined || agent.agentId === "") return;
		this.agents.set(agent.agentId, agent);
		this.syncViews();
		this.syncLoop();
	}

	/** Removes a single AI agent's cursor and highlight. */
	removeAgent(agentId: string) {
		this.agents.delete(agentId);
		this.syncViews();
		this.syncLoop();
	}

	/** Clears all active AI cursors and highlights. */
	clear() {
		this.agents.clear();
		this.syncViews();
		this.syncLoop();
	}

	/** Lists all currently registered component target keys (useful for inspection / tooling). */
	listTargets(limit = math.huge): string[] {
		const keys: string[] = [];
		for (const [k] of this.targets) {
			if (keys.size() >= limit) break;
			keys.push(k);
		}
		return keys;
	}

	/** Resolve a registered name for the Studio inspector without exposing the target map. */
	getTarget(key: string) {
		return this.targets.get(key);
	}

	/** Cleans up every connection, overlay frame, and map on unmount. */
	dispose() {
		this.stopLoop();
		this.destroyLayer();
		this.hostFrame = undefined;
		this.agents.clear();
		this.targets.clear();
	}

	private ensureLayer() {
		if (this.layer !== undefined || this.hostFrame === undefined) return;
		const layer = new Instance("Frame");
		layer.Name = "HulaPresenceOverlay";
		layer.Size = UDim2.fromScale(1, 1);
		layer.Position = UDim2.fromOffset(0, 0);
		layer.BackgroundTransparency = 1;
		layer.BorderSizePixel = 0;
		layer.ClipsDescendants = false;
		layer.ZIndex = 100;
		layer.Active = false;
		layer.Selectable = false;
		layer.Parent = this.hostFrame;
		this.layer = layer;

		// Bottom-right Active Agents HUD pill (shown when >= 1 agent is active)
		const hud = new Instance("Frame");
		hud.Name = "ActiveAgentsHud";
		hud.AnchorPoint = new Vector2(1, 1);
		hud.Position = new UDim2(1, -20, 1, -20);
		hud.Size = UDim2.fromOffset(0, 32);
		hud.AutomaticSize = Enum.AutomaticSize.X;
		hud.BackgroundColor3 = Color3.fromRGB(20, 23, 34);
		hud.BackgroundTransparency = 0.06;
		hud.BorderSizePixel = 0;
		hud.ZIndex = 120;
		hud.Visible = false;
		hud.Active = false;
		hud.Selectable = false;

		const hudCorner = new Instance("UICorner");
		hudCorner.CornerRadius = new UDim(0, 99);
		hudCorner.Parent = hud;

		const hudStroke = new Instance("UIStroke");
		hudStroke.Color = Color3.fromRGB(42, 47, 66);
		hudStroke.Thickness = 1;
		hudStroke.Parent = hud;

		const hudPad = new Instance("UIPadding");
		hudPad.PaddingLeft = new UDim(0, 12);
		hudPad.PaddingRight = new UDim(0, 14);
		hudPad.Parent = hud;

		const hudLayout = new Instance("UIListLayout");
		hudLayout.FillDirection = Enum.FillDirection.Horizontal;
		hudLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		hudLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		hudLayout.Padding = new UDim(0, 8);
		hudLayout.Parent = hud;

		const dots = new Instance("Frame");
		dots.Name = "Dots";
		dots.BackgroundTransparency = 1;
		dots.Size = UDim2.fromOffset(0, 10);
		dots.AutomaticSize = Enum.AutomaticSize.X;
		dots.LayoutOrder = 1;
		dots.Active = false;
		const dotsLayout = new Instance("UIListLayout");
		dotsLayout.FillDirection = Enum.FillDirection.Horizontal;
		dotsLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		dotsLayout.Padding = new UDim(0, 5);
		dotsLayout.Parent = dots;
		dots.Parent = hud;

		const lbl = new Instance("TextLabel");
		lbl.Name = "Count";
		lbl.BackgroundTransparency = 1;
		lbl.AutomaticSize = Enum.AutomaticSize.X;
		lbl.Size = UDim2.fromOffset(0, 16);
		lbl.FontFace = Font.fromEnum(Enum.Font.BuilderSansBold);
		lbl.TextSize = 12;
		lbl.TextColor3 = Color3.fromRGB(228, 228, 231);
		lbl.Text = "";
		lbl.LayoutOrder = 2;
		lbl.Active = false;
		lbl.Parent = hud;

		hud.Parent = layer;
		this.hud = hud;
		this.hudDots = dots;
		this.hudLabel = lbl;
	}

	private destroyLayer() {
		for (const [, view] of this.views) {
			view.box.Destroy();
			view.cursorRoot.Destroy();
		}
		this.views.clear();
		if (this.layer !== undefined) {
			this.layer.Destroy();
			this.layer = undefined;
		}
		this.hud = undefined;
		this.hudDots = undefined;
		this.hudLabel = undefined;
	}

	private createView(agentId: string): AgentView {
		const parent = this.layer!;

		// --- Highlight Box ---
		const box = new Instance("Frame");
		box.Name = `AIHighlight_${agentId}`;
		box.BackgroundTransparency = 0.91;
		box.BorderSizePixel = 0;
		box.ZIndex = 105;
		box.Visible = false;
		box.Active = false;
		box.Selectable = false;
		const boxCorner = new Instance("UICorner");
		boxCorner.CornerRadius = new UDim(0, 10);
		boxCorner.Parent = box;

		const solidStroke = new Instance("UIStroke");
		solidStroke.Thickness = 1.5;
		solidStroke.Enabled = false;
		solidStroke.Parent = box;

		const topEdge = makeEdgeRail(box, "TopDash");
		const bottomEdge = makeEdgeRail(box, "BottomDash");
		const leftEdge = makeEdgeRail(box, "LeftDash");
		const rightEdge = makeEdgeRail(box, "RightDash");

		// 4 crisp corner handles matching Figma AI Highlight Box (27:1106)
		const makeCorner = (name: string) => {
			const h = new Instance("Frame");
			h.Name = name;
			h.Size = UDim2.fromOffset(6, 6);
			h.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
			h.BorderSizePixel = 0;
			h.ZIndex = 107;
			h.Active = false;
			h.Selectable = false;
			const c = new Instance("UICorner");
			c.CornerRadius = new UDim(0, 2);
			c.Parent = h;
			const s = new Instance("UIStroke");
			s.Name = "Stroke";
			s.Thickness = 1.5;
			s.Parent = h;
			h.Parent = box;
			return h;
		};
		const corners: [Frame, Frame, Frame, Frame] = [
			makeCorner("CornerTL"),
			makeCorner("CornerTR"),
			makeCorner("CornerBL"),
			makeCorner("CornerBR"),
		];

		// Top shimmer bar for "loading" / compiling state
		const shimmerTrack = new Instance("Frame");
		shimmerTrack.Name = "ShimmerTrack";
		shimmerTrack.BackgroundTransparency = 1;
		shimmerTrack.BorderSizePixel = 0;
		shimmerTrack.ClipsDescendants = true;
		shimmerTrack.ZIndex = 108;
		shimmerTrack.Visible = false;
		shimmerTrack.Active = false;
		const shimmerBar = new Instance("Frame");
		shimmerBar.Name = "ShimmerBar";
		shimmerBar.BorderSizePixel = 0;
		shimmerBar.Active = false;
		const sc = new Instance("UICorner");
		sc.CornerRadius = new UDim(0, 2);
		sc.Parent = shimmerBar;
		shimmerBar.Parent = shimmerTrack;
		shimmerTrack.Parent = box;

		// Floating Agent Pill docked to top-left (matching 27:1034)
		const pill = new Instance("Frame");
		pill.Name = "AgentPill";
		pill.Size = UDim2.fromOffset(0, 24);
		pill.AutomaticSize = Enum.AutomaticSize.X;
		pill.BorderSizePixel = 0;
		pill.ZIndex = 110;
		pill.Active = false;
		pill.Selectable = false;
		const pillCorner = new Instance("UICorner");
		pillCorner.CornerRadius = new UDim(0, 6);
		pillCorner.Parent = pill;
		const pillPad = new Instance("UIPadding");
		pillPad.PaddingLeft = new UDim(0, 8);
		pillPad.PaddingRight = new UDim(0, 9);
		pillPad.Parent = pill;
		const pillLayout = new Instance("UIListLayout");
		pillLayout.FillDirection = Enum.FillDirection.Horizontal;
		pillLayout.VerticalAlignment = Enum.VerticalAlignment.Center;
		pillLayout.SortOrder = Enum.SortOrder.LayoutOrder;
		pillLayout.Padding = new UDim(0, 5);
		pillLayout.Parent = pill;

		const pillDot = new Instance("Frame");
		pillDot.Name = "Dot";
		pillDot.Size = UDim2.fromOffset(6, 6);
		pillDot.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		pillDot.BorderSizePixel = 0;
		pillDot.LayoutOrder = 1;
		pillDot.Active = false;
		const dotCorner = new Instance("UICorner");
		dotCorner.CornerRadius = new UDim(0, 99);
		dotCorner.Parent = pillDot;
		pillDot.Parent = pill;

		// Rotating spinner ring built with pure Roblox Frames + UIGradient (0 external assets, 0 tofu)
		const pillSpinner = new Instance("Frame");
		pillSpinner.Name = "Spinner";
		pillSpinner.Size = UDim2.fromOffset(11, 11);
		pillSpinner.BackgroundTransparency = 1;
		pillSpinner.LayoutOrder = 1;
		pillSpinner.Visible = false;
		pillSpinner.Active = false;
		const spinCorner = new Instance("UICorner");
		spinCorner.CornerRadius = new UDim(0, 99);
		spinCorner.Parent = pillSpinner;
		const spinStroke = new Instance("UIStroke");
		spinStroke.Color = Color3.fromRGB(255, 255, 255);
		spinStroke.Thickness = 2;
		const spinGrad = new Instance("UIGradient");
		spinGrad.Transparency = new NumberSequence([
			new NumberSequenceKeypoint(0, 0),
			new NumberSequenceKeypoint(0.45, 0.15),
			new NumberSequenceKeypoint(0.75, 0.78),
			new NumberSequenceKeypoint(1, 0.85),
		]);
		spinGrad.Parent = spinStroke;
		spinStroke.Parent = pillSpinner;
		pillSpinner.Parent = pill;

		const pillCheck = new Instance("TextLabel");
		pillCheck.Name = "Check";
		pillCheck.BackgroundTransparency = 1;
		pillCheck.Size = UDim2.fromOffset(11, 14);
		pillCheck.FontFace = Font.fromEnum(Enum.Font.BuilderSansBold);
		pillCheck.TextSize = 12;
		pillCheck.TextColor3 = Color3.fromRGB(255, 255, 255);
		pillCheck.Text = "√";
		pillCheck.LayoutOrder = 1;
		pillCheck.Visible = false;
		pillCheck.Active = false;
		pillCheck.Parent = pill;

		const pillName = new Instance("TextLabel");
		pillName.Name = "AgentName";
		pillName.BackgroundTransparency = 1;
		pillName.AutomaticSize = Enum.AutomaticSize.X;
		pillName.Size = UDim2.fromOffset(0, 16);
		pillName.FontFace = Font.fromEnum(Enum.Font.BuilderSansBold);
		pillName.TextSize = 12;
		pillName.TextColor3 = Color3.fromRGB(255, 255, 255);
		pillName.LayoutOrder = 2;
		pillName.Active = false;
		pillName.Parent = pill;

		const pillSep = new Instance("TextLabel");
		pillSep.Name = "Sep";
		pillSep.BackgroundTransparency = 1;
		pillSep.AutomaticSize = Enum.AutomaticSize.X;
		pillSep.Size = UDim2.fromOffset(0, 16);
		pillSep.FontFace = Font.fromEnum(Enum.Font.BuilderSansMedium);
		pillSep.TextSize = 12;
		pillSep.TextColor3 = Color3.fromRGB(255, 255, 255);
		pillSep.TextTransparency = 0.35;
		pillSep.Text = "·";
		pillSep.LayoutOrder = 3;
		pillSep.Active = false;
		pillSep.Parent = pill;

		const pillStatus = new Instance("TextLabel");
		pillStatus.Name = "Status";
		pillStatus.BackgroundTransparency = 1;
		pillStatus.AutomaticSize = Enum.AutomaticSize.X;
		pillStatus.Size = UDim2.fromOffset(0, 16);
		pillStatus.FontFace = Font.fromEnum(Enum.Font.BuilderSansMedium);
		pillStatus.TextSize = 12;
		pillStatus.TextColor3 = Color3.fromRGB(255, 255, 255);
		pillStatus.TextTransparency = 0.08;
		pillStatus.LayoutOrder = 4;
		pillStatus.Active = false;
		pillStatus.Parent = pill;

		pill.Parent = box;
		box.Parent = parent;

		// --- Gliding AI Pointer Cursor (matching 27:1055) ---
		const cursorRoot = new Instance("Frame");
		cursorRoot.Name = `AICursor_${agentId}`;
		cursorRoot.Size = UDim2.fromOffset(1, 1);
		cursorRoot.BackgroundTransparency = 1;
		cursorRoot.BorderSizePixel = 0;
		cursorRoot.ZIndex = 115;
		cursorRoot.Visible = false;
		cursorRoot.Active = false;
		cursorRoot.Selectable = false;

		// Crisp white-outlined rotated pointer diamond + pinpoint hotspot dot
		const cursorDiamond = new Instance("Frame");
		cursorDiamond.Name = "PointerTip";
		cursorDiamond.Size = UDim2.fromOffset(10, 10);
		cursorDiamond.Position = UDim2.fromOffset(1, 1);
		cursorDiamond.Rotation = 45;
		cursorDiamond.BorderSizePixel = 0;
		cursorDiamond.ZIndex = 116;
		cursorDiamond.Active = false;
		const dCorner = new Instance("UICorner");
		dCorner.CornerRadius = new UDim(0, 2);
		dCorner.Parent = cursorDiamond;
		const dStroke = new Instance("UIStroke");
		dStroke.Color = Color3.fromRGB(255, 255, 255);
		dStroke.Thickness = 1.6;
		dStroke.Parent = cursorDiamond;
		cursorDiamond.Parent = cursorRoot;

		const cursorTipDot = new Instance("Frame");
		cursorTipDot.Name = "Hotspot";
		cursorTipDot.Size = UDim2.fromOffset(5, 5);
		cursorTipDot.Position = UDim2.fromOffset(-1, -1);
		cursorTipDot.BackgroundColor3 = Color3.fromRGB(255, 255, 255);
		cursorTipDot.BorderSizePixel = 0;
		cursorTipDot.ZIndex = 117;
		cursorTipDot.Active = false;
		const tdCorner = new Instance("UICorner");
		tdCorner.CornerRadius = new UDim(0, 99);
		tdCorner.Parent = cursorTipDot;
		cursorTipDot.Parent = cursorRoot;

		const cursorTag = new Instance("Frame");
		cursorTag.Name = "CursorTag";
		cursorTag.Position = UDim2.fromOffset(12, 12);
		cursorTag.Size = UDim2.fromOffset(0, 20);
		cursorTag.AutomaticSize = Enum.AutomaticSize.X;
		cursorTag.BorderSizePixel = 0;
		cursorTag.ZIndex = 116;
		cursorTag.Active = false;
		const ctCorner = new Instance("UICorner");
		ctCorner.CornerRadius = new UDim(0, 6);
		ctCorner.Parent = cursorTag;
		const ctStroke = new Instance("UIStroke");
		ctStroke.Color = Color3.fromRGB(255, 255, 255);
		ctStroke.Transparency = 0.72;
		ctStroke.Thickness = 1;
		ctStroke.Parent = cursorTag;
		const ctPad = new Instance("UIPadding");
		ctPad.PaddingLeft = new UDim(0, 7);
		ctPad.PaddingRight = new UDim(0, 7);
		ctPad.Parent = cursorTag;

		const cursorLabel = new Instance("TextLabel");
		cursorLabel.Name = "Label";
		cursorLabel.BackgroundTransparency = 1;
		cursorLabel.AutomaticSize = Enum.AutomaticSize.X;
		cursorLabel.Size = UDim2.fromOffset(0, 20);
		cursorLabel.FontFace = Font.fromEnum(Enum.Font.BuilderSansBold);
		cursorLabel.TextSize = 11;
		cursorLabel.TextColor3 = Color3.fromRGB(255, 255, 255);
		cursorLabel.Active = false;
		cursorLabel.Parent = cursorTag;

		cursorTag.Parent = cursorRoot;
		cursorRoot.Parent = parent;

		return {
			agentId,
			colorHex: "",
			state: "looking",
			box,
			solidStroke,
			topEdge,
			bottomEdge,
			leftEdge,
			rightEdge,
			corners,
			shimmerTrack,
			shimmerBar,
			pill,
			pillDot,
			pillSpinner,
			pillCheck,
			pillName,
			pillSep,
			pillStatus,
			lastBoxW: -1,
			lastBoxH: -1,
			lastDashStep: -1,
			cursorRoot,
			cursorDiamond,
			cursorTipDot,
			cursorTag,
			cursorLabel,
			cursorPos: new Vector2(0, 0),
			cursorInitialized: false,
		};
	}

	private syncViews() {
		if (this.layer === undefined) return;

		// Remove views for departed agents
		const stale: string[] = [];
		for (const [id] of this.views) {
			if (!this.agents.has(id)) stale.push(id);
		}
		for (const id of stale) {
			const v = this.views.get(id);
			if (v !== undefined) {
				v.box.Destroy();
				v.cursorRoot.Destroy();
			}
			this.views.delete(id);
		}

		// Create or style views for active agents
		for (const [id, agent] of this.agents) {
			let view = this.views.get(id);
			if (view === undefined) {
				view = this.createView(id);
				this.views.set(id, view);
			}
			const st = agent.state ?? "looking";
			const hex = resolveColorHex(agent);
			const color = parseHexColor(hex);
			view.state = st;
			view.colorHex = hex;

			view.box.BackgroundColor3 = color;
			view.solidStroke.Color = color;
			view.solidStroke.Enabled = st === "done";
			view.shimmerBar.BackgroundColor3 = color;
			view.shimmerTrack.Visible = st === "loading";
			view.pill.BackgroundColor3 = color;
			view.cursorDiamond.BackgroundColor3 = color;
			view.cursorTag.BackgroundColor3 = color;

			for (const corner of view.corners) {
				const stroke = corner.FindFirstChild("Stroke");
				if (stroke !== undefined && stroke.IsA("UIStroke")) stroke.Color = color;
			}

			const showSpin = st === "editing" || st === "loading";
			view.pillDot.Visible = !showSpin && st !== "done";
			view.pillSpinner.Visible = showSpin;
			view.pillCheck.Visible = st === "done";

			const statusText = agent.status ?? DEFAULT_STATUS[st] ?? "";
			view.pillName.Text = agent.name;
			view.pillSep.Visible = statusText !== "";
			view.pillStatus.Visible = statusText !== "";
			view.pillStatus.Text = statusText;
			view.cursorLabel.Text = agent.name;
		}

		this.syncHud();
		this.step(0);
	}

	private syncHud() {
		if (this.hud === undefined || this.hudDots === undefined || this.hudLabel === undefined) return;
		const count = this.agents.size();
		this.hud.Visible = count > 0;
		if (count === 0) return;

		for (const child of this.hudDots.GetChildren()) {
			if (child.IsA("Frame")) child.Destroy();
		}
		let shown = 0;
		for (const [, agent] of this.agents) {
			if (shown >= 5) break;
			const d = new Instance("Frame");
			d.Name = "Dot";
			d.Size = UDim2.fromOffset(8, 8);
			d.BackgroundColor3 = parseHexColor(resolveColorHex(agent));
			d.BorderSizePixel = 0;
			d.Active = false;
			const c = new Instance("UICorner");
			c.CornerRadius = new UDim(0, 99);
			c.Parent = d;
			d.Parent = this.hudDots;
			shown++;
		}
		this.hudLabel.Text = count === 1 ? "1 agent active" : `${count} agents active`;
	}

	private syncLoop() {
		if (this.agents.size() > 0 && this.layer !== undefined) {
			if (this.renderConn === undefined) {
				this.renderConn = RunService.RenderStepped.Connect((dt) => this.step(dt));
			}
		} else {
			this.stopLoop();
		}
	}

	private stopLoop() {
		if (this.renderConn !== undefined) {
			this.renderConn.Disconnect();
			this.renderConn = undefined;
		}
	}

	private step(dt: number) {
		if (this.layer === undefined) return;
		this.elapsed += dt;
		const origin = this.layer.AbsolutePosition;
		const viewSize = this.layer.AbsoluteSize;
		const spinDeg = (this.elapsed * 260) % 360;
		const marchPx = this.elapsed * 22;

		for (const [id, agent] of this.agents) {
			const view = this.views.get(id);
			if (view === undefined) continue;

			const st = view.state;
			const color = parseHexColor(view.colorHex);
			const targetGui = agent.target !== undefined ? this.targets.get(agent.target) : undefined;
			const hasBox =
				targetGui !== undefined &&
				targetGui.Parent !== undefined &&
				targetGui.AbsoluteSize.X > 1 &&
				targetGui.AbsoluteSize.Y > 1;

			let desiredCursor: Vector2 | undefined;

			if (hasBox && targetGui !== undefined) {
				const pad = 4;
				const relX = math.round(targetGui.AbsolutePosition.X - origin.X) - pad;
				const relY = math.round(targetGui.AbsolutePosition.Y - origin.Y) - pad;
				const w = math.round(targetGui.AbsoluteSize.X) + pad * 2;
				const h = math.round(targetGui.AbsoluteSize.Y) + pad * 2;

				view.box.Visible = true;
				view.box.Position = UDim2.fromOffset(relX, relY);
				view.box.Size = UDim2.fromOffset(w, h);

				// Flip pill inside top-left if target is near the top edge of viewport
				if (relY < 32) {
					view.pill.Position = UDim2.fromOffset(6, 6);
				} else {
					view.pill.Position = UDim2.fromOffset(0, -30);
				}

				// Position 4 corner handles
				view.corners[0].Position = UDim2.fromOffset(-3, -3);
				view.corners[1].Position = UDim2.fromOffset(w - 3, -3);
				view.corners[2].Position = UDim2.fromOffset(-3, h - 3);
				view.corners[3].Position = UDim2.fromOffset(w - 3, h - 3);

				// Dashed / dotted borders (hidden when "done" uses crisp solid UIStroke)
				const useDashes = st !== "done";
				view.topEdge.clip.Visible = useDashes;
				view.bottomEdge.clip.Visible = useDashes;
				view.leftEdge.clip.Visible = useDashes;
				view.rightEdge.clip.Visible = useDashes;

				if (useDashes) {
					const dashLen = st === "loading" ? 3 : 6;
					const gapLen = 4;
					const animate = st === "editing" || st === "loading";
					const phase = animate ? marchPx : 0;

					view.topEdge.clip.Position = UDim2.fromOffset(4, 0);
					view.topEdge.clip.Size = UDim2.fromOffset(math.max(0, w - 8), 2);
					view.bottomEdge.clip.Position = UDim2.fromOffset(4, h - 2);
					view.bottomEdge.clip.Size = UDim2.fromOffset(math.max(0, w - 8), 2);
					view.leftEdge.clip.Position = UDim2.fromOffset(0, 4);
					view.leftEdge.clip.Size = UDim2.fromOffset(2, math.max(0, h - 8));
					view.rightEdge.clip.Position = UDim2.fromOffset(w - 2, 4);
					view.rightEdge.clip.Size = UDim2.fromOffset(2, math.max(0, h - 8));

					const needsRedraw =
						animate || view.lastBoxW !== w || view.lastBoxH !== h || view.lastDashStep !== dashLen;
					if (needsRedraw) {
						syncDashPool(view.topEdge, math.max(0, w - 8), true, dashLen, gapLen, color, phase);
						syncDashPool(view.bottomEdge, math.max(0, w - 8), true, dashLen, gapLen, color, -phase + 1000);
						syncDashPool(view.leftEdge, math.max(0, h - 8), false, dashLen, gapLen, color, -phase + 1000);
						syncDashPool(view.rightEdge, math.max(0, h - 8), false, dashLen, gapLen, color, phase);
						view.lastBoxW = w;
						view.lastBoxH = h;
						view.lastDashStep = dashLen;
					}
				}

				// Animate top shimmer bar on "loading"
				if (st === "loading") {
					const trackW = math.max(0, w - 12);
					const barW = math.max(24, math.round(trackW * 0.38));
					const wave = (math.sin(this.elapsed * 3.4) + 1) * 0.5;
					view.shimmerTrack.Position = UDim2.fromOffset(6, 0);
					view.shimmerTrack.Size = UDim2.fromOffset(trackW, 3);
					view.shimmerBar.Size = UDim2.fromOffset(barW, 3);
					view.shimmerBar.Position = UDim2.fromOffset(math.round(wave * math.max(0, trackW - barW)), 0);
				}

				if (view.pillSpinner.Visible) {
					view.pillSpinner.Rotation = spinDeg;
				}

				// Default cursor resting point near bottom-right of targeted component
				const cx = agent.x !== undefined ? relX + w * agent.x : relX + math.max(18, w - 42);
				const cy = agent.y !== undefined ? relY + h * agent.y : relY + math.max(14, h - 22);
				desiredCursor = new Vector2(cx, cy);
			} else {
				view.box.Visible = false;
				if (agent.x !== undefined && agent.y !== undefined && viewSize.X > 0 && viewSize.Y > 0) {
					desiredCursor = new Vector2(agent.x * viewSize.X, agent.y * viewSize.Y);
				}
			}

			// Smooth gliding cursor
			if (agent.cursor !== false && desiredCursor !== undefined) {
				view.cursorRoot.Visible = true;
				const dist = desiredCursor.sub(view.cursorPos).Magnitude;
				if (!view.cursorInitialized || dist > 700 || dt <= 0) {
					view.cursorPos = desiredCursor;
					view.cursorInitialized = true;
				} else {
					const alpha = 1 - math.exp(-14 * dt);
					view.cursorPos = view.cursorPos.Lerp(desiredCursor, alpha);
				}
				view.cursorRoot.Position = UDim2.fromOffset(math.round(view.cursorPos.X), math.round(view.cursorPos.Y));
			} else {
				view.cursorRoot.Visible = false;
			}
		}
	}
}
