// Headless React-Roblox Reconciler for Studio-free Bun testing & benchmarking.
// Implements the full subset of @rbxts/react and @rbxts/react-roblox used by @hula/core and examples/starter:
// createElement, Fragment, StrictMode, Children, createContext, useContext, useState, useReducer,
// useRef, useMemo, useCallback, useEffect, useLayoutEffect, memo, createPortal, createRoot, act/flush,
// Event & Change signal bindings, callback/object refs, keyed reconciliation, and exact render counters.

import { createRobloxInstance } from "./roblox-runtime";

export interface HostConnection {
	Disconnect(): void;
}

export interface HostSignal {
	Connect(callback: (...args: any[]) => void): HostConnection;
}

export interface HostInstance {
	ClassName: string;
	Name: string;
	Parent: HostInstance | undefined;
	Children?: HostInstance[];
	GetChildren?: () => HostInstance[];
	Destroy(): void;
	SetProp?(key: string, value: unknown): void;
	GetPropertyChangedSignal?(prop: string): HostSignal;
	[key: string]: unknown;
}

export interface HostAdapter {
	createInstance(className: string): HostInstance;
}

// ---------------------------------------------------------------- Symbols & Element types

const REACT_ELEMENT_TYPE = Symbol.for("react.element");
const REACT_FRAGMENT_TYPE = Symbol.for("react.fragment");
const REACT_STRICT_MODE_TYPE = Symbol.for("react.strict_mode");
const REACT_PORTAL_TYPE = Symbol.for("react.portal");
const REACT_PROVIDER_TYPE = Symbol.for("react.provider");
const REACT_CONTEXT_TYPE = Symbol.for("react.context");
const REACT_MEMO_TYPE = Symbol.for("react.memo");

export type RefObject<T = any> = { current: T | undefined };
export type RefCallback<T = any> = (instance: T | undefined) => void;
export type Ref<T = any> = RefCallback<T> | RefObject<T> | null | undefined;

export interface ReactElement<P = Record<string, any>> {
	$$typeof: symbol;
	type: any;
	key: string | undefined;
	ref: Ref;
	props: P;
}

export interface ReactPortal {
	$$typeof: symbol;
	key: string | undefined;
	children: any;
	containerInfo: HostInstance;
}

export interface ReactContext<T = any> {
	$$typeof: symbol;
	_defaultValue: T;
	Provider: {
		$$typeof: symbol;
		_context: ReactContext<T>;
	};
}

export interface MemoComponent<P = any> {
	$$typeof: symbol;
	type: (props: P) => any;
	compare: (prev: P, next: P) => boolean;
}

// ---------------------------------------------------------------- Render stats

export interface RenderStatsCounters {
	componentRenders: number;
	memoBailouts: number;
	hostCreates: number;
	hostUpdates: number;
}

export const renderStats: RenderStatsCounters = {
	componentRenders: 0,
	memoBailouts: 0,
	hostCreates: 0,
	hostUpdates: 0,
};

export function resetRenderStats(): void {
	renderStats.componentRenders = 0;
	renderStats.memoBailouts = 0;
	renderStats.hostCreates = 0;
	renderStats.hostUpdates = 0;
}

// ---------------------------------------------------------------- Roblox intrinsic class name normalization

const ROBLOX_CLASS_NAMES: Record<string, string> = {
	frame: "Frame",
	textlabel: "TextLabel",
	textbutton: "TextButton",
	textbox: "TextBox",
	imagelabel: "ImageLabel",
	imagebutton: "ImageButton",
	scrollingframe: "ScrollingFrame",
	canvasgroup: "CanvasGroup",
	screengui: "ScreenGui",
	folder: "Folder",
	uicorner: "UICorner",
	uistroke: "UIStroke",
	uipadding: "UIPadding",
	uilistlayout: "UIListLayout",
	uigridlayout: "UIGridLayout",
	uiflexitem: "UIFlexItem",
	uisizeconstraint: "UISizeConstraint",
	uiaspectratioconstraint: "UIAspectRatioConstraint",
	uiscale: "UIScale",
	uigradient: "UIGradient",
	stringvalue: "StringValue",
	billboardgui: "BillboardGui",
	surfacegui: "SurfaceGui",
	viewportframe: "ViewportFrame",
	videoframe: "VideoFrame",
};

function resolveClassName(tag: string): string {
	return ROBLOX_CLASS_NAMES[tag] ?? ROBLOX_CLASS_NAMES[tag.toLowerCase()] ?? tag;
}

// ---------------------------------------------------------------- Host adapter (defaults to createRobloxInstance)

let activeHostAdapter: HostAdapter | undefined;

export function setHostAdapter(adapter: HostAdapter | undefined): void {
	activeHostAdapter = adapter;
}

