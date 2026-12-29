// First-class mount() + deterministic unmount() + live updateCss() for standalone/hot-reload hosts.
import React, { useEffect, useState } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players, StarterGui } from "@rbxts/services";
import { HulaErrorBoundary } from "./errorBoundary";
import { Hula, HulaProvider, type HulaProviderProps } from "./hula";
import type { DocumentRegistry } from "./html/document";
import type { AgentPresence } from "./html/presence";

declare const gethui: (() => Instance | undefined) | undefined;

/** Resolves the default ScreenGui parent: gethui() when available, else LocalPlayer's PlayerGui (BasePlayerGui), else CoreGui/StarterGui. */
function resolveDefaultParent(): Instance {
	if (typeIs(gethui, "function")) {
		const [ok, hui] = pcall(gethui);
		if (ok && typeIs(hui, "Instance")) return hui;
	}
	const player = Players.LocalPlayer;
	if (player !== undefined) {
		const playerGui = player.FindFirstChildOfClass("PlayerGui") ?? player.WaitForChild("PlayerGui", 5);
		if (playerGui !== undefined) return playerGui;
	}
	return game.FindFirstChild("CoreGui") ?? StarterGui;
}

export { HulaErrorBoundary };

export interface MountOptions extends Omit<HulaProviderProps, "children"> {
	/** Parent container for the auto-created ScreenGui. Defaults to LocalPlayer.PlayerGui. */
	parent?: Instance;
	/** Optional existing ScreenGui to mount into (ZIndexBehavior will be set to Sibling). */
	screenGui?: ScreenGui;
	/** Name for the auto-created ScreenGui. Defaults to "HulaApp". */
	name?: string;
	/** Sets ScreenGui.IgnoreGuiInset so topbar-docked elements can render inside Roblox's topbar inset band. Defaults to false. */
	ignoreGuiInset?: boolean;
}

export interface MountHandle {
	/** Cleanly unmounts the React tree, disposes DocumentRegistry, resets MouseIcon, cancels timers, and destroys the owned ScreenGui. */
	unmount: () => void;
	/** Updates CSS strings live without unmounting the React tree (instant CSS-only hot reload). */
	updateCss: (sheets: string[]) => void;
	/** Updates root classes (e.g. "dark" / "") live without unmounting. */
	updateClassName: (className: string) => void;
	/** Updates live AI cursors & dotted component highlights imperatively (zero React re-renders). */
	setPresence: (agents: AgentPresence[]) => void;
	/** Clears all active AI cursors & component highlights. */
	clearPresence: () => void;
	/** Toggles experimental backdrop-filter: blur() (DepthOfField + Camera Glass quads) live. */
	setExperimentalBackdropBlur: (enabled: boolean) => void;
	/** The ScreenGui hosting the mounted Hula application. */
	readonly screenGui: ScreenGui;
}

/**
 * Mounts a Hula React element (or component function) into a ScreenGui with ZIndexBehavior = Sibling
 * and returns a deterministic handle for full unload and live CSS hot-reload.
 */
export function mount(element: React.Element | (() => React.Element), options: MountOptions = {}): MountHandle {
	const ownsScreenGui = options.screenGui === undefined;
	const screenGui = options.screenGui ?? new Instance("ScreenGui");
	if (ownsScreenGui) {
		screenGui.Name = options.name ?? "HulaApp";
		screenGui.ResetOnSpawn = false;
		if (options.ignoreGuiInset !== undefined) {
			screenGui.IgnoreGuiInset = options.ignoreGuiInset;
		}
	}
	screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	if (ownsScreenGui) {
		screenGui.Parent = options.parent ?? resolveDefaultParent();
	}

	let currentCss: string[] | undefined = options.css;
	let currentClassName: string | undefined = options.className;
	let setCssState: ((sheets: string[]) => void) | undefined;
	let setClassState: ((cls: string) => void) | undefined;
	let activeDoc: DocumentRegistry | undefined;
	let pendingPresence: AgentPresence[] | undefined = options.presence;

	const handleDocument = (doc: DocumentRegistry) => {
		activeDoc = doc;
		if (pendingPresence !== undefined) {
			doc.presence.setAgents(pendingPresence);
		}
		options.onDocument?.(doc);
	};

	const Host = () => {
		const [css, setCss] = useState<string[] | undefined>(currentCss);
		const [className, setClassName] = useState<string | undefined>(currentClassName);
		useEffect(() => {
			setCssState = (sheets) => setCss(sheets);
			setClassState = (cls) => setClassName(cls);
			return () => {
				setCssState = undefined;
				setClassState = undefined;
			};
		}, []);

		const content = typeIs(element, "function")
			? React.createElement(element as React.FunctionComponent)
			: element;

		return (
			<HulaProvider
				styles={options.styles}
				previewSources={options.previewSources}
				css={css}
				className={className}
				font={options.font}
				icons={options.icons}
				scale={options.scale}
				initialZoom={options.initialZoom}
				enableZoom={options.enableZoom}
				onError={options.onError}
				onDocument={handleDocument}
				experimentalBackdropBlur={options.experimentalBackdropBlur}
				randomizeNames={options.randomizeNames}
				debug={options.debug}
			>
				{content}
			</HulaProvider>
		);
	};

	const container = new Instance("Folder");
	const root = createRoot(container);
	root.render(createPortal(<Host />, screenGui));

	let unmounted = false;
	return {
		screenGui,
		updateCss: (sheets) => {
			if (unmounted) return;
			currentCss = sheets;
			setCssState?.(sheets);
		},
		updateClassName: (cls) => {
			if (unmounted) return;
			currentClassName = cls;
			setClassState?.(cls);
		},
		setPresence: (agents) => {
			if (unmounted) return;
			pendingPresence = agents;
			activeDoc?.presence.setAgents(agents);
		},
		clearPresence: () => {
			if (unmounted) return;
			pendingPresence = [];
			activeDoc?.presence.clear();
		},
		setExperimentalBackdropBlur: (enabled) => {
			if (unmounted) return;
			activeDoc?.blur.setEnabled(enabled);
		},
		unmount: () => {
			if (unmounted) return;
			unmounted = true;
			setCssState = undefined;
			setClassState = undefined;
			activeDoc = undefined;
			pendingPresence = undefined;
			root.unmount();
			container.Destroy();
			if (ownsScreenGui) screenGui.Destroy();
		},
	};
}
