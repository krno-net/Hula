// The JSX entry point. Projects set "jsxFactory": "Hula.createElement", so every tag goes through here:
// HTML tags become Hula elements, everything else (Roblox classes, components) goes straight to React.
import React, { useContext, useEffect, useMemo, useRef, useState } from "@rbxts/react";
import { GuiService } from "@rbxts/services";
import { cn } from "./cn";
import type { El } from "./css/selector";
import { getFocusedTextBox, isCtrlDown, onInputBegan, onInputChanged } from "./input";
import { OverlayContext } from "./html/controls";
import { DocumentRegistry } from "./html/document";
import type { IconRegistry } from "./html/icons";
import type { AgentPresence } from "./html/presence";
import {
	DocumentContext,
	getHtmlTagComponent,
	ParentContext,
	StatsContext,
	renderRootChildren,
	type HtmlNode,
	type HtmlProps,
	type RenderStats,
} from "./html/element";
import { HTML_TAGS, USER_AGENT_CSS, type HtmlTag } from "./html/ua";
import { HulaErrorBoundary } from "./errorBoundary";

const HTML = new Set<string>(HTML_TAGS);

export namespace Hula {
	export function createElement(tag: unknown, props?: Record<string, unknown>, ...given: unknown[]): React.Element {
		const create = React.createElement as unknown as (...args: unknown[]) => React.Element;
		// `{cond ? <A/> : undefined}` children arrive as nil holes, and Lua's length (and so the spread below) is undefined
		// across holes: children after one could vanish. Fill holes with false, which React renders as nothing.
		let count = 0;
		for (const [i] of pairs(given as unknown as Map<number, unknown>)) count = math.max(count, i);
		const children: defined[] = [];
		for (let i = 1; i <= count; i++) children.push(((given as unknown as Map<number, defined>).get(i) ?? false) as defined);
		if (typeIs(tag, "string") && HTML.has(tag)) {
			return create(getHtmlTagComponent(tag), { ...(props ?? {}), __tag: tag }, ...children);
		}
		return create(tag, props, ...children);
	}

	export const Fragment = React.Fragment;

	export type SlotRenderer = "button" | "a" | React.ReactElement<HtmlProps> | ((props: HtmlProps) => React.Element);

	export function slotElement(render: SlotRenderer | undefined) {
		return !typeIs(render, "function") && typeIs(render, "table") ? render : undefined;
	}

	/** Replace a registry slot's HTML tag while keeping its classes, children and interaction props. */
	export function renderSlot(fallback: "div" | "button", render: SlotRenderer | undefined, props: HtmlProps): React.Element {
		const target = slotElement(render);
		const base = target?.props;
		const merged = {
			...base,
			...props,
			render: undefined,
			className: cn(base?.className, props.className),
			children: props.children ?? base?.children,
		};
		if (typeIs(render, "function")) return render(merged);
		const tag = target?.type ?? (typeIs(render, "string") ? render : fallback);
		return createElement(tag, merged);
	}

	// JSX types: everything React allows, plus HTML tags.
	export namespace JSX {
		export type ElementType = React.JSX.ElementType;
		export type Element = React.JSX.Element;
		export type ElementClass = React.JSX.ElementClass;
		export type ElementAttributesProperty = React.JSX.ElementAttributesProperty;
		export type ElementChildrenAttribute = React.JSX.ElementChildrenAttribute;
		export type LibraryManagedAttributes<C, P> = React.JSX.LibraryManagedAttributes<C, P>;
		// Keep each component's own children contract. Hula slots can accept plain text,
		// which @rbxts/react excludes from the shared JSX attributes for native instances.
		export type IntrinsicAttributes = Omit<React.JSX.IntrinsicAttributes, "children"> & { children?: HtmlNode };
		export type IntrinsicClassAttributes<T> = React.JSX.IntrinsicClassAttributes<T>;
		// HTML wins where a tag shares a name with a Roblox class (<dialog> vs Roblox's Dialog).
		export type IntrinsicElements = {
			[K in keyof React.JSX.IntrinsicElements as K extends HtmlTag ? never : K]: React.JSX.IntrinsicElements[K];
		} & { [K in HtmlTag]: HtmlProps & { key?: React.Key } };
	}
}

/** Reads every StringValue under `folder` (the .css files Rojo syncs), in a stable order. */
function readSheets(folder: Instance | undefined): string[] {
	if (folder === undefined) return [];
	const values: StringValue[] = [];
	for (const d of folder.GetDescendants()) if (d.IsA("StringValue")) values.push(d);
	values.sort((a, b) => a.GetFullName() < b.GetFullName());
	return values.map((v) => v.Value);
}