function defaultCreateInstance(className: string): HostInstance {
	if (activeHostAdapter) return activeHostAdapter.createInstance(className);
	return createRobloxInstance(className) as unknown as HostInstance;
}

// ---------------------------------------------------------------- Public React API

export const Fragment = REACT_FRAGMENT_TYPE;
export const StrictMode = REACT_STRICT_MODE_TYPE;

export function createElement(type: any, props?: Record<string, any> | null, ...children: any[]): ReactElement {
	const cleanProps: Record<string, any> = {};
	let key: string | undefined = undefined;
	let ref: Ref = undefined;

	if (props != null) {
		for (const k of Object.keys(props)) {
			if (k === "key") {
				if (props.key !== undefined && props.key !== null) key = String(props.key);
			} else if (k === "ref") {
				ref = props.ref;
			} else {
				cleanProps[k] = props[k];
			}
		}
	}

	if (children.length === 1) {
		cleanProps.children = children[0];
	} else if (children.length > 1) {
		cleanProps.children = children;
	}

	return {
		$$typeof: REACT_ELEMENT_TYPE,
		type,
		key,
		ref,
		props: cleanProps,
	};
}

function flattenChildrenInto(input: any, out: any[]): void {
	if (input === null || input === undefined || typeof input === "boolean") return;
	if (Array.isArray(input)) {
		for (let i = 0; i < input.length; i++) {
			flattenChildrenInto(input[i], out);
		}
		return;
	}
	out.push(input);
}

export const Children = {
	toArray(children: any): any[] {
		const out: any[] = [];
		flattenChildrenInto(children, out);
		return out;
	},
	count(children: any): number {
		return Children.toArray(children).length;
	},
	forEach(children: any, fn: (child: any, index: number) => void): void {
		const arr = Children.toArray(children);
		for (let i = 0; i < arr.length; i++) fn(arr[i], i);
	},
	map(children: any, fn: (child: any, index: number) => any): any[] {
		const arr = Children.toArray(children);
		const out: any[] = [];
		for (let i = 0; i < arr.length; i++) {
			flattenChildrenInto(fn(arr[i], i), out);
		}
		return out;
	},
};

export function createContext<T>(defaultValue: T): ReactContext<T> {
	const ctx: ReactContext<T> = {
		$$typeof: REACT_CONTEXT_TYPE,
		_defaultValue: defaultValue,
		Provider: null as any,
	};
	ctx.Provider = {
		$$typeof: REACT_PROVIDER_TYPE,
		_context: ctx,
	};
	return ctx;
}

export function shallowEqual(a: any, b: any): boolean {
	if (Object.is(a, b)) return true;
	if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return false;
	const keysA = Object.keys(a);
	const keysB = Object.keys(b);
	if (keysA.length !== keysB.length) return false;
	for (let i = 0; i < keysA.length; i++) {
		const k = keysA[i];
		if (!Object.prototype.hasOwnProperty.call(b, k) || !Object.is(a[k], b[k])) return false;
	}
	return true;
}

export function memo<P = any>(component: (props: P) => any, compare?: (prev: P, next: P) => boolean): MemoComponent<P> {
	return {
		$$typeof: REACT_MEMO_TYPE,
		type: component,
		compare: compare ?? shallowEqual,
	};
}

export function createPortal(children: any, container: HostInstance, key?: string | number): ReactPortal {
	return {
		$$typeof: REACT_PORTAL_TYPE,
		key: key !== undefined && key !== null ? String(key) : undefined,
		children,
		containerInfo: container,
	};
}

// ---------------------------------------------------------------- Fiber & Hooks internals

type StateHook = {
	kind: "state";
	state: any;
	pendingState: any;
	dispatch: (action: any) => void;
};

type ReducerHook = {
	kind: "reducer";
	state: any;
	pendingState: any;
	reducer: (state: any, action: any) => any;
	dispatch: (action: any) => void;
};

type RefHook = {
	kind: "ref";
	ref: RefObject<any>;
};

type MemoHook = {
	kind: "memo";
	value: any;
	deps: readonly any[] | undefined;
};

type EffectHook = {
	kind: "effect";
	create: () => void | (() => void);
	cleanup: (() => void) | undefined;
	deps: readonly any[] | undefined;
	hasEffect: boolean;
};

type Hook = StateHook | ReducerHook | RefHook | MemoHook | EffectHook;

type FiberTag = "root" | "host" | "function" | "memo" | "fragment" | "provider" | "portal";

