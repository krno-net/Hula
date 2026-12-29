// Panels share a percentage layout. Each divider moves only its two neighbors.
import React, { Children, createContext, useContext, useEffect, useRef, useState } from "@rbxts/react";
import { cn, getFocusedTextBox, Hula, onInputBegan, onInputChanged, onInputEnded, type HtmlNode } from "@hula/core";

interface Part {
	className?: string;
	style?: string;
}

export interface ResizablePanelGroupProps extends Part, React.PropsWithChildren {
	orientation?: "horizontal" | "vertical";
	onLayoutChange?: (sizes: number[]) => void;
}

export interface ResizablePanelProps extends Part {
	children?: HtmlNode;
	defaultSize?: number | string;
	minSize?: number | string;
	maxSize?: number | string;
}

export interface ResizableHandleProps extends Part {
	withHandle?: boolean;
}

interface Panel {
	node: React.Element;
	handle?: React.Element;
	min: number;
	max: number;
	initial?: number;
}

interface Divider {
	vertical: boolean;
	position: number;
	value: number;
	min: number;
	max: number;
	extent: () => number;
	resize: (value: number) => void;
}

const EPSILON = 0.000001;
const DividerContext = createContext<Divider | undefined>(undefined);

export function ResizablePanelGroup(props: ResizablePanelGroupProps) {
	const orientation = props.orientation ?? "horizontal";
	const vertical = orientation === "vertical";
	const host = useRef<Frame>();
	const panels = collectPanels(props.children);
	const [layout, setLayout] = useState<number[]>([]);
	const sizes = fitPanels(panels, layout);
	const latest = useRef(sizes);
	latest.current = sizes;

	function resize(index: number, value: number) {
		const current = latest.current;
		const delta = value - current[index];
		if (math.abs(delta) < EPSILON) return;
		const updated = [...current];
		updated[index] = value;
		updated[index + 1] -= delta;
		latest.current = updated;
		setLayout(updated);
		props.onLayoutChange?.([...updated]);
	}

	let offset = 0;
	const slots: React.Element[] = [];
	panels.forEach((panel, i) => {
		const size = sizes[i];
		const start = offset / 100;
		offset += size;
		slots.push(
			<frame key={panel.node.key ?? `panel-${i}`} BackgroundTransparency={1} ClipsDescendants={true}
				Position={vertical ? UDim2.fromScale(0, start) : UDim2.fromScale(start, 0)}
				Size={vertical ? UDim2.fromScale(1, size / 100) : UDim2.fromScale(size / 100, 1)}>
				{panel.node}
			</frame>,
		);
		const neighbor = panels[i + 1];
		if (!panel.handle || !neighbor) return;
		const total = size + sizes[i + 1];
		const min = math.max(panel.min, total - neighbor.max);
		const max = math.min(panel.max, total - neighbor.min);
		const divider: Divider = {
			vertical, position: offset / 100, value: size, min, max,
			extent: () => (vertical ? host.current?.AbsoluteSize.Y : host.current?.AbsoluteSize.X) ?? 0,
			resize: (value) => {
				if (min < max) resize(i, math.clamp(value, min, max));
			},
		};
		slots.push(
			<DividerContext.Provider key={`divider-${i}`} value={divider}>{panel.handle}</DividerContext.Provider>,
		);
	});

	return (
		<div class={cn("resizable-panel-group", props.className)} data-orientation={orientation} style={props.style}>
			<frame ref={host} BackgroundTransparency={1} Size={UDim2.fromScale(1, 1)}>{slots}</frame>
		</div>
	);
}

export function ResizablePanel(props: ResizablePanelProps) {
	return <div class={cn("resizable-panel", props.className)} style={props.style}>{props.children}</div>;
}

