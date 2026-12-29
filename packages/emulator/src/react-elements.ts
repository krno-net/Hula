// React element construction, host adapter and child normalization.
import { createRobloxInstance } from "./instances";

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

export function resolveClassName(tag: string): string {
	return ROBLOX_CLASS_NAMES[tag] ?? ROBLOX_CLASS_NAMES[tag.toLowerCase()] ?? tag;
}

// ---------------------------------------------------------------- Host adapter (defaults to createRobloxInstance)

let activeHostAdapter: HostAdapter | undefined;

export function setHostAdapter(adapter: HostAdapter | undefined): void {
	activeHostAdapter = adapter;
}

export function defaultCreateInstance(className: string): HostInstance {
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
	/** Gives each element a key from its place, as React does, so a child that comes and goes leaves the others alone. */
	toArray(children: any): any[] {
		const out: any[] = [];
		const add = (item: any, path: string) => {
			if (Array.isArray(item)) item.forEach((child, i) => add(child, `${path}:${child?.key !== undefined ? "$" + child.key : i}`));
			else if (item?.$$typeof) out.push({ ...item, key: path });
			else if (item !== null && item !== undefined && typeof item !== "boolean") out.push(item);
		};
		(Array.isArray(children) ? children : [children]).forEach((child, i) => add(child, "." + (child?.key !== undefined && !Array.isArray(child) ? "$" + child.key : i)));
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

export type FiberTag = "root" | "host" | "function" | "memo" | "fragment" | "provider" | "portal";
export function classifyElement(el: any): { tag: FiberTag; type: any; key: string | undefined; ref: Ref; props: Record<string, any>; container?: HostInstance } | undefined {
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

export function normalizeChildList(children: any): any[] {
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
