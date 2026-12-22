// Document-scoped stateful registry owned by <HulaProvider>.
// Consolidates the style engine, cursor manager, icon registry, and interactive DOM registries in one class.
import { StyleEngine } from "../css/cascade";
import { createTooltipTimerState, disposeTooltipTimers, type Handle, type TooltipTimerState } from "./behaviors";
import { BackdropBlurManager } from "./blur";
import { CursorManager } from "./cursor";
import { IconRegistry } from "./icons";
import type { Opener } from "./popover";
import { PresenceManager } from "./presence";
import { ScrollManager } from "./scroll";

export class DocumentRegistry {
	engine: StyleEngine;
	viewport: Vector2;
	scale: number;
	font: Font;
	readonly mono: Font;
	readonly cursor: CursorManager;
	icons: IconRegistry;
	readonly scroll: ScrollManager;
	readonly presence: PresenceManager;
	readonly blur: BackdropBlurManager;
	randomizeNames: boolean;
	private nameSeq = 0;
	private readonly namePrefix: string;

	/** Controls by id, so <label for="id"> can activate them. */
	readonly controls = new Map<string, () => void>();
	/** Explicitly named UI subtrees that can remount without resetting their siblings. */
	readonly reloadParts = new Map<string, () => void>();
	/** Radio buttons by name: each listener hears which value of the group was picked. */
	readonly radios = new Map<string, Set<(value: string) => void>>();
	/** Dialogs, popovers and details by id, for popovertarget, commandfor and shadcn-html's dialog triggers. */
	readonly openers = new Map<string, Opener>();
	/** The last element that opened each id: an anchored popover positions itself against it. */
	readonly invokers = new Map<string, GuiObject>();
	/** <details name="x">: opening one closes the others with the same name. */
	readonly detailsGroups = new Map<string, Set<(opened: unknown) => void>>();
	/** Every element with an id, for scripts that reach elements by id (tab panels, sidebars). */
	readonly handles = new Map<string, Handle>();
	/** Popovers opened at a point (context menus), by id. */
	readonly points = new Map<string, Vector2>();
	/** .app-sidebar elements, for a .sidebar-trigger that names none. */
	readonly sidebars = new Set<Handle>();
	/** Document-owned tooltip hover timers, cancelled cleanly on dispose(). */
	readonly tooltips: TooltipTimerState = createTooltipTimerState();

	constructor(
		userAgent: string,
		sheets: string[],
		viewport: Vector2,
		scale = 1,
		font?: Font,
		icons?: IconRegistry,
		experimentalBackdropBlur = false,
		randomizeNames = false,
	) {
		this.viewport = viewport;
		this.scale = scale;
		this.engine = new StyleEngine(userAgent, sheets, viewport);
		this.font = font ?? Font.fromEnum(Enum.Font.BuilderSans);
		this.mono = Font.fromEnum(Enum.Font.RobotoMono);
		this.cursor = new CursorManager();
		this.icons = icons ?? new IconRegistry();
		this.scroll = new ScrollManager();
		this.presence = new PresenceManager();
		this.blur = new BackdropBlurManager(experimentalBackdropBlur);
		this.randomizeNames = randomizeNames;
		this.namePrefix = `_${string.format("%06x", math.random(0x100000, 0xffffff))}`;
	}

	nextRandomName(): string {
		this.nameSeq += 1;
		return `${this.namePrefix}_${string.format("%x", math.random(0x1000, 0xffff))}${this.nameSeq}`;
	}

	/** Rebuilds the style engine in-place on viewport resize or stylesheet edit without wiping live DOM registries (invokers, openers, points). */
	rebuild(userAgent: string, sheets: string[], viewport: Vector2, scale: number, font?: Font, icons?: IconRegistry) {
		this.viewport = viewport;
		this.scale = scale;
		this.engine = new StyleEngine(userAgent, sheets, viewport);
		this.font = font ?? Font.fromEnum(Enum.Font.BuilderSans);
		if (icons !== undefined) this.icons = icons;
	}

	dispose() {
		disposeTooltipTimers(this.tooltips);
		this.cursor.dispose();
		this.scroll.dispose();
		this.presence.dispose();
		this.blur.dispose();
		this.controls.clear();
		this.reloadParts.clear();
		this.radios.clear();
		this.openers.clear();
		this.invokers.clear();
		this.detailsGroups.clear();
		this.handles.clear();
		this.points.clear();
		this.sidebars.clear();
	}
}