export function ResizableHandle(props: ResizableHandleProps) {
	const divider = useContext(DividerContext);
	const [focused, setFocused] = useState(false);
	const [hovered, setHovered] = useState(false);
	const [dragging, setDragging] = useState(false);
	const latest = useRef(divider);
	latest.current = divider;
	const release = useRef<() => void>();
	const vertical = divider?.vertical;
	const enabled = divider !== undefined && divider.min < divider.max;

	useEffect(() => {
		setDragging(false);
		return () => release.current?.();
	}, [vertical, enabled]);

	useEffect(() => {
		if (!focused || !enabled) return;
		const connection = onInputBegan((input, processed) => {
			const current = latest.current;
			if (processed || !current || release.current || getFocusedTextBox() !== undefined) return;
			const key = input.KeyCode;
			if (key === Enum.KeyCode.Home) current.resize(current.min);
			else if (key === Enum.KeyCode.End) current.resize(current.max);
			else if (key === (vertical ? Enum.KeyCode.Up : Enum.KeyCode.Left)) current.resize(current.value - 5);
			else if (key === (vertical ? Enum.KeyCode.Down : Enum.KeyCode.Right)) current.resize(current.value + 5);
		});
		return () => connection.Disconnect();
	}, [focused, enabled, vertical]);

	function beginDrag(_: TextButton, input: InputObject) {
		const kind = input.UserInputType;
		const touch = kind === Enum.UserInputType.Touch;
		if (!divider || !enabled || release.current || (!touch && kind !== Enum.UserInputType.MouseButton1)) return;
		const extent = divider.extent();
		if (extent <= 0) return;
		const start = vertical ? input.Position.Y : input.Position.X;
		const initial = divider.value;
		const moved = onInputChanged((event) => {
			if (touch ? event !== input : event.UserInputType !== Enum.UserInputType.MouseMovement) return;
			const position = vertical ? event.Position.Y : event.Position.X;
			latest.current?.resize(initial + (position - start) * 100 / extent);
		});
		const ended = onInputEnded((event) => {
			if (touch ? event !== input : event.UserInputType !== kind) return;
			release.current?.();
			setDragging(false);
		});
		release.current = () => {
			moved.Disconnect();
			ended.Disconnect();
			release.current = undefined;
		};
		setDragging(true);
	}

	if (!divider) return undefined;
	const position = divider.position;
	const active = focused || dragging;
	const orientation = vertical ? "horizontal" : "vertical";
	return (
		<textbutton Text={`Resize panel, ${math.round(divider.value)}%`} TextTransparency={1}
			BackgroundTransparency={1} AutoButtonColor={false} Active={enabled} Selectable={enabled} ZIndex={2}
			AnchorPoint={vertical ? new Vector2(0, 0.5) : new Vector2(0.5, 0)}
			Position={vertical ? UDim2.fromScale(0, position) : UDim2.fromScale(position, 0)}
			Size={vertical ? new UDim2(1, 0, 0, 24) : new UDim2(0, 24, 1, 0)}
			Event={{
				InputBegan: beginDrag,
				SelectionGained: () => setFocused(true), SelectionLost: () => setFocused(false),
				MouseEnter: () => setHovered(true), MouseLeave: () => setHovered(false),
			}}>
			<div class={cn("resizable-handle", props.className)} style={props.style}
				role="separator" aria-label="Resize panel" aria-valuenow={divider.value}
				aria-valuemin={divider.min} aria-valuemax={divider.max} aria-disabled={!enabled}
				aria-orientation={orientation} data-orientation={orientation}
				data-state={active ? "active" : hovered && enabled ? "hover" : "idle"}>
				<div class="resizable-line" />
			</div>
			{props.withHandle && (
				<div class="resizable-grip-layer" data-orientation={orientation} aria-hidden="true">
					<div class="resizable-grip">{vertical ? "⋯" : "⋮"}</div>
				</div>
			)}
		</textbutton>
	);
}

function collectPanels(children: React.ReactNode) {
	const panels: Panel[] = [];
	const elements = Children.toArray(children).filter(
		(node): node is React.Element => typeIs(node, "table") && "type" in node && "props" in node,
	);
	for (const node of elements) {
		if (node.type === ResizablePanel) {
			const props: ResizablePanelProps = node.props;
			const min = percent(props.minSize) ?? 0;
			const max = math.max(min, percent(props.maxSize) ?? 100);
			panels.push({ node, min, max, initial: percent(props.defaultSize) });
		} else if (node.type === ResizableHandle && panels.size() > 0) {
			panels[panels.size() - 1].handle = node;
		}
	}
	return panels;
}

function percent(value: number | string | undefined) {
	if (value === undefined) return undefined;
	const amount = typeIs(value, "number") ? value : tonumber(value.match("^%s*(%-?%d*%.?%d+)%%%s*$")[0] ?? "");
	return amount !== undefined && math.abs(amount) < math.huge ? math.clamp(amount, 0, 100) : undefined;
}

function fitPanels(panels: Panel[], layout: number[]) {
	const restored = layout.size() === panels.size();
	const flexible: number[] = [];
	const specified: number[] = [];
	let remaining = 100;
	const base = panels.map((panel, i) => {
		const initial = restored ? layout[i] : panel.initial;
		if (initial === undefined) {
			flexible.push(i);
			return 0;
		}
		specified.push(i);
		const size = math.clamp(initial, panel.min, panel.max);
		remaining -= size;
		return size;
	});

	const sizes = [...base];
	// Rebalance the unfixed panels from their starting sizes after each limit is reached.
	for (const group of [flexible, specified]) {
		let candidates = group;
		for (let pass = 0; pass < group.size() && candidates.size() > 0; pass++) {
			for (const i of candidates) remaining += sizes[i] - base[i];
			const share = remaining / candidates.size();
			for (const i of candidates) {
				sizes[i] = math.clamp(base[i] + share, panels[i].min, panels[i].max);
				remaining -= sizes[i] - base[i];
			}
			if (math.abs(remaining) <= EPSILON) return sizes;
			candidates = candidates.filter((i) => remaining > 0 ? sizes[i] < panels[i].max : sizes[i] > panels[i].min);
		}
	}
	// Incompatible bounds cannot fill the group. Preserve the proportions of the nearest limits.
	if (math.abs(remaining) > EPSILON) {
		const total = 100 - remaining;
		return sizes.map((size) => total > 0 ? size * 100 / total : 100 / sizes.size());
	}
	return sizes;
}
