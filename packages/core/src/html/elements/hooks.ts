// Cohesive React lifecycle hooks and motion plan builders extracted from html/element.tsx.
// Keeps hook registration order fixed and routes all UserInputService calls through src/input.ts.
import { useEffect, useMemo, useRef, useState } from "@rbxts/react";
import { GuiService } from "@rbxts/services";
import type { Computed, StyleEngine } from "../../css/cascade";
import type { Keyframe } from "../../css/parse";
import type { El } from "../../css/selector";
import { getMouseLocation, onInputBegan } from "../../input";
import { paintOf, type PaintKind } from "../../layout/layout";
import { groupKinds, memberKind, type Group, type Groups, type Handle } from "../behaviors";
import { makeEvent, type HulaEvent } from "../controls";
import type { DocumentRegistry } from "../document";
import { keyframeRun, propertiesOf, type AnimationSpec, type KeyframeRun } from "../motion";
import { inside } from "../popover";

/** Pointer position inside a GUI object, in its own pixels. */
export function pointerEvent(host: GuiObject, value: string): HulaEvent {
	let mouse = getMouseLocation();
	const gui = host.FindFirstAncestorWhichIsA("ScreenGui");
	if (gui !== undefined && !gui.IgnoreGuiInset) mouse = mouse.sub(GuiService.GetGuiInset()[0]);
	const event = makeEvent(value);
	event.offsetX = mouse.X - host.AbsolutePosition.X;
	event.offsetY = mouse.Y - host.AbsolutePosition.Y;
	event.target.clientWidth = host.AbsoluteSize.X;
	event.target.clientHeight = host.AbsoluteSize.Y;
	return event;
}

