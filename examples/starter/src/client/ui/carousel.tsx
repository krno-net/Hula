// A single-slide carousel. The array and compound forms share navigation and swipe handling.
import React, { Children, createContext, useContext, useEffect, useMemo, useRef, useState } from "@rbxts/react";
import { TweenService } from "@rbxts/services";
import { cn, Hula, onInputEnded, type HtmlNode } from "@hula/core";

const SLIDE_TWEEN = new TweenInfo(0.28, Enum.EasingStyle.Cubic, Enum.EasingDirection.Out);

type SelectionListener = (api: CarouselApi) => void;

export interface CarouselApi {
	selectedScrollSnap: () => number;
	scrollSnapList: () => number[];
	canScrollPrev: () => boolean;
	canScrollNext: () => boolean;
	scrollPrev: () => void;
	scrollNext: () => void;
	scrollTo: (index: number) => void;
	on: (event: "select", listener: SelectionListener) => CarouselApi;
	off: (event: "select", listener: SelectionListener) => CarouselApi;
}

interface PartProps {
	className?: string;
	style?: string;
	children?: HtmlNode;
}

type ControlProps = PartProps & { disabled?: boolean; label?: string };

export interface CarouselProps extends React.PropsWithChildren {
	slides?: readonly React.Element[];
	className?: string;
	style?: string;
	width?: number | string;
	height?: number | string;
	label?: string;
	indicator?: "dots" | "counter";
	orientation?: "horizontal" | "vertical";
	loop?: boolean;
	opts?: { loop?: boolean; startIndex?: number };
	index?: number;
	defaultIndex?: number;
	onIndexChange?: (index: number) => void;
	onSelect?: (index: number) => void;
	setApi?: (api: CarouselApi) => void;
}

interface CarouselState {
	api: CarouselApi;
	index: number;
	vertical: boolean;
	height?: number | string;
}

const CarouselContext = createContext<CarouselState | undefined>(undefined);

export function Carousel(props: CarouselProps) {
	const { slides, children, indicator } = props;
	const content = Children.toArray(children).find(
		(child): child is React.ReactElement<React.PropsWithChildren> => typeIs(child, "table") && (child as React.Element).type === CarouselContent,
	);
	const items = slides ?? Children.toArray(content?.props.children);
	const count = items.size();
	const vertical = props.orientation === "vertical";
	const { api, index } = useSelection(props, count);
	const width = dimension("width", props.width);

	return (
		<div
			class={cn("carousel", props.className)}
			style={`${width}${props.style ?? ""}`}
			role="region"
			aria-roledescription="carousel"
			aria-label={props.label}
			data-orientation={props.orientation}
		>
			<div class="carousel-stage" data-selected={count > 0 ? index : undefined}>
				<CarouselContext.Provider value={{ api, index, vertical, height: props.height }}>
					{slides !== undefined ? (
						<>
							<CarouselContent>
								{slides.map((slide, i) => <CarouselItem key={slide.key ?? i}>{slide}</CarouselItem>)}
							</CarouselContent>
							<CarouselPrevious />
							<CarouselNext />
						</>
					) : children}
				</CarouselContext.Provider>
			</div>
			{indicator === "dots" && count > 1 ? (
				<div class="carousel-dots" role="group" aria-label="Choose slide to display">
					{items.map((_, i) => (
						<button
							key={`dot-${i}`}
							class="carousel-dot"
							aria-label={`Go to slide ${i + 1}`}
							aria-current={i === index ? "true" : undefined}
							onClick={() => api.scrollTo(i)}
						>
							<span class="carousel-dot-mark" />
						</button>
					))}
				</div>
			) : indicator === "counter" && count > 0 ? (
				<div class="carousel-counter" role="status">{`${index + 1} / ${count}`}</div>
			) : undefined}
		</div>
	);
}

export function CarouselContent(props: React.PropsWithChildren<{ className?: string; style?: string }>) {
	const state = useContext(CarouselContext);
	const items = Children.toArray(props.children);
	const count = items.size();
	const vertical = state?.vertical ?? false;
	const index = state?.index ?? 0;
	const trackRef = useRef<Frame>();
	const beginSwipe = useSwipe(state?.api, vertical, count);
	const autoHeight = !vertical && state?.height === undefined;
	const sizing = autoHeight ? Enum.AutomaticSize.Y : Enum.AutomaticSize.None;
	const height = dimension("height", state?.height);
	const size = UDim2.fromScale(1, autoHeight ? 0 : 1);
	const previousTrack = useRef<Frame>();

	useEffect(() => {
		const track = trackRef.current;
		if (track === undefined) {
			previousTrack.current = undefined;
			return;
		}
		const target = vertical ? UDim2.fromScale(0, -index) : UDim2.fromScale(-index, 0);
		if (previousTrack.current !== track) {
			previousTrack.current = track;
			track.Position = target;
			return;
		}
		const tween = TweenService.Create(track, SLIDE_TWEEN, { Position: target });
		tween.Play();
		return () => tween.Cancel();
	}, [index, vertical, count]);

	if (count === 0) return <div class="carousel-empty" />;
	return (
		<div class={cn("carousel-viewport", props.className)} style={`${height}${props.style ?? ""}`}>
			<frame
				key="carousel-window"
				BackgroundTransparency={1}
				BorderSizePixel={0}
				ClipsDescendants={true}
				Size={size}
				AutomaticSize={sizing}
				Event={{ InputBegan: beginSwipe }}
			>
				<frame
					key="carousel-track"
					ref={trackRef}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Size={size}
					AutomaticSize={sizing}
				>
					{items.map((slide, i) => (
						<frame
							key={(slide as React.Element).key ?? `slide-${i}`}
							Position={vertical ? UDim2.fromScale(0, i) : UDim2.fromScale(i, 0)}
							BackgroundTransparency={1}
							BorderSizePixel={0}
							Size={size}
							AutomaticSize={sizing}
						>
							{slide}
						</frame>
					))}
				</frame>
			</frame>
		</div>
	);
}