interface Fiber {
	tag: FiberTag;
	type: any;
	key: string | undefined;
	ref: Ref;
	props: Record<string, any>;
	root: ReactRootInternal;
	parent: Fiber | undefined;
	children: Fiber[];
	// Host state
	hostInstance?: HostInstance;
	portalContainer?: HostInstance;
	eventConnections?: Map<string, HostConnection>;
	eventHandlers?: Map<string, (...args: any[]) => void>;
	changeConnections?: Map<string, HostConnection>;
	changeHandlers?: Map<string, (rbx: any) => void>;
	// Component state
	hooks: Hook[];
	contextDeps?: Set<ReactContext<any>>;
	renderCount: number;
	// Scheduling flags
	slotIndex: number;
	dirty: boolean;
	contextDirty: boolean;
	hasDirtyDescendant: boolean;
	unmounted: boolean;
}

interface PendingEffect {
	fiber: Fiber;
	hook: EffectHook;
}

let currentFiber: Fiber | undefined;
let currentHookIndex = 0;

const activeRoots = new Set<ReactRootInternal>();
let batchDepth = 0;
let flushPending = false;
let isFlushing = false;

function areDepsEqual(prev: readonly any[] | undefined, next: readonly any[] | undefined): boolean {
	if (prev === undefined || next === undefined) return false;
	if (prev.length !== next.length) return false;
	for (let i = 0; i < prev.length; i++) {
		if (!Object.is(prev[i], next[i])) return false;
	}
	return true;
}

function requireCurrentFiber(hookName: string): Fiber {
	if (!currentFiber) {
		throw new Error(`${hookName} must be called inside a function component`);
	}
	return currentFiber;
}

function markFiberDirty(fiber: Fiber): void {
	if (fiber.unmounted) return;
	fiber.dirty = true;
	let p = fiber.parent;
	while (p) {
		p.hasDirtyDescendant = true;
		p = p.parent;
	}
	fiber.root.needsWork = true;
	flushPending = true;
	if (batchDepth === 0 && !isFlushing) {
		flush();
	}
}

export function useContext<T>(ctx: ReactContext<T>): T {
	const fiber = requireCurrentFiber("useContext");
	if (!fiber.contextDeps) fiber.contextDeps = new Set();
	fiber.contextDeps.add(ctx);
	let cursor = fiber.parent;
	while (cursor) {
		if (cursor.tag === "provider" && cursor.type._context === ctx) {
			return cursor.props.value as T;
		}
		cursor = cursor.parent;
	}
	return ctx._defaultValue;
}

export function useState<S = undefined>(): [S | undefined, (action: S | undefined | ((prev: S | undefined) => S | undefined)) => void];
export function useState<S>(initial: S | (() => S)): [S, (action: S | ((prev: S) => S)) => void];
export function useState<S>(initial?: S | (() => S)): [S, (action: any) => void] {
	const fiber = requireCurrentFiber("useState");
	const idx = currentHookIndex++;
	let hook = fiber.hooks[idx] as StateHook | undefined;
	if (!hook) {
		const initVal = typeof initial === "function" ? (initial as () => S)() : initial;
		const created: StateHook = {
			kind: "state",
			state: initVal,
			pendingState: initVal,
			dispatch: (action: any) => {
				if (fiber.unmounted) return;
				const next = typeof action === "function" ? action(created.pendingState) : action;
				if (Object.is(created.pendingState, next)) return;
				created.pendingState = next;
				markFiberDirty(fiber);
			},
		};
		fiber.hooks[idx] = created;
		hook = created;
	} else {
		hook.state = hook.pendingState;
	}
	return [hook.state, hook.dispatch];
}

export function useReducer<S, A>(
	reducer: (state: S, action: A) => S,
	initialArg: S,
	init?: (arg: S) => S,
): [S, (action: A) => void] {
	const fiber = requireCurrentFiber("useReducer");
	const idx = currentHookIndex++;
	let hook = fiber.hooks[idx] as ReducerHook | undefined;
	if (!hook) {
		const initVal = init ? init(initialArg) : initialArg;
		const created: ReducerHook = {
			kind: "reducer",
			state: initVal,
			pendingState: initVal,
			reducer,
			dispatch: (action: A) => {
				if (fiber.unmounted) return;
				const next = created.reducer(created.pendingState, action);
				if (Object.is(created.pendingState, next)) return;
				created.pendingState = next;
				markFiberDirty(fiber);
			},
		};
		fiber.hooks[idx] = created;
		hook = created;
	} else {
		hook.reducer = reducer;
		hook.state = hook.pendingState;
	}
	return [hook.state, hook.dispatch];
}

export function useRef<T = undefined>(): RefObject<T | undefined>;
export function useRef<T>(initial: T): { current: T };
export function useRef<T>(initial?: T): { current: T | undefined } {
	const fiber = requireCurrentFiber("useRef");
	const idx = currentHookIndex++;
	let hook = fiber.hooks[idx] as RefHook | undefined;
	if (!hook) {
		hook = { kind: "ref", ref: { current: initial } };
		fiber.hooks[idx] = hook;
	}
	return hook.ref;
}