/** Registers interactive handles, controls, sidebars, behavior groups, openers, details groups, and radio groups. */
export function useBehaviorRegistrations(params: {
	doc: DocumentRegistry;
	id: string | undefined;
	name: string | undefined;
	tag: string;
	inputType: string;
	pseudo: string | undefined;
	opens: boolean;
	autoPopover: boolean;
	handle: Handle;
	groups: Groups;
	activateRef: { current: () => void };
	changeOpenRef: { current: (upcoming: boolean, asModal?: boolean) => void };
	openRef: { current: boolean };
	hostRef: { current: GuiObject | undefined };
	propValue: string | undefined;
	propsChecked: boolean | undefined;
	onChange: ((event: HulaEvent) => void) | undefined;
	setChecked: (upcoming: boolean) => void;
	setOwnChecked: (upcoming: boolean) => void;
}): Groups {
	const {
		doc,
		id,
		name,
		tag,
		inputType,
		pseudo,
		opens,
		autoPopover,
		handle,
		groups,
		activateRef,
		changeOpenRef,
		openRef,
		hostRef,
		propValue,
		propsChecked,
		onChange,
		setChecked,
		setOwnChecked,
	} = params;

	// <label for="id"> reaches this control through the document registry.
	useEffect(() => {
		if (id === undefined || pseudo !== undefined) return;
		const fn = () => activateRef.current();
		doc.controls.set(id, fn);
		return () => {
			if (doc.controls.get(id) === fn) doc.controls.delete(id);
		};
	}, [doc, id, pseudo]);

	// Every element with an id is reachable by scripts (a tab's aria-controls panel, a sidebar trigger's target).
	useEffect(() => {
		if (id === undefined || pseudo !== undefined) return;
		doc.handles.set(id, handle);
		return () => {
			if (doc.handles.get(id) === handle) doc.handles.delete(id);
		};
	}, [doc, id, pseudo]);

	const isSidebar = pseudo === undefined && handle.hasClass("app-sidebar");
	useEffect(() => {
		if (!isSidebar) return;
		doc.sidebars.add(handle);
		return () => {
			doc.sidebars.delete(handle);
		};
	}, [doc, isSidebar]);

	// Joining the nearest group of its kind: a tab its tab list, a toggle its toggle group...
	useEffect(() => {
		if (pseudo !== undefined) return;
		const kind = memberKind(handle);
		const group = kind !== undefined ? groups.get(kind) : undefined;
		if (group === undefined) return;
		group.members.add(handle);
		return () => {
			group.members.delete(handle);
		};
	}, [groups, pseudo]);

	// The groups this element starts, merged over the ones it sits in. Stable, so members stay registered.
	const ownGroups = useRef(new Map<string, Group>());
	const startedKinds = pseudo === undefined ? groupKinds(handle) : [];
	const childGroups = useMemo((): Groups => {
		if (startedKinds.size() === 0) return groups;
		const merged = new Map<string, Group>();
		for (const [kind, group] of groups) merged.set(kind, group);
		for (const kind of startedKinds) {
			let group = ownGroups.current.get(kind);
			if (group === undefined) {
				group = { root: handle, members: new Set() };
				ownGroups.current.set(kind, group);
			}
			merged.set(kind, group);
		}
		return merged;
	}, [groups, startedKinds.join(",")]);

	// Dialogs, popovers and details register by id so buttons elsewhere can open them.
	useEffect(() => {
		if (id === undefined || !opens) return;
		const opener = {
			set: (upcoming: boolean, asModal?: boolean) => changeOpenRef.current(upcoming, asModal),
			isOpen: () => openRef.current,
			host: () => hostRef.current,
			auto: autoPopover,
		};
		doc.openers.set(id, opener);
		return () => {
			if (doc.openers.get(id) === opener) doc.openers.delete(id);
		};
	}, [doc, id, opens, autoPopover]);

	// <details name="x"> is an exclusive group: opening one closes the rest.
	useEffect(() => {
		if (tag !== "details" || name === undefined || pseudo !== undefined) return;
		let group = doc.detailsGroups.get(name);
		if (group === undefined) {
			group = new Set();
			doc.detailsGroups.set(name, group);
		}
		const listener = (opened: unknown) => {
			if (opened !== changeOpenRef.current && openRef.current) changeOpenRef.current(false);
		};
		group.add(listener);
		return () => {
			group!.delete(listener);
			if (group!.size() === 0) doc.detailsGroups.delete(name);
		};
	}, [doc, tag, name, pseudo]);

	// Radios with the same name: picking one tells the others.
	useEffect(() => {
		if (!(tag === "input" && inputType === "radio") || name === undefined || pseudo !== undefined) return;
		let group = doc.radios.get(name);
		if (group === undefined) {
			group = new Set();
			doc.radios.set(name, group);
		}
		const mine = propValue ?? "on";
		const listener = (picked: string) => {
			if (picked === mine) setChecked(true);
			else if (propsChecked === undefined) setOwnChecked(false);
		};
		group.add(listener);
		return () => {
			group!.delete(listener);
			if (group!.size() === 0) doc.radios.delete(name);
		};
	}, [tag, inputType, name, propValue, propsChecked, onChange]);

	return childGroups;
}

/** Light dismiss, Escape handling, anchored popover tracking, and discrete exit animation timer. */
export function usePopoverAndExitLifecycle(params: {
	doc: DocumentRegistry;
	id: string | undefined;
	classAttr: string | undefined;
	closedby: string | undefined;
	open: boolean;
	opens: boolean;
	isPopover: boolean;
	popoverMode: "auto" | "manual";
	modalNow: boolean;
	hostRef: { current: GuiObject | undefined };
	changeOpen: (upcoming: boolean, asModal?: boolean) => void;
	bumpMoved: () => void;
}) {
	const { doc, id, classAttr, closedby, open, opens, isPopover, popoverMode, modalNow, hostRef, changeOpen, bumpMoved } = params;

	// Light dismiss: an open auto popover closes on a click outside it; Escape closes it and modal dialogs.
	useEffect(() => {
		if (!open || !opens) return;
		const lightDismiss = isPopover && popoverMode === "auto";
		// shadcn-html's alert-dialog.js blocks Escape; closedby="none" does natively.
		const alertDialog = (classAttr ?? "").find("alert-dialog", 1, true)[0] !== undefined;
		const escapes = (lightDismiss || modalNow) && closedby !== "none" && !alertDialog;
		if (!lightDismiss && !escapes) return;
		const connection = onInputBegan((input) => {
			if (input.KeyCode === Enum.KeyCode.Escape) {
				if (escapes) changeOpen(false);
				return;
			}
			const kind = input.UserInputType;
			if (!lightDismiss || (kind !== Enum.UserInputType.MouseButton1 && kind !== Enum.UserInputType.Touch)) return;
			const point = new Vector2(input.Position.X, input.Position.Y);
			if (inside(hostRef.current, point)) return;
			if (id !== undefined && inside(doc.invokers.get(id), point)) return; // its button toggles it itself
			for (const [, other] of doc.openers)
				if (other.auto && other.isOpen() && other.host() !== hostRef.current && inside(other.host(), point)) return;
			changeOpen(false);
		});
		return () => connection.Disconnect();
	}, [open, modalNow]);

	// An anchored popover follows its button when that moves (scrolling, layout changes).
	useEffect(() => {
		if (!open || !isPopover || id === undefined) return;
		const anchor = doc.invokers.get(id);
		if (anchor === undefined) return;
		const connections = [
			anchor.GetPropertyChangedSignal("AbsolutePosition").Connect(bumpMoved),
			anchor.GetPropertyChangedSignal("AbsoluteSize").Connect(bumpMoved),
		];
		return () => {
			for (const connection of connections) connection.Disconnect();
		};
	}, [open]);
}

