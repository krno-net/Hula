// Document-scoped stateful registry owned by <HulaProvider>.
// Consolidates the style engine, cursor manager, icon registry, and interactive DOM registries in one class.
import { StyleEngine, type Computed } from "../css/cascade";
import { createTooltipTimerState, disposeTooltipTimers, type Handle, type TooltipTimerState } from "./behaviors";
import { BackdropBlurManager } from "./blur";
import { CursorManager } from "./cursor";
import { IconRegistry } from "./icons";
import type { Opener } from "./popover";
import { PresenceManager } from "./presence";
import { ScrollManager } from "./scroll";

const inspectProperties = [
	"display", "position", "width", "height", "min-width", "max-width", "flex-direction", "flex-grow",
	"align-items", "justify-content", "gap", "overflow", "padding-top", "padding-right", "padding-bottom",
	"padding-left", "margin-top", "margin-right", "margin-bottom", "margin-left", "color", "background-color",
	"border-radius", "opacity", "z-index",
];

/** Available only when a Studio preview explicitly enables inspection. Never retain element props. */
interface PreviewElement {
	tag: string;
	id?: string;
	classes: string;
	computed: Computed;
	renders: { current: number };
	/** Marked aria-hidden, so checks skip it as decoration. */
	hidden: boolean;
}

export class DocumentRegistry {
	/** Set by the Studio dev runtime to explain elements in a playtest. Never set in a published game. */
	static devSources?: ReadonlyMap<string, string>;
	previewSources?: ReadonlyMap<string, string>;
	readonly previewElements = new Map<GuiObject, PreviewElement>();
	previewState?: Map<string, string | boolean | number>;

	inspectElement(gui: GuiObject): Map<string, string> | undefined {
		const entry = this.previewElements.get(gui);
		if (entry === undefined || this.previewSources === undefined) return undefined;
		const { tag, id, classes, computed, renders } = entry;
		const result = new Map<string, string>();
		result.set("tag", tag);
		if (id !== undefined && id.size() <= 180) result.set("id", id);
		if (classes.size() > 0 && classes.size() <= 180) result.set("class", classes);
		const source = id !== undefined ? this.previewSources.get(tag + "#" + id) : this.previewSources.get(tag + "." + classes);
		if (source !== undefined) result.set("source", source);
		if (computed.matchedRules !== undefined) result.set("matched", computed.matchedRules);
		result.set("renders", tostring(renders.current));
		result.set("font-size", tostring(computed.fontSize) + "px");
		for (const key of inspectProperties) {
			const value = computed.props.get(key);
			if (value !== undefined && value.size() <= 180 && value.lower().find("url(", 1, true)[0] === undefined) result.set(key, value);
		}
		return result;
	}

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
		reducedMotion = false,
	) {
		this.viewport = viewport;
		this.scale = scale;
		this.engine = new StyleEngine(userAgent, sheets, viewport, reducedMotion);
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
	rebuild(userAgent: string, sheets: string[], viewport: Vector2, scale: number, font?: Font, icons?: IconRegistry, reducedMotion = false) {
		this.viewport = viewport;
		this.scale = scale;
		this.engine = new StyleEngine(userAgent, sheets, viewport, reducedMotion);
		this.font = font ?? Font.fromEnum(Enum.Font.BuilderSans);
		if (icons !== undefined) this.icons = icons;
	}

	dispose() {
		disposeTooltipTimers(this.tooltips);
		this.cursor.dispose();
		this.scroll.dispose();
		this.presence.dispose();
		this.blur.dispose();
		this.previewElements.clear();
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