export function useMemo<T>(factory: () => T, deps?: readonly any[]): T {
	const fiber = requireCurrentFiber("useMemo");
	const idx = currentHookIndex++;
	let hook = fiber.hooks[idx] as MemoHook | undefined;
	if (!hook) {
		hook = { kind: "memo", value: factory(), deps };
		fiber.hooks[idx] = hook;
	} else if (deps === undefined || !areDepsEqual(hook.deps, deps)) {
		hook.value = factory();
		hook.deps = deps;
	}
	return hook.value;
}

export function useCallback<T extends (...args: any[]) => any>(callback: T, deps?: readonly any[]): T {
	return useMemo(() => callback, deps);
}

export function useEffect(create: () => void | (() => void), deps?: readonly any[]): void {
	const fiber = requireCurrentFiber("useEffect");
	const idx = currentHookIndex++;
	let hook = fiber.hooks[idx] as EffectHook | undefined;
	if (!hook) {
		hook = { kind: "effect", create, cleanup: undefined, deps, hasEffect: true };
		fiber.hooks[idx] = hook;
	} else if (deps === undefined || !areDepsEqual(hook.deps, deps)) {
		hook.create = create;
		hook.deps = deps;
		hook.hasEffect = true;
	}
}

export const useLayoutEffect = useEffect;

// ---------------------------------------------------------------- Reconciler

function setRef(ref: Ref, value: HostInstance | undefined): void {
	if (!ref) return;
	if (typeof ref === "function") {
		ref(value);
	} else if (typeof ref === "object") {
		ref.current = value;
	}
}

function setHostProperty(inst: HostInstance, key: string, value: unknown): void {
	if (typeof inst.SetProp === "function") {
		inst.SetProp(key, value);
	} else {
		(inst as any)[key] = value;
	}
}

function applyHostProps(
	fiber: Fiber,
	prevProps: Record<string, any> | undefined,
	nextProps: Record<string, any>,
	isMount: boolean,
): void {
	const inst = fiber.hostInstance!;

	// 1. Regular properties
	for (const key of Object.keys(nextProps)) {
		if (key === "children" || key === "key" || key === "ref" || key === "Event" || key === "Change") continue;
		const nextVal = nextProps[key];
		const prevVal = prevProps ? prevProps[key] : undefined;
		if (isMount || !Object.is(prevVal, nextVal)) {
			setHostProperty(inst, key, nextVal);
			if (!isMount) renderStats.hostUpdates++;
		}
	}

	// 2. Event bindings: Event={{ MouseEnter, MouseLeave, Activated, InputBegan, InputEnded, Focused, FocusLost, ... }}
	const prevEvents: Record<string, ((...args: any[]) => void) | undefined> = prevProps?.Event ?? {};
	const nextEvents: Record<string, ((...args: any[]) => void) | undefined> = nextProps.Event ?? {};
	if (!fiber.eventConnections) fiber.eventConnections = new Map();
	if (!fiber.eventHandlers) fiber.eventHandlers = new Map();

	for (const eventName of Object.keys(prevEvents)) {
		const nextHandler = nextEvents[eventName];
		if (!nextHandler || nextHandler !== fiber.eventHandlers.get(eventName)) {
			const conn = fiber.eventConnections.get(eventName);
			if (conn) {
				conn.Disconnect();
				fiber.eventConnections.delete(eventName);
			}
			fiber.eventHandlers.delete(eventName);
		}
	}
	for (const eventName of Object.keys(nextEvents)) {
		const handler = nextEvents[eventName];
		if (typeof handler !== "function") continue;
		if (fiber.eventHandlers.get(eventName) === handler) continue;
		const existing = fiber.eventConnections.get(eventName);
		if (existing) existing.Disconnect();
		const signal = inst[eventName] as HostSignal | undefined;
		if (signal && typeof signal.Connect === "function") {
			const conn = signal.Connect((...args: any[]) => {
				act(() => handler(inst, ...args));
			});
			fiber.eventConnections.set(eventName, conn);
			fiber.eventHandlers.set(eventName, handler);
		}
	}

	// 3. Change bindings: Change={{ Text: (rbx) => ... }}
	const prevChanges: Record<string, ((rbx: any) => void) | undefined> = prevProps?.Change ?? {};
	const nextChanges: Record<string, ((rbx: any) => void) | undefined> = nextProps.Change ?? {};
	if (!fiber.changeConnections) fiber.changeConnections = new Map();
	if (!fiber.changeHandlers) fiber.changeHandlers = new Map();

	for (const propName of Object.keys(prevChanges)) {
		const nextHandler = nextChanges[propName];
		if (!nextHandler || nextHandler !== fiber.changeHandlers.get(propName)) {
			const conn = fiber.changeConnections.get(propName);
			if (conn) {
				conn.Disconnect();
				fiber.changeConnections.delete(propName);
			}
			fiber.changeHandlers.delete(propName);
		}
	}
	for (const propName of Object.keys(nextChanges)) {
		const handler = nextChanges[propName];
		if (typeof handler !== "function") continue;
		if (fiber.changeHandlers.get(propName) === handler) continue;
		const existing = fiber.changeConnections.get(propName);
		if (existing) existing.Disconnect();
		if (typeof inst.GetPropertyChangedSignal === "function") {
			const signal = inst.GetPropertyChangedSignal(propName);
			if (signal && typeof signal.Connect === "function") {
				const conn = signal.Connect(() => {
					act(() => handler(inst));
				});
				fiber.changeConnections.set(propName, conn);
				fiber.changeHandlers.set(propName, handler);
			}
		}
	}
}

