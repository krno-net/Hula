// shadcn-html's component scripts, ported: the same markup works in Hula without writing any code.
// Each block names the script it follows. They act on element handles: attributes a script set in the browser
// are kept as overrides on the element (see Handle.set), so CSS such as [aria-selected="true"] sees them.
import type { Opener } from "./popover";

export interface Handle {
	tag: string;
	attr: (name: string) => string | undefined;
	/** Sets an attribute (undefined removes it), as element.setAttribute does. A later change of the prop wins. */
	set: (name: string, value: string | undefined) => void;
	hasClass: (cls: string) => boolean;
	/** <input type="number">: stepUp / stepDown. */
	step?: (direction: number) => void;
	/** <details>: open or close it. */
	setOpen?: (open: boolean) => void;
}

export interface Group {
	root: Handle;
	members: Set<Handle>;
}
export type Groups = ReadonlyMap<string, Group>;

export interface TooltipTimerState {
	groupOpen: boolean;
	groupReset?: thread;
	timers: Map<string, thread>;
}

export function createTooltipTimerState(): TooltipTimerState {
	return { groupOpen: false, groupReset: undefined, timers: new Map() };
}

export function disposeTooltipTimers(state: TooltipTimerState) {
	for (const [, timer] of state.timers) task.cancel(timer);
	state.timers.clear();
	if (state.groupReset !== undefined) {
		task.cancel(state.groupReset);
		state.groupReset = undefined;
	}
	state.groupOpen = false;
}

export interface BehaviorDoc {
	handles: Map<string, Handle>;
	openers: Map<string, Opener>;
	invokers: Map<string, GuiObject>;
	/** Popovers opened at a point (context menus), by id. */
	points: Map<string, Vector2>;
	sidebars: Set<Handle>;
	tooltips: TooltipTimerState;
}

const MENU_ITEM_ROLES = new Set(["menuitem", "menuitemcheckbox", "menuitemradio"]);

/** The groups an element starts: its descendants with the matching role or class join it. */
export function groupKinds(h: Handle): string[] {
	const kinds: string[] = [];
	const role = h.attr("role");
	if (role === "tablist") kinds.push("tablist");
	if (role === "group") kinds.push("menu-group");
	if (role === "treeitem") kinds.push("treeitem");
	if (h.hasClass("toggle-group")) kinds.push("toggle-group");
	if (h.hasClass("accordion")) kinds.push("accordion");
	if (h.hasClass("number-input")) kinds.push("number-input");
	return kinds;
}

/** The group an element joins, if any. */
export function memberKind(h: Handle): string | undefined {
	const role = h.attr("role");
	if (role === "tab") return "tablist";
	if (role === "menuitemradio") return "menu-group";
	if (h.hasClass("toggle")) return "toggle-group";
	if (h.tag === "details") return h.hasClass("tree-branch") ? "treeitem" : "accordion";
	if (h.tag === "input" && h.attr("type") === "number") return "number-input";
	return undefined;
}

/** Whether a click on this element has a scripted meaning, so it must be a button. */
export function isInteractive(h: Handle): boolean {
	const role = h.attr("role");
	return (
		role === "tab" ||
		(role !== undefined && MENU_ITEM_ROLES.has(role)) ||
		h.hasClass("toggle") ||
		h.hasClass("context-menu-item") ||
		h.hasClass("sidebar-trigger") ||
		h.hasClass("sidebar-mobile-close") ||
		h.attr("data-sidebar-trigger") !== undefined ||
		h.attr("data-sidebar-mobile") !== undefined ||
		h.attr("data-action") === "increment" ||
		h.attr("data-action") === "decrement"
	);
}