/**
 * Keeps an element that turns to display: none on screen until its transition ends. `shown` is false until the
 * element has been drawn since it was last hidden, which is when @starting-style applies.
 */
export function useExitTransition(wantsHide: boolean, exitDuration: number, missingTarget: boolean): { exiting: boolean; shown: boolean } {
	const shown = useRef(false);
	const [, setEnded] = useState(0);
	const exiting = wantsHide && shown.current && exitDuration > 0 && !missingTarget;
	useEffect(() => {
		if (!exiting) {
			shown.current = !wantsHide;
			return;
		}
		const timer = task.delay(exitDuration, () => {
			shown.current = false;
			setEnded((n) => n + 1);
		});
		return () => task.cancel(timer);
	}, [wantsHide, exiting, exitDuration]);
	return { exiting, shown: shown.current };
}

/** Subscribes to host-scoped managers: async icons, ScrollManager, PresenceManager, CursorManager, and BackdropBlurManager. */
export function useHostSubscriptions(params: {
	doc: DocumentRegistry;
	host: GuiObject | undefined;
	pseudo: string | undefined;
	svgIconName: string | undefined;
	inlineSvgMarkup: string | undefined;
	imgSrc: string | undefined;
	isNativeSelect: boolean;
	presenceId: string | undefined;
	presenceComp: string | undefined;
	presenceHulaId: string | undefined;
	rawCursor: string | undefined;
	cursorIdRef: { current: number | undefined };
	backdropBlurPx: number;
	blurCornerPx: number;
}) {
	const {
		doc,
		host,
		pseudo,
		svgIconName,
		inlineSvgMarkup,
		imgSrc,
		isNativeSelect,
		presenceId,
		presenceComp,
		presenceHulaId,
		rawCursor,
		cursorIdRef,
		backdropBlurPx,
		blurCornerPx,
	} = params;
	const [, setAssetTick] = useState(0);

	// Subscribe to async Iconify PNG / inline SVG / remote <img> / 9-slice shadow custom-asset downloads.
	const asyncAssetKey =
		svgIconName ??
		(inlineSvgMarkup !== undefined ? `svg:${inlineSvgMarkup}` : undefined) ??
		(imgSrc !== undefined && (imgSrc.sub(1, 8) === "https://" || imgSrc.sub(1, 7) === "http://") ? imgSrc : undefined);
	useEffect(() => {
		if (isNativeSelect) {
			const u1 = doc.icons.subscribe("chevron-down", () => setAssetTick((n) => n + 1));
			const u2 = doc.icons.subscribe("check", () => setAssetTick((n) => n + 1));
			return () => {
				u1();
				u2();
			};
		}
		if (asyncAssetKey === undefined) return;
		if (inlineSvgMarkup !== undefined) {
			// Subscribe by exact hash key generated inside IconRegistry
			let h = 5381;
			const payload = `128:${inlineSvgMarkup}`;
			for (let i = 1; i <= payload.size(); i++) h = (h * 33 + string.byte(payload, i)[0]) % 2147483647;
			return doc.icons.subscribe(`svg:${string.format("%x", h)}`, () => setAssetTick((n) => n + 1));
		}
		return doc.icons.subscribe(asyncAssetKey, () => setAssetTick((n) => n + 1));
	}, [doc, asyncAssetKey, inlineSvgMarkup, isNativeSelect]);

	// Register ScrollingFrames with ScrollManager for strict cursor-based scroll isolation.
	useEffect(() => {
		if (host === undefined || !host.IsA("ScrollingFrame")) return;
		doc.scroll.register(host);
		return () => doc.scroll.unregister(host);
	}, [doc, host]);

	// Register named elements (id / data-component / data-hula-id) with PresenceManager for live AI cursors & highlights.
	useEffect(() => {
		if (host === undefined || pseudo !== undefined) return;
		const keys: string[] = [];
		if (presenceId !== undefined && presenceId !== "") keys.push(presenceId);
		if (presenceComp !== undefined && presenceComp !== "") keys.push(presenceComp);
		if (presenceHulaId !== undefined && presenceHulaId !== "") keys.push(presenceHulaId);
		if (keys.size() === 0) return;
		for (const k of keys) doc.presence.registerTarget(k, host);
		return () => {
			for (const k of keys) doc.presence.unregisterTarget(k, host);
		};
	}, [doc, host, pseudo, presenceId, presenceComp, presenceHulaId]);

	// Sync CSS cursor if this element is currently hovered.
	useEffect(() => {
		if (cursorIdRef.current !== undefined && rawCursor !== undefined) doc.cursor.update(cursorIdRef.current, rawCursor);
	}, [doc, rawCursor]);

	// Experimental CSS backdrop-filter: blur(Npx) registration (zero-cost when doc.blur is disabled).
	useEffect(() => {
		if (host === undefined || backdropBlurPx <= 0) return;
		return doc.blur.register(host, backdropBlurPx, blurCornerPx);
	}, [doc, host, backdropBlurPx, blurCornerPx]);
}