function classifyElement(el: any): { tag: FiberTag; type: any; key: string | undefined; ref: Ref; props: Record<string, any>; container?: HostInstance } | undefined {
	if (el === null || el === undefined || typeof el === "boolean") return undefined;
	if (typeof el === "string" || typeof el === "number") {
		// Bare text nodes are not Roblox host instances; Hula wraps text in <TextRun>/<textlabel>.
		return undefined;
	}
	if (el.$$typeof === REACT_PORTAL_TYPE) {
		const portal = el as ReactPortal;
		return {
			tag: "portal",
			type: REACT_PORTAL_TYPE,
			key: portal.key,
			ref: undefined,
			props: { children: portal.children },
			container: portal.containerInfo,
		};
	}
	if (el.$$typeof === REACT_ELEMENT_TYPE) {
		const elem = el as ReactElement;
		const t = elem.type;
		if (typeof t === "string") {
			return { tag: "host", type: t, key: elem.key, ref: elem.ref, props: elem.props };
		}
		if (t === REACT_FRAGMENT_TYPE || t === REACT_STRICT_MODE_TYPE) {
			return { tag: "fragment", type: t, key: elem.key, ref: undefined, props: elem.props };
		}
		if (typeof t === "function") {
			return { tag: "function", type: t, key: elem.key, ref: elem.ref, props: elem.props };
		}
		if (t && typeof t === "object") {
			if (t.$$typeof === REACT_MEMO_TYPE) {
				return { tag: "memo", type: t, key: elem.key, ref: elem.ref, props: elem.props };
			}
			if (t.$$typeof === REACT_PROVIDER_TYPE) {
				return { tag: "provider", type: t, key: elem.key, ref: undefined, props: elem.props };
			}
		}
	}
	return undefined;
}

function normalizeChildList(children: any): any[] {
	if (children === null || children === undefined || typeof children === "boolean") return [];
	if (!Array.isArray(children)) return [children];
	const out: any[] = [];
	for (let i = 0; i < children.length; i++) {
		const item = children[i];
		if (Array.isArray(item)) {
			// Flatten nested arrays (e.g. list.map(...)) into the child list
			flattenChildrenInto(item, out);
		} else {
			// Preserve null/undefined/boolean placeholders so conditional siblings keep stable slot indices
			out.push(item);
		}
	}
	return out;
}

function propagateContextChange(fiber: Fiber, ctx: ReactContext<any>): void {
	for (const child of fiber.children) {
		// Stop descending if a nested provider shadows the same context
		if (child.tag === "provider" && child.type._context === ctx) continue;
		if (child.contextDeps && child.contextDeps.has(ctx)) {
			child.contextDirty = true;
			let p = child.parent;
			while (p && p !== fiber) {
				p.hasDirtyDescendant = true;
				p = p.parent;
			}
			fiber.hasDirtyDescendant = true;
		}
		propagateContextChange(child, ctx);
	}
}

function reparentDirectHostChildren(fiber: Fiber, newParentHost: HostInstance): void {
	for (const child of fiber.children) {
		if (child.tag === "host" && child.hostInstance) {
			child.hostInstance.Parent = newParentHost;
		} else if (child.tag !== "portal") {
			reparentDirectHostChildren(child, newParentHost);
		}
	}
}

function unmountFiber(fiber: Fiber): void {
	if (fiber.unmounted) return;
	fiber.unmounted = true;

	// Unmount children first
	for (const child of fiber.children) {
		unmountFiber(child);
	}
	fiber.children = [];

	// Run effect cleanups
	for (const hook of fiber.hooks) {
		if (hook.kind === "effect" && hook.cleanup) {
			const fn = hook.cleanup;
			hook.cleanup = undefined;
			fn();
		}
	}

	// Disconnect host events/changes, clear ref, destroy instance
	if (fiber.tag === "host" && fiber.hostInstance) {
		if (fiber.eventConnections) {
			for (const conn of fiber.eventConnections.values()) conn.Disconnect();
			fiber.eventConnections.clear();
		}
		if (fiber.eventHandlers) fiber.eventHandlers.clear();
		if (fiber.changeConnections) {
			for (const conn of fiber.changeConnections.values()) conn.Disconnect();
			fiber.changeConnections.clear();
		}
		if (fiber.changeHandlers) fiber.changeHandlers.clear();

		setRef(fiber.ref, undefined);
		fiber.hostInstance.Destroy();
		fiber.hostInstance = undefined;
	}
}