export function CarouselItem(props: PartProps) {
	return (
		<div class={cn("carousel-slide", props.className)} style={props.style} role="group" aria-roledescription="slide">
			{props.children}
		</div>
	);
}

export function CarouselPrevious(props: ControlProps) {
	return useControl(props, true);
}

export function CarouselNext(props: ControlProps) {
	return useControl(props, false);
}

function useControl(props: ControlProps, previous: boolean) {
	const state = useContext(CarouselContext);
	const api = state?.api;
	const enabled = previous ? api?.canScrollPrev() : api?.canScrollNext();
	const arrow = state?.vertical ? (previous ? "↑" : "↓") : (previous ? "‹" : "›");
	return (
		<button
			class={cn(previous ? "carousel-prev" : "carousel-next", props.className)}
			style={props.style}
			aria-label={props.label ?? (previous ? "Previous slide" : "Next slide")}
			disabled={props.disabled || !enabled}
			onClick={previous ? api?.scrollPrev : api?.scrollNext}
		>
			{props.children ?? arrow}
		</button>
	);
}

function dimension(axis: "width" | "height", value: string | number | undefined) {
	if (value === undefined) return "";
	return `${axis}: ${typeIs(value, "number") ? `${value}px` : value};`;
}

function normalizeIndex(value: number, count: number, loop: boolean) {
	if (count < 2 || !(math.abs(value) < math.huge)) return 0;
	const index = math.floor(value);
	return loop ? ((index % count) + count) % count : math.clamp(index, 0, count - 1);
}

function useSelection(props: CarouselProps, count: number) {
	const loop = props.opts?.loop ?? props.loop ?? false;
	const [ownIndex, setIndex] = useState(() => normalizeIndex(props.defaultIndex ?? props.opts?.startIndex ?? 0, count, loop));
	const index = normalizeIndex(props.index ?? ownIndex, count, false);
	const selection = { count, index, loop, controlled: props.index !== undefined, onChange: props.onIndexChange };
	const latest = useRef(selection);
	latest.current = selection;
	const listeners = useMemo(() => new Set<SelectionListener>(), []);
	const api = useMemo<CarouselApi>(() => {
		const scrollTo = (target: number) => {
			const current = latest.current;
			const nextIndex = normalizeIndex(target, current.count, current.loop);
			if (nextIndex === current.index) return;
			if (!current.controlled) {
				current.index = nextIndex;
				setIndex(nextIndex);
			}
			current.onChange?.(nextIndex);
		};
		const controls: CarouselApi = {
			selectedScrollSnap: () => latest.current.index,
			scrollSnapList: () => {
				const snaps: number[] = [];
				const size = latest.current.count;
				for (let i = 0; i < size; i++) snaps.push(i / math.max(1, size - 1));
				return snaps;
			},
			canScrollPrev: () => latest.current.count > 1 && (latest.current.loop || latest.current.index > 0),
			canScrollNext: () => latest.current.count > 1 && (latest.current.loop || latest.current.index < latest.current.count - 1),
			scrollPrev: () => scrollTo(latest.current.index - 1),
			scrollNext: () => scrollTo(latest.current.index + 1),
			scrollTo,
			on: (_, listener) => {
				listeners.add(listener);
				return controls;
			},
			off: (_, listener) => {
				listeners.delete(listener);
				return controls;
			},
		};
		return controls;
	}, []);

	useEffect(() => {
		props.setApi?.(api);
	}, [props.setApi, api]);
	useEffect(() => () => {
		latest.current = { count: 0, index: 0, loop: false, controlled: false, onChange: undefined };
		listeners.clear();
	}, []);
	const previous = useRef(index);
	useEffect(() => {
		if (props.index === undefined && index !== ownIndex) setIndex(index);
		if (index === previous.current) return;
		previous.current = index;
		props.onSelect?.(index);
		for (const listener of listeners) listener(api);
	}, [index, ownIndex, props.index, props.onSelect]);
	return { index, api };
}

function useSwipe(api: CarouselApi | undefined, vertical: boolean, count: number) {
	const release = useRef<RBXScriptConnection>();
	const disconnect = () => {
		release.current?.Disconnect();
		release.current = undefined;
	};
	useEffect(() => disconnect, [api, vertical, count]);

	return (host: Frame, input: InputObject) => {
		const kind = input.UserInputType;
		const touch = kind === Enum.UserInputType.Touch;
		if (api === undefined || count < 2 || release.current !== undefined) return;
		if (!touch && kind !== Enum.UserInputType.MouseButton1) return;
		const start = input.Position;
		const extent = vertical ? host.AbsoluteSize.Y : host.AbsoluteSize.X;
		release.current = onInputEnded((event) => {
			if (touch ? event !== input : event.UserInputType !== kind) return;
			disconnect();
			if (event.UserInputState === Enum.UserInputState.Cancel) return;
			const dx = event.Position.X - start.X;
			const dy = event.Position.Y - start.Y;
			const distance = vertical ? dy : dx;
			const cross = vertical ? dx : dy;
			if (math.abs(distance) <= math.abs(cross) || math.abs(distance) < math.clamp(extent * 0.1, 12, 48)) return;
			if (distance < 0) api.scrollNext();
			else api.scrollPrev();
		});
	};
}