/** A click. `closePopover` / `closeDialog` close the popover or dialog the element sits in. */
export function activate(h: Handle, groups: Groups, doc: BehaviorDoc, closePopover?: () => void, closeDialog?: () => void) {
	const role = h.attr("role");

	// tabs.js: select this tab, unselect the others, show its panel and hide theirs.
	const tablist = groups.get("tablist");
	if (role === "tab" && tablist !== undefined) {
		for (const tab of tablist.members) {
			const selected = tab === h;
			tab.set("aria-selected", selected ? "true" : "false");
			const panelId = tab.attr("aria-controls");
			if (panelId !== undefined) doc.handles.get(panelId)?.set("hidden", selected ? undefined : "");
		}
	}

	// toggle-group.js (single: at most one pressed; multiple: each flips) and toggle.js (a lone toggle flips).
	if (h.hasClass("toggle") && h.attr("disabled") === undefined) {
		const group = groups.get("toggle-group");
		const pressed = h.attr("aria-pressed") === "true";
		if (group === undefined) h.set("aria-pressed", pressed ? "false" : "true");
		else if (group.root.attr("data-disabled") === undefined) {
			if ((group.root.attr("data-type") ?? "single") === "single") {
				for (const t of group.members) if (t.attr("disabled") === undefined) t.set("aria-pressed", "false");
				if (!pressed) h.set("aria-pressed", "true");
			} else h.set("aria-pressed", pressed ? "false" : "true");
		}
	}

	// dropdown.js: a checkbox item flips, a radio item checks itself and unchecks its group, a plain item runs and closes.
	// (The script does this on Enter; a click is how a Roblox player picks.)
	if (role === "menuitemcheckbox") h.set("aria-checked", h.attr("aria-checked") === "true" ? "false" : "true");
	else if (role === "menuitemradio") {
		for (const item of groups.get("menu-group")?.members ?? new Set<Handle>()) item.set("aria-checked", "false");
		h.set("aria-checked", "true");
	} else if (role === "menuitem" || h.hasClass("context-menu-item")) closePopover?.();

	// number-input.js: the buttons step the number input in the same wrapper.
	const action = h.attr("data-action");
	if (action === "increment" || action === "decrement") {
		for (const member of groups.get("number-input")?.members ?? new Set<Handle>()) member.step?.(action === "increment" ? 1 : -1);
	}

	// sidebar.js: a trigger collapses or expands its sidebar; the mobile trigger opens the sidebar dialog.
	const sidebarId = h.attr("data-sidebar-trigger");
	if (sidebarId !== undefined || h.hasClass("sidebar-trigger")) {
		const targets = sidebarId !== undefined ? [doc.handles.get(sidebarId)] : [...doc.sidebars];
		for (const sidebar of targets) sidebar?.set("data-state", sidebar.attr("data-state") === "collapsed" ? "expanded" : "collapsed");
	}
	const mobile = h.attr("data-sidebar-mobile");
	if (mobile !== undefined) doc.openers.get(mobile)?.set(true, true);
	if (h.hasClass("sidebar-mobile-close")) closeDialog?.();
}

/** accordion.js: whether a details in an accordion may change, and closing the others when one opens. */
export function accordionChange(h: Handle, group: Group | undefined, upcoming: boolean, setOthers: (other: Handle) => void): boolean {
	if (group === undefined || group.root.attr("data-type") !== "single") return true;
	if (upcoming) {
		for (const other of group.members) if (other !== h) setOthers(other);
		return true;
	}
	// Without data-collapsible, the open item cannot be closed by clicking it again.
	return group.root.attr("data-collapsible") !== undefined;
}

// tooltip.js: open after a delay (700 ms, or at once while another tooltip was just open), close on leave.
const TOOLTIP_DELAY = 0.7;
const TOOLTIP_GROUP_TIMEOUT = 0.4;

export function tooltipHover(h: Handle, doc: BehaviorDoc, host: GuiObject | undefined, entering: boolean) {
	const id = h.attr("data-tooltip-trigger");
	if (id === undefined) return;
	const state = doc.tooltips;
	const pending = state.timers.get(id);
	if (pending !== undefined) task.cancel(pending);
	state.timers.delete(id);
	const tip = doc.openers.get(id);
	if (tip === undefined) return;
	if (entering) {
		const wait = state.groupOpen ? 0 : (tonumber(h.attr("data-delay")) ?? TOOLTIP_DELAY * 1000) / 1000;
		state.timers.set(
			id,
			task.delay(wait, () => {
				state.timers.delete(id);
				if (host !== undefined) doc.invokers.set(id, host);
				tip.set(true);
				state.groupOpen = true;
				if (state.groupReset !== undefined) {
					task.cancel(state.groupReset);
					state.groupReset = undefined;
				}
			}),
		);
	} else {
		const closeDelay = (tonumber(h.attr("data-close-delay")) ?? 0) / 1000;
		state.timers.set(
			id,
			task.delay(closeDelay, () => {
				state.timers.delete(id);
				tip.set(false);
				if (state.groupReset !== undefined) task.cancel(state.groupReset);
				state.groupReset = task.delay(TOOLTIP_GROUP_TIMEOUT, () => {
					state.groupReset = undefined;
					state.groupOpen = false;
				});
			}),
		);
	}
}

/** context-menu.js: a right click opens the menu at the pointer. Returns true when it did. */
export function contextMenu(h: Handle, doc: BehaviorDoc, point: Vector2): boolean {
	const id = h.attr("data-context-menu");
	const menu = id !== undefined ? doc.openers.get(id) : undefined;
	if (id === undefined || menu === undefined) return false;
	doc.invokers.delete(id);
	doc.points.set(id, point);
	menu.set(true);
	return true;
}

/** dropdown.js / combobox.js: items light up under the pointer through [data-highlighted]. */
export function highlights(h: Handle): boolean {
	const role = h.attr("role");
	return role !== undefined && (MENU_ITEM_ROLES.has(role) || role === "option");
}