function mountFiber(
	spec: NonNullable<ReturnType<typeof classifyElement>>,
	parent: Fiber,
	parentHost: HostInstance,
	root: ReactRootInternal,
	slotIndex: number,
): Fiber {
	const fiber: Fiber = {
		tag: spec.tag,
		type: spec.type,
		key: spec.key,
		ref: spec.ref,
		props: spec.props,
		root,
		parent,
		children: [],
		hooks: [],
		renderCount: 0,
		slotIndex,
		dirty: false,
		contextDirty: false,
		hasDirtyDescendant: false,
		unmounted: false,
	};

	if (spec.tag === "host") {
		const className = resolveClassName(spec.type);
		const inst = root.createInstance(className);
		renderStats.hostCreates++;
		if (spec.key !== undefined && spec.props.Name === undefined) {
			setHostProperty(inst, "Name", spec.key);
		}
		fiber.hostInstance = inst;
		applyHostProps(fiber, undefined, spec.props, true);
		inst.Parent = parentHost;
		reconcileChildren(fiber, normalizeChildList(spec.props.children), inst);
		if (spec.ref) {
			root.pendingRefs.push(() => {
				if (!fiber.unmounted) setRef(fiber.ref, inst);
			});
		}
		return fiber;
	}

	if (spec.tag === "portal") {
		const target = spec.container!;
		fiber.portalContainer = target;
		reconcileChildren(fiber, normalizeChildList(spec.props.children), target);
		return fiber;
	}

	if (spec.tag === "fragment" || spec.tag === "provider") {
		reconcileChildren(fiber, normalizeChildList(spec.props.children), parentHost);
		return fiber;
	}

	if (spec.tag === "function" || spec.tag === "memo") {
		const fn = spec.tag === "memo" ? (spec.type as MemoComponent).type : spec.type;
		const rendered = invokeComponent(fiber, fn, spec.props);
		reconcileChildren(fiber, normalizeChildList(rendered), parentHost);
		return fiber;
	}

	return fiber;
}

function invokeComponent(fiber: Fiber, fn: (props: any) => any, props: Record<string, any>): any {
	const prevFiber = currentFiber;
	const prevIndex = currentHookIndex;
	currentFiber = fiber;
	currentHookIndex = 0;
	fiber.contextDeps?.clear();
	fiber.dirty = false;
	fiber.contextDirty = false;
	fiber.renderCount++;
	renderStats.componentRenders++;

	let result: any;
	try {
		if (typeof (fn as any)?.prototype?.render === "function") {
			const inst = new (fn as any)(props);
			result = inst.render();
		} else {
			result = fn(props);
		}
	} finally {
		currentFiber = prevFiber;
		currentHookIndex = prevIndex;
	}

	for (const hook of fiber.hooks) {
		if (hook.kind === "effect" && hook.hasEffect) {
			hook.hasEffect = false;
			fiber.root.pendingEffects.push({ fiber, hook });
		}
	}
	return result;
}