/** Pure builder for @keyframes animation runs and owned property sets. */
export function buildKeyframePlan(input: {
	animation: AnimationSpec | undefined;
	stops: Keyframe[] | undefined;
	c: Computed;
	el: El;
	parentComputed: Computed;
	style: string | undefined;
	/** The instance properties one style gives. */
	read: (c: Computed) => Record<string, unknown>;
	engine: StyleEngine;
}): { run: KeyframeRun | undefined; owned: Set<string> | undefined } {
	const { animation, stops, c, el, parentComputed, style, read, engine } = input;
	let run: KeyframeRun | undefined;
	if (animation !== undefined && stops !== undefined && stops.size() > 0) {
		const all = read(c);
		const frames = stops.map((stop) => ({
			offset: stop.offset,
			props: read(engine.compute(el, parentComputed, style, false, stop.decls)),
		}));
		if (frames[0].offset > 0) frames.unshift({ offset: 0, props: all });
		if (frames[frames.size() - 1].offset < 1) frames.push({ offset: 1, props: all });
		// Only properties that actually change between stops are animated.
		const changing = new Set<string>();
		for (const frame of frames)
			for (const [key, v] of pairs(frame.props)) if (frames[0].props[key] !== v && key !== "AnchorPoint") changing.add(key as string);
		for (const frame of frames) {
			const kept: Record<string, unknown> = {};
			for (const key of changing) kept[key] = frame.props[key];
			frame.props = kept;
		}
		const base: Record<string, unknown> = {};
		for (const key of changing) base[key] = all[key];
		if (changing.size() > 0) run = keyframeRun(animation, frames, base);
	}
	return { run, owned: run !== undefined ? propertiesOf(run) : undefined };
}

/** Computes @starting-style initial property map if any property differs from the final frame. */
export function computeStartingInitial(
	startC: Computed | undefined,
	read: (c: Computed) => Record<string, unknown>,
	instanceProps: Record<string, unknown>,
): Record<string, unknown> | undefined {
	if (startC === undefined) return undefined;
	const from = read(startC);
	for (const [key, v] of pairs(from)) {
		if (instanceProps[key as string] !== v) return from;
	}
	return undefined;
}