export interface HulaProviderProps {
	/** A folder of stylesheets (StringValues). Edits to them restyle the UI live. */
	styles?: Instance;
	/** Optional Studio DevTools data. Omitting these keeps inspection and refresh storage off. */
	previewSources?: ReadonlyMap<string, string>;
	previewState?: Map<string, string | boolean | number>;
	/** Extra stylesheet text, applied after `styles`. */
	css?: string[];
	/** Classes on the root element, e.g. "dark". */
	className?: string;
	/** Font used for sans-serif text. Defaults to Builder Sans. */
	font?: Font;
	/** Optional custom icon registry (register Roblox asset IDs or glyphs for <svg> icons). */
	icons?: IconRegistry;
	/** UI scale factor, or "auto" to scale relative to a 1080p reference height (e.g. 1440p -> 1.33x, 4K -> 2.0x). Defaults to "auto". */
	scale?: number | "auto";
	/** Initial Ctrl+/- zoom multiplier (0.5..2.5). Defaults to 1. */
	initialZoom?: number;
	/** Enables global Ctrl+Wheel / Ctrl+/- / Ctrl+0 zoom shortcuts. Defaults to true. */
	enableZoom?: boolean;
	/** Called when a descendant throws during render (isolates user TSX errors inside an ErrorBoundary). */
	onError?: (err: unknown) => void;
	/** Optional live AI agent cursors & component highlights (imperative updates also supported via doc.presence). */
	presence?: AgentPresence[];
	/** Internal/host hook exposing the active DocumentRegistry instance (used by mount() for imperative presence). */
	onDocument?: (doc: DocumentRegistry) => void;
	/** Enables experimental CSS backdrop-filter: blur() via Lighting DepthOfFieldEffect + Camera Glass quads (requires Graphics >= 8). Defaults to false. */
	experimentalBackdropBlur?: boolean;
	/** Randomizes Roblox Instance.Name on Hula HtmlElements per session without affecting raw React frame keys. Defaults to false. */
	randomizeNames?: boolean;
	children?: HtmlNode;
	/** Prints render counts and time spent in Hula to the Output every 5 seconds. */
	debug?: boolean;
}

/** Returns the active DocumentRegistry (for stats, icon registration, or viewport inspection). */
export function useHulaDocument(): DocumentRegistry | undefined {
	return useContext(DocumentContext);
}

/** Reset only this subtree's local React state when the preview requests its name. */
export function ReloadBoundary({ name, children }: { name: string; children?: HtmlNode }) {
	const doc = useHulaDocument();
	const [generation, setGeneration] = useState(0);
	useEffect(() => {
		if (!doc) return;
		if (doc.reloadParts.has(name)) {
			warn(`[Hula] Duplicate ReloadBoundary name: ${name}`);
			return;
		}
		const reset = () => setGeneration((n) => n + 1);
		doc.reloadParts.set(name, reset);
		return () => {
			if (doc.reloadParts.get(name) === reset) doc.reloadParts.delete(name);
		};
	}, [doc, name]);
	return Hula.createElement(React.Fragment, { key: tostring(generation) }, children);
}

/** Keep a named primitive across Studio client refreshes. Full reloads start a new store. */
export function usePreviewState<T extends string | number | boolean>(key: string, initial: T) {
	const store = useHulaDocument()?.previewState;
	const valid = key.size() > 0 && key.size() <= 80;
	const [value, setValue] = useState<T>(() => {
		const saved = valid ? store?.get(key) : undefined;
		const compatible = (typeIs(initial, "string") && typeIs(saved, "string"))
			|| (typeIs(initial, "number") && typeIs(saved, "number"))
			|| (typeIs(initial, "boolean") && typeIs(saved, "boolean"));
		return compatible ? saved as T : initial;
	});
	useEffect(() => {
		if (!valid || store === undefined || (!store.has(key) && store.size() >= 128)) return;
		if (typeIs(value, "string") && value.size() > 4096) store.delete(key);
		else store.set(key, value);
	}, [key, value, store]);
	return [value, setValue] as const;
}