function updateFiber(
	fiber: Fiber,
	spec: NonNullable<ReturnType<typeof classifyElement>>,
	parentHost: HostInstance,
): void {
	const prevProps = fiber.props;
	const prevRef = fiber.ref;

	if (fiber.tag === "host") {
		fiber.props = spec.props;
		fiber.ref = spec.ref;
		const inst = fiber.hostInstance!;
		applyHostProps(fiber, prevProps, spec.props, false);
		if (inst.Parent !== parentHost) {
			inst.Parent = parentHost;
		}
		if (prevRef !== spec.ref) {
			if (prevRef) setRef(prevRef, undefined);
			if (spec.ref) {
				fiber.root.pendingRefs.push(() => {
					if (!fiber.unmounted) setRef(fiber.ref, inst);
				});
			}
		}
		fiber.dirty = false;
		fiber.hasDirtyDescendant = false;
		reconcileChildren(fiber, normalizeChildList(spec.props.children), inst);
		return;
	}

	if (fiber.tag === "portal") {
		const target = spec.container!;
		const containerChanged = fiber.portalContainer !== target;
		fiber.props = spec.props;
		fiber.portalContainer = target;
		fiber.dirty = false;
		fiber.hasDirtyDescendant = false;
		if (containerChanged) {
			reparentDirectHostChildren(fiber, target);
		}
		reconcileChildren(fiber, normalizeChildList(spec.props.children), target);
		return;
	}

	if (fiber.tag === "provider") {
		const valueChanged = !Object.is(prevProps.value, spec.props.value);
		fiber.props = spec.props;
		fiber.dirty = false;
		fiber.hasDirtyDescendant = false;
		if (valueChanged) {
			propagateContextChange(fiber, fiber.type._context);
		}
		reconcileChildren(fiber, normalizeChildList(spec.props.children), parentHost);
		return;
	}

	if (fiber.tag === "fragment") {
		fiber.props = spec.props;
		fiber.dirty = false;
		fiber.hasDirtyDescendant = false;
		reconcileChildren(fiber, normalizeChildList(spec.props.children), parentHost);
		return;
	}

	if (fiber.tag === "memo") {
		const memoComp = fiber.type as MemoComponent;
		const canBail = !fiber.dirty && !fiber.contextDirty && memoComp.compare(prevProps, spec.props);
		fiber.props = spec.props;
		fiber.ref = spec.ref;
		if (canBail) {
			renderStats.memoBailouts++;
			if (fiber.hasDirtyDescendant) {
				fiber.hasDirtyDescendant = false;
				traverseDirtySubtree(fiber, parentHost);
			}
			return;
		}
		fiber.hasDirtyDescendant = false;
		const rendered = invokeComponent(fiber, memoComp.type, spec.props);
		reconcileChildren(fiber, normalizeChildList(rendered), parentHost);
		return;
	}

	if (fiber.tag === "function") {
		fiber.props = spec.props;
		fiber.ref = spec.ref;
		fiber.hasDirtyDescendant = false;
		const rendered = invokeComponent(fiber, fiber.type, spec.props);
		reconcileChildren(fiber, normalizeChildList(rendered), parentHost);
	}
}

function traverseDirtySubtree(fiber: Fiber, parentHost: HostInstance): void {
	const childHost =
		fiber.tag === "host"
			? fiber.hostInstance!
			: fiber.tag === "portal"
				? fiber.portalContainer!
				: parentHost;

	for (const child of fiber.children) {
		if (child.dirty || child.contextDirty) {
			if (child.tag === "function" || child.tag === "memo") {
				const fn = child.tag === "memo" ? (child.type as MemoComponent).type : child.type;
				child.hasDirtyDescendant = false;
				const rendered = invokeComponent(child, fn, child.props);
				reconcileChildren(child, normalizeChildList(rendered), childHost);
			} else {
				child.dirty = false;
				child.contextDirty = false;
				if (child.hasDirtyDescendant) {
					child.hasDirtyDescendant = false;
					traverseDirtySubtree(child, childHost);
				}
			}
		} else if (child.hasDirtyDescendant) {
			child.hasDirtyDescendant = false;
			traverseDirtySubtree(child, childHost);
		}
	}
}

function reconcileChildren(parent: Fiber, nextElements: any[], parentHost: HostInstance): void {
	const oldChildren = parent.children;

	// Build lookup maps for keyed and unkeyed old fibers
	const keyedOld = new Map<string, Fiber>();
	const unkeyedOld = new Map<number, Fiber>();
	for (let i = 0; i < oldChildren.length; i++) {
		const old = oldChildren[i];
		if (old.key !== undefined) {
			keyedOld.set(old.key, old);
		} else {
			unkeyedOld.set(old.slotIndex, old);
		}
	}

	const usedOld = new Set<Fiber>();
	const nextChildren: Fiber[] = [];

	for (let i = 0; i < nextElements.length; i++) {
		const spec = classifyElement(nextElements[i]);
		if (!spec) continue;

		let matched: Fiber | undefined;
		if (spec.key !== undefined) {
			const candidate = keyedOld.get(spec.key);
			if (candidate && !usedOld.has(candidate) && candidate.tag === spec.tag && candidate.type === spec.type) {
				matched = candidate;
			}
		} else {
			const candidate = unkeyedOld.get(i);
			if (candidate && !usedOld.has(candidate) && candidate.tag === spec.tag && candidate.type === spec.type) {
				matched = candidate;
			}
		}

		if (matched) {
			usedOld.add(matched);
			matched.slotIndex = i;
			updateFiber(matched, spec, parentHost);
			nextChildren.push(matched);
		} else {
			const created = mountFiber(spec, parent, parentHost, parent.root, i);
			nextChildren.push(created);
		}
	}

	// Unmount any old fibers that were not reused
	for (const old of oldChildren) {
		if (!usedOld.has(old)) {
			unmountFiber(old);
		}
	}

	parent.children = nextChildren;
}

// ---------------------------------------------------------------- Root, flush(), act()

export interface ReactRoot {
	render(element: any): void;
	unmount(): void;
}

class ReactRootInternal implements ReactRoot {
	container: HostInstance;
	rootFiber: Fiber;
	pendingEffects: PendingEffect[] = [];
	pendingRefs: Array<() => void> = [];
	needsWork = false;
	private adapter?: HostAdapter;
	private currentElement: any = undefined;
	private hasElementUpdate = false;

	constructor(container: HostInstance, adapter?: HostAdapter) {
		this.container = container;
		this.adapter = adapter;
		this.rootFiber = {
			tag: "root",
			type: null,
			key: undefined,
			ref: undefined,
			props: {},
			root: this,
			parent: undefined,
			children: [],
			hooks: [],
			renderCount: 0,
			slotIndex: 0,
			dirty: false,
			contextDirty: false,
			hasDirtyDescendant: false,
			unmounted: false,
		};
		activeRoots.add(this);
	}

	createInstance(className: string): HostInstance {
		if (this.adapter) return this.adapter.createInstance(className);
		return defaultCreateInstance(className);
	}

	render(element: any): void {
		this.currentElement = element;
		this.hasElementUpdate = true;
		this.needsWork = true;
		flushPending = true;
		if (batchDepth === 0 && !isFlushing) {
			flush();
		}
	}

	unmount(): void {
		for (const child of this.rootFiber.children) {
			unmountFiber(child);
		}
		this.rootFiber.children = [];
		this.rootFiber.unmounted = true;
		this.pendingEffects = [];
		this.pendingRefs = [];
		this.needsWork = false;
		activeRoots.delete(this);
	}

	performWork(): boolean {
		if (!this.needsWork || this.rootFiber.unmounted) return false;
		this.needsWork = false;

		if (this.hasElementUpdate) {
			this.hasElementUpdate = false;
			this.rootFiber.hasDirtyDescendant = false;
			reconcileChildren(this.rootFiber, normalizeChildList(this.currentElement), this.container);
		} else if (this.rootFiber.hasDirtyDescendant) {
			this.rootFiber.hasDirtyDescendant = false;
			traverseDirtySubtree(this.rootFiber, this.container);
		}

		// Commit refs after tree construction
		if (this.pendingRefs.length > 0) {
			const refs = this.pendingRefs;
			this.pendingRefs = [];
			for (const fn of refs) fn();
		}

		return true;
	}

	flushEffects(): void {
		if (this.pendingEffects.length === 0) return;
		const queue = this.pendingEffects;
		this.pendingEffects = [];
		for (const { fiber, hook } of queue) {
			if (fiber.unmounted) continue;
			if (hook.cleanup) {
				const cleanup = hook.cleanup;
				hook.cleanup = undefined;
				cleanup();
			}
			const result = hook.create();
			if (typeof result === "function") {
				hook.cleanup = result;
			}
		}
	}
}

export function createRoot(container: HostInstance, adapter?: HostAdapter): ReactRoot {
	return new ReactRootInternal(container, adapter);
}

const MAX_FLUSH_PASSES = 50;

export function flush(): void {
	if (isFlushing) return;
	isFlushing = true;
	try {
		let passes = 0;
		while (flushPending) {
			if (++passes > MAX_FLUSH_PASSES) {
				throw new Error(`Maximum update depth exceeded (${MAX_FLUSH_PASSES} flush passes). Check for infinite useEffect/setState loops.`);
			}
			flushPending = false;
			for (const root of [...activeRoots]) {
				root.performWork();
			}
			for (const root of [...activeRoots]) {
				root.flushEffects();
			}
		}
	} finally {
		isFlushing = false;
	}
}

export function act<T>(fn: () => T): T {
	batchDepth++;
	let result: T;
	try {
		result = fn();
	} finally {
		batchDepth--;
	}
	if (batchDepth === 0) {
		flush();
	}
	return result;
}

// ---------------------------------------------------------------- Mock module exports

class Component<P = any, S = any> {
	props: P;
	state: S = {} as S;
	constructor(props: P) {
		this.props = props;
	}
	setState(partial: Partial<S>) {
		this.state = { ...this.state, ...partial };
	}
	render(): any {
		return (this.props as any)?.children;
	}
}

export const ReactMock = {
	Component,
	ReactComponent: <T>(cls: T) => cls,
	ReactPureComponent: <T>(cls: T) => cls,
	createElement,
	Fragment,
	StrictMode,
	Children,
	createContext,
	useContext,
	useState,
	useReducer,
	useRef,
	useMemo,
	useCallback,
	useEffect,
	useLayoutEffect,
	memo,
	default: undefined as any,
};
ReactMock.default = ReactMock;

export const ReactRobloxMock = {
	createPortal,
	createRoot,
	default: undefined as any,
};
ReactRobloxMock.default = ReactRobloxMock;