/** The root of a Hula document: loads the stylesheets and plays the part of <html>. */
export function HulaProvider({
	styles,
	previewSources,
	previewState,
	css,
	className,
	font,
	icons,
	scale = "auto",
	initialZoom = 1,
	enableZoom = true,
	onError,
	presence,
	onDocument,
	experimentalBackdropBlur,
	randomizeNames,
	children,
	debug,
}: HulaProviderProps) {
	const [revision, setRevision] = useState(0);
	const [overlay, setOverlay] = useState<Frame>();
	const [outerFrame, setOuterFrame] = useState<Frame>();
	// Raw screen size of the host container; divided by resolvedScale to get logical CSS pixels.
	const [rawViewport, setRawViewport] = useState(game.Workspace.CurrentCamera?.ViewportSize ?? new Vector2(1280, 720));
	const [zoom, setZoom] = useState(() => math.clamp(math.round(initialZoom * 100) / 100, 0.5, 2.5));
	const stats = useMemo<RenderStats | undefined>(() => (debug ? { renders: 0, seconds: 0 } : undefined), [debug]);

	// Browser-style zoom: Ctrl + MouseWheel, Ctrl + +/-, Ctrl + 0 to reset (disable via enableZoom={false}).
	useEffect(() => {
		if (!enableZoom) return;
		const step = (delta: number) => setZoom((z) => math.clamp(math.round((z + delta) * 100) / 100, 0.5, 2.5));
		const wheelConn = onInputChanged((input) => {
			if (input.UserInputType === Enum.UserInputType.MouseWheel && isCtrlDown()) {
				step(input.Position.Z > 0 ? 0.1 : -0.1);
			}
		});
		const keyConn = onInputBegan((input) => {
			if (!isCtrlDown()) return;
			if (getFocusedTextBox() !== undefined) return;
			const k = input.KeyCode;
			if (k === Enum.KeyCode.Equals || k === Enum.KeyCode.Plus || k === Enum.KeyCode.KeypadPlus) step(0.1);
			else if (k === Enum.KeyCode.Minus || k === Enum.KeyCode.KeypadMinus) step(-0.1);
			else if (k === Enum.KeyCode.Zero || k === Enum.KeyCode.KeypadZero) setZoom(1);
		});
		return () => {
			wheelConn.Disconnect();
			keyConn.Disconnect();
		};
	}, [enableZoom]);

	useEffect(() => {
		if (outerFrame === undefined) return;
		let pending: thread | undefined;
		const read = () => {
			const size = outerFrame.AbsoluteSize;
			if (size.X > 0 && size.Y > 0) setRawViewport(new Vector2(math.round(size.X), math.round(size.Y)));
		};
		read();
		const connection = outerFrame.GetPropertyChangedSignal("AbsoluteSize").Connect(() => {
			// While a window is being dragged, restyle once it settles.
			if (pending !== undefined) task.cancel(pending);
			pending = task.delay(0.15, read);
		});
		return () => {
			connection.Disconnect();
			if (pending !== undefined) task.cancel(pending);
		};
	}, [outerFrame]);

	const baseScale =
		typeIs(scale, "number")
			? math.clamp(scale, 0.5, 3)
			: math.clamp(math.round((rawViewport.Y / 1080) * 100) / 100, 0.85, 2.5);
	const resolvedScale = math.clamp(math.round(baseScale * zoom * 100) / 100, 0.5, 3);
	// Debounce logical viewport updates while zooming so Ctrl+Scroll only touches UIScale (0 CSS re-parses, 60 FPS).
	const [viewport, setViewport] = useState(
		() => new Vector2(math.round(rawViewport.X / resolvedScale), math.round(rawViewport.Y / resolvedScale)),
	);
	useEffect(() => {
		const target = new Vector2(math.round(rawViewport.X / resolvedScale), math.round(rawViewport.Y / resolvedScale));
		if (target.X === viewport.X && target.Y === viewport.Y) return;
		const timer = task.delay(0.25, () => setViewport(target));
		return () => task.cancel(timer);
	}, [rawViewport, resolvedScale]);

	useEffect(() => {
		if (styles === undefined) return;
		const bump = () => setRevision((r) => r + 1);
		const connections = [styles.DescendantAdded.Connect(bump), styles.DescendantRemoving.Connect(bump)];
		for (const d of styles.GetDescendants()) if (d.IsA("StringValue")) connections.push(d.Changed.Connect(bump));
		return () => {
			for (const connection of connections) connection.Disconnect();
		};
	}, [styles, revision]);

	// Roblox's Reduce Motion setting answers the prefers-reduced-motion media query.
	const [reducedMotion, setReducedMotion] = useState(GuiService.ReducedMotionEnabled);
	useEffect(() => {
		const connection = GuiService.GetPropertyChangedSignal("ReducedMotionEnabled").Connect(() =>
			setReducedMotion(GuiService.ReducedMotionEnabled),
		);
		return () => connection.Disconnect();
	}, []);

	const docRef = useRef<DocumentRegistry>();
	const cssRevRef = useRef(0);
	const engineVersion = useMemo(() => {
		cssRevRef.current += 1;
		const sheets = [...readSheets(styles), ...(css ?? [])];
		if (docRef.current === undefined) {
			docRef.current = new DocumentRegistry(
				USER_AGENT_CSS,
				sheets,
				viewport,
				resolvedScale,
				font,
				icons,
				experimentalBackdropBlur ?? false,
				randomizeNames === true,
				reducedMotion,
			);
		} else {
			docRef.current.rebuild(USER_AGENT_CSS, sheets, viewport, resolvedScale, font, icons, reducedMotion);
		}
		return `${revision}|${cssRevRef.current}|${viewport.X}x${viewport.Y}`;
	}, [styles, css, font, icons, revision, viewport, reducedMotion]);
	const doc = docRef.current!;
	doc.previewSources = previewSources ?? DocumentRegistry.devSources;
	doc.engine.inspectRules = doc.previewSources !== undefined;
	doc.previewState = previewState;
	doc.scale = resolvedScale;
	doc.randomizeNames = randomizeNames === true;

	useEffect(() => {
		return () => docRef.current?.dispose();
	}, []);

	useEffect(() => {
		doc.presence.attachHost(outerFrame);
	}, [doc, outerFrame]);

	useEffect(() => {
		if (presence !== undefined) doc.presence.setAgents(presence);
	}, [doc, presence]);

	useEffect(() => {
		if (experimentalBackdropBlur !== undefined) doc.blur.setEnabled(experimentalBackdropBlur);
	}, [doc, experimentalBackdropBlur]);

	useEffect(() => {
		onDocument?.(doc);
	}, [doc, onDocument]);

	useEffect(() => {
		if (stats === undefined) return;
		let alive = true;
		const thread = task.spawn(() => {
			while (alive) {
				const [renders, seconds, lookups, hits] = [stats.renders, stats.seconds, doc.engine.stats.lookups, doc.engine.stats.hits];
				task.wait(5);
				if (!alive) break;
				const r = stats.renders - renders;
				const l = doc.engine.stats.lookups - lookups;
				const h = doc.engine.stats.hits - hits;
				print(
					`[Hula] last 5s: ${r} element renders (${math.floor(r / 5)}/s), ` +
						`${"%.1f".format(((stats.seconds - seconds) * 1000) / 5)} ms/s in Hula, ` +
						`${l} style lookups, ${l > 0 ? math.floor((h / l) * 100) : 100}% cached`,
				);
			}
		});
		return () => {
			alive = false;
			task.cancel(thread);
		};
	}, [stats, doc]);

	const rootParent = useMemo(() => {
		const classes = new Set<string>();
		for (const [cls] of (className ?? "").gmatch("%S+")) classes.add(cls as string);
		const root: El = {
			tag: "html",
			classes,
			attrs: new Map(className !== undefined ? [["class", className]] : []),
			index: 1,
			count: 1,
			root: true,
			hover: false,
			focus: false,
			focusVisible: false,
			active: false,
		};
		const computed = doc.engine.compute(root, undefined);
		return { el: root, computed, layout: "block" as const, stretch: false };
	}, [doc, className, engineVersion]);
	return (
		<StatsContext.Provider value={stats}>
		<DocumentContext.Provider value={doc}>
			<ParentContext.Provider value={rootParent}>
				<OverlayContext.Provider value={overlay}>
					<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1} ref={setOuterFrame}>
						<frame Size={UDim2.fromScale(1 / resolvedScale, 1 / resolvedScale)} BackgroundTransparency={1}>
							{resolvedScale !== 1 ? <uiscale Scale={resolvedScale} /> : undefined}
							<frame key="page" Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1}>
								<uilistlayout SortOrder={Enum.SortOrder.LayoutOrder} FillDirection={Enum.FillDirection.Vertical} />
								{onError !== undefined ? (
									<HulaErrorBoundary onError={onError}>{renderRootChildren(children)}</HulaErrorBoundary>
								) : (
									renderRootChildren(children)
								)}
							</frame>
							{/* Popups and modal dialogs render here, above the page. */}
							<frame
								key="overlay"
								Size={UDim2.fromScale(1, 1)}
								BackgroundTransparency={1}
								ZIndex={10}
								ref={setOverlay}
							/>
						</frame>
					</frame>
				</OverlayContext.Provider>
			</ParentContext.Provider>
		</DocumentContext.Provider>
		</StatsContext.Provider>
	);
}
