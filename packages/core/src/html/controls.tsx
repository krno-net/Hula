// Native pieces of HTML controls that CSS alone cannot draw: list markers, the range slider,
// the <select> popup, progress fills, and the event objects handlers receive.
import React, { createContext, useEffect, useMemo, useRef, useState } from "@rbxts/react";
import { createPortal } from "@rbxts/react-roblox";
import { RunService } from "@rbxts/services";
import { onInputChanged, onInputEnded } from "../input";
import { selectGlyphProps, type SelectTextProps } from "../layout/layout";
import { iconImageProps, type ResolvedIcon } from "./icons";
import { firstLook, propertiesOf, useAnimated, useKeyframes, type KeyframeRun, type Transitions } from "./motion";

/** What event handlers receive, shaped like the DOM's: e.target.value, e.target.checked, e.offsetX. */
export interface HulaEvent {
	target: { value: string; checked: boolean; open: boolean; clientWidth: number; clientHeight: number };
	/** Pointer events: position inside the element. */
	offsetX: number;
	offsetY: number;
}

export function makeEvent(value = "", checked = false, open = false): HulaEvent {
	return { target: { value, checked, open, clientWidth: 0, clientHeight: 0 }, offsetX: 0, offsetY: 0 };
}

/** The layer modal dialogs and <select> popups render into, above the page. */
export const OverlayContext = createContext<Frame | undefined>(undefined);

/** <details> hands its toggle to its <summary>. */
export const DetailsContext = createContext<(() => void) | undefined>(undefined);

// ---------------------------------------------------------------- text

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const ROMAN: Array<[number, string]> = [
	[1000, "m"],
	[900, "cm"],
	[500, "d"],
	[400, "cd"],
	[100, "c"],
	[90, "xc"],
	[50, "l"],
	[40, "xl"],
	[10, "x"],
	[9, "ix"],
	[5, "v"],
	[4, "iv"],
	[1, "i"],
];

function roman(n: number): string {
	let out = "";
	for (const [value, digits] of ROMAN) {
		while (n >= value) {
			out += digits;
			n -= value;
		}
	}
	return out;
}

/** The marker in front of a list item, or undefined for list-style-type: none. */
export function markerText(listStyle: string | undefined, index: number): string | undefined {
	switch (listStyle) {
		case "disc":
			return "•";
		case "circle":
			return "◦";
		case "square":
			return "▪";
		case "decimal":
			return `${index}.`;
		case "lower-alpha":
			return `${LETTERS.sub(((index - 1) % 26) + 1, ((index - 1) % 26) + 1)}.`;
		case "upper-alpha":
			return `${LETTERS.sub(((index - 1) % 26) + 1, ((index - 1) % 26) + 1).upper()}.`;
		case "lower-roman":
			return `${roman(index)}.`;
		case "upper-roman":
			return `${roman(index).upper()}.`;
		case "disclosure-closed":
			return "▸";
		case "disclosure-open":
			return "▼";
	}
	return undefined;
}

function escapeRichText(text: string): string {
	return text.gsub("&", "&amp;")[0].gsub("<", "&lt;")[0].gsub(">", "&gt;")[0];
}

/** Applies text-decoration-line through Roblox rich text. Returns [text, richText]. */
export function decorateText(text: string, decoration: string | undefined): LuaTuple<[string, boolean]> {
	if (decoration === "underline") return $tuple(`<u>${escapeRichText(text)}</u>`, true);
	if (decoration === "line-through") return $tuple(`<s>${escapeRichText(text)}</s>`, true);
	return $tuple(text, false);
}

// ---------------------------------------------------------------- range

export interface RangeSpec {
	min: number;
	max: number;
	step: number;
}

export function readRange(minText?: string | number, maxText?: string | number, stepText?: string | number): RangeSpec {
	const min = tonumber(minText) ?? 0;
	const max = math.max(tonumber(maxText) ?? 100, min);
	const step = tonumber(stepText) ?? 1;
	return { min, max, step: step > 0 ? step : 1 };
}

export function snap(value: number, spec: RangeSpec): number {
	const snapped = spec.min + math.round((value - spec.min) / spec.step) * spec.step;
	return math.clamp(snapped, spec.min, spec.max);
}

/** Track, fill and thumb of <input type="range">, with mouse/touch dragging. */
/** How a styled range input looks (appearance: none with ::-webkit-slider-thumb rules): the element paints the track. */
export interface RangeLook {
	thumbSize: Vector2;
	thumbColor: Color3;
	thumbBorder?: [Color3, number];
	thumbRadius: UDim;
}

const SLIDER_DETENTS = [0, 0.25, 0.5, 0.75, 1];

export function RangeParts(props: {
	host: GuiObject | undefined;
	value: number;
	spec: RangeSpec;
	accent: Color3;
	disabled: boolean;
	onValue: (value: number) => void;
	look?: RangeLook;
	unit?: string;
	/** opacity: 0. The slider still takes input. */
	hidden?: boolean;
}) {
	const [dragging, setDragging] = useState(false);
	const [hovered, setHovered] = useState(false);
	const { spec, host } = props;
	const fraction = spec.max > spec.min ? math.clamp((props.value - spec.min) / (spec.max - spec.min), 0, 1) : 0;

	const thumbRef = useRef<Frame>();
	const haloRef = useRef<Frame>();
	const pillRef = useRef<Frame>();
	const pillTextRef = useRef<TextLabel>();
	const pillArrowRef = useRef<Frame>();
	const springRef = useRef({ scale: 1, vel: 0, pillAlpha: 0 });

	const latest = useRef(props);
	latest.current = props;
	const valueAt = (x: number) => {
		const cur = latest.current;
		if (cur.host === undefined || cur.host.AbsoluteSize.X <= 0) return cur.value;
		const t = math.clamp((x - cur.host.AbsolutePosition.X) / cur.host.AbsoluteSize.X, 0, 1);
		return snap(cur.spec.min + t * (cur.spec.max - cur.spec.min), cur.spec);
	};

	// Hover + drag start on slider host (stable subscription: never reconnects during drag).
	useEffect(() => {
		if (host === undefined || props.disabled) {
			setHovered(false);
			setDragging(false);
			return;
		}
		const enterConn = host.MouseEnter.Connect(() => setHovered(true));
		const leaveConn = host.MouseLeave.Connect(() => setHovered(false));
		let release: (() => void) | undefined;
		const beganConn = host.InputBegan.Connect((input) => {
			const t = input.UserInputType;
			if (t !== Enum.UserInputType.MouseButton1 && t !== Enum.UserInputType.Touch) return;
			if (release !== undefined) return;
			// Subscribe before React renders the drag state so a fast release cannot get lost.
			const touch = t === Enum.UserInputType.Touch;
			const moved = onInputChanged((event) => {
				if (touch ? event === input : event.UserInputType === Enum.UserInputType.MouseMovement) {
					latest.current.onValue(valueAt(event.Position.X));
				}
			});
			const ended = onInputEnded((event) => {
				if (touch ? event !== input : event.UserInputType !== t) return;
				release?.();
				setDragging(false);
			});
			release = () => {
				moved.Disconnect();
				ended.Disconnect();
				release = undefined;
			};
			setDragging(true);
			latest.current.onValue(valueAt(input.Position.X));
		});
		return () => {
			enterConn.Disconnect();
			leaveConn.Disconnect();
			beganConn.Disconnect();
			release?.();
		};
	}, [host, props.disabled]);

	// Damped spring animation for thumb scale (stiffness 380, damping 24), halo, and live drag pill (120 ms fade).
	// Disconnects automatically once settled so idle sliders consume zero frame time.
	const baseW = props.look?.thumbSize.X ?? 14;
	const baseH = props.look?.thumbSize.Y ?? 14;
	useEffect(() => {
		const targetScale = props.disabled ? 1 : dragging ? 1.28 : hovered ? 1.14 : 1;
		const targetPill = !props.disabled && dragging ? 1 : 0;
		const st = springRef.current;

		const applyVisuals = () => {
			const thumb = thumbRef.current;
			if (thumb !== undefined) {
				thumb.Size = UDim2.fromOffset(math.round(baseW * st.scale), math.round(baseH * st.scale));
			}
			const halo = haloRef.current;
			if (halo !== undefined) {
				const haloStrength = math.clamp((st.scale - 1) / 0.28, 0, 1);
				halo.Visible = haloStrength > 0.02;
				const haloD = math.round(math.max(baseW, baseH) * (1.55 + haloStrength * 0.72));
				halo.Size = UDim2.fromOffset(haloD, haloD);
				halo.BackgroundTransparency = 1 - (0.1 + haloStrength * 0.1);
			}
			const pill = pillRef.current;
			if (pill !== undefined) {
				pill.Visible = st.pillAlpha > 0.02;
				pill.BackgroundTransparency = 1 - st.pillAlpha;
				const lift = math.round(-26 - st.pillAlpha * 6);
				pill.Position = new UDim2(0.5, 0, 0.5, lift);
			}
			const pillTxt = pillTextRef.current;
			if (pillTxt !== undefined) {
				pillTxt.TextTransparency = 1 - st.pillAlpha;
			}
			const pillArr = pillArrowRef.current;
			if (pillArr !== undefined) {
				pillArr.BackgroundTransparency = 1 - st.pillAlpha;
			}
		};

		applyVisuals();
		if (math.abs(targetScale - st.scale) < 0.002 && math.abs(st.vel) < 0.002 && math.abs(targetPill - st.pillAlpha) < 0.005) {
			return;
		}

		let conn: RBXScriptConnection | undefined;
		conn = RunService.RenderStepped.Connect((dt) => {
			const cdt = math.min(dt, 0.04);
			// Spring: F = k*(target - x) - c*v  (k=380, c=24 -> tactile bounce back on release)
			const accel = 380 * (targetScale - st.scale) - 24 * st.vel;
			st.vel += accel * cdt;
			st.scale = math.clamp(st.scale + st.vel * cdt, 0.85, 1.5);

			const pillStep = cdt / 0.12;
			if (st.pillAlpha < targetPill) st.pillAlpha = math.min(targetPill, st.pillAlpha + pillStep * 1.4);
			else if (st.pillAlpha > targetPill) st.pillAlpha = math.max(targetPill, st.pillAlpha - pillStep);

			applyVisuals();

			if (
				math.abs(targetScale - st.scale) < 0.002 &&
				math.abs(st.vel) < 0.005 &&
				math.abs(targetPill - st.pillAlpha) < 0.005
			) {
				st.scale = targetScale;
				st.vel = 0;
				st.pillAlpha = targetPill;
				applyVisuals();
				conn?.Disconnect();
				conn = undefined;
			}
		});
		return () => {
			conn?.Disconnect();
		};
	}, [dragging, hovered, props.disabled, baseW, baseH]);

	const look = props.look;
	const thumbColor = look?.thumbColor ?? props.accent;
	const valueLabel = props.unit !== undefined && props.unit !== "" ? `${props.value}${props.unit}` : tostring(props.value);
	const pillW = math.max(40, valueLabel.size() * 7 + 16);
	if (props.hidden) return <></>;
	const pillTextColor = isLightColor(thumbColor) ? Color3.fromRGB(10, 10, 9) : Color3.fromRGB(244, 242, 239);

	return (
		<>
			<frame
				key="track"
				AnchorPoint={new Vector2(0, 0.5)}
				Position={new UDim2(0, 0, 0.5, 0)}
				Size={look !== undefined ? new UDim2(1, 0, 0, dragging ? 6 : 5) : new UDim2(1, 0, 0, dragging ? 5 : 4)}
				BackgroundColor3={Color3.fromRGB(39, 37, 35)}
				BackgroundTransparency={look !== undefined ? 0 : 0}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0.5, 0)} />
				<frame Size={new UDim2(fraction, 0, 1, 0)} BackgroundColor3={props.accent} BorderSizePixel={0}>
					<uicorner CornerRadius={new UDim(0.5, 0)} />
				</frame>
			</frame>
			{dragging && !props.disabled ? (
				<frame
					key="detents"
					Position={new UDim2(0, 0, 0.5, 9)}
					Size={new UDim2(1, 0, 0, 5)}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					ZIndex={1}
				>
					{SLIDER_DETENTS.map((d, idx) => (
						<frame
							key={`d-${idx}`}
							AnchorPoint={new Vector2(0.5, 0)}
							Position={new UDim2(d, 0, 0, 0)}
							Size={UDim2.fromOffset(2, 4)}
							BackgroundColor3={math.abs(fraction - d) < 0.04 ? thumbColor : Color3.fromRGB(74, 71, 67)}
							BorderSizePixel={0}
						>
							<uicorner CornerRadius={new UDim(0.5, 0)} />
						</frame>
					))}
				</frame>
			) : undefined}
			<frame
				key="thumb-anchor"
				AnchorPoint={new Vector2(0.5, 0.5)}
				Position={new UDim2(fraction, 0, 0.5, 0)}
				Size={UDim2.fromOffset(0, 0)}
				BackgroundTransparency={1}
				BorderSizePixel={0}
				ZIndex={3}
			>
				<frame
					key="halo"
					ref={haloRef}
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={UDim2.fromScale(0.5, 0.5)}
					Size={UDim2.fromOffset(24, 24)}
					BackgroundColor3={thumbColor}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Visible={false}
					ZIndex={1}
				>
					<uicorner CornerRadius={new UDim(0.5, 0)} />
				</frame>
				<frame
					key="thumb"
					ref={thumbRef}
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={UDim2.fromScale(0.5, 0.5)}
					Size={UDim2.fromOffset(baseW, baseH)}
					BackgroundColor3={thumbColor}
					BorderSizePixel={0}
					ZIndex={2}
				>
					<uicorner CornerRadius={look?.thumbRadius ?? new UDim(0.5, 0)} />
					{look?.thumbBorder !== undefined ? (
						<uistroke Color={look.thumbBorder[0]} Thickness={look.thumbBorder[1]} ApplyStrokeMode={Enum.ApplyStrokeMode.Border} />
					) : undefined}
				</frame>
				<frame
					key="live-pill"
					ref={pillRef}
					AnchorPoint={new Vector2(0.5, 0.5)}
					Position={new UDim2(0.5, 0, 0.5, -26)}
					Size={UDim2.fromOffset(pillW, 22)}
					BackgroundColor3={thumbColor}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Visible={false}
					ZIndex={5}
				>
					<uicorner CornerRadius={new UDim(0.5, 0)} />
					<frame
						key="caret"
						ref={pillArrowRef}
						AnchorPoint={new Vector2(0.5, 0.5)}
						Position={new UDim2(0.5, 0, 1, 0)}
						Size={UDim2.fromOffset(6, 6)}
						Rotation={45}
						BackgroundColor3={thumbColor}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						ZIndex={4}
					/>
					<textlabel
						key="value"
						ref={pillTextRef}
						Size={UDim2.fromScale(1, 1)}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						Text={valueLabel}
						Font={Enum.Font.RobotoMono}
						TextSize={11}
						TextColor3={pillTextColor}
						TextTransparency={1}
						TextXAlignment={Enum.TextXAlignment.Center}
						TextYAlignment={Enum.TextYAlignment.Center}
						ZIndex={6}
					/>
				</frame>
			</frame>
		</>
	);
}

/** The filled part of <progress> and <meter>. */
export function Fill({ fraction, color, radius }: { fraction: number; color: Color3; radius?: UDim }) {
	return (
		<frame key="fill" Size={new UDim2(math.clamp(fraction, 0, 1), 0, 1, 0)} BackgroundColor3={color} BorderSizePixel={0}>
			{radius !== undefined ? <uicorner CornerRadius={radius} /> : undefined}
		</frame>
	);
}

// ---------------------------------------------------------------- select

export interface OptionData {
	value: string;
	label: string;
	disabled: boolean;
}

export interface PopupStyle {
	text: SelectTextProps;
	background: Color3;
	border: Color3;
	accent: Color3;
	radius?: number;
	checkIcon?: ResolvedIcon;
}

function isLightColor(c: Color3): boolean {
	return c.R * 0.299 + c.G * 0.587 + c.B * 0.114 > 0.6;
}

function OptionRow({ option, selected, style, order, onPick }: {
	option: OptionData;
	selected: boolean;
	style: PopupStyle;
	order: number;
	onPick: () => void;
}) {
	const [hover, setHover] = useState(false);
	const lit = (hover || selected) && !option.disabled;
	const darkBg = !isLightColor(style.background);
	const rowBg = selected
		? darkBg
			? Color3.fromRGB(38, 37, 35)
			: Color3.fromRGB(236, 236, 240)
		: hover
			? darkBg
				? Color3.fromRGB(30, 29, 27)
				: Color3.fromRGB(244, 244, 246)
			: style.background;
	const checkIcon = style.checkIcon;
	const transparency = option.disabled ? 0.5 : 0;
	return (
		<textbutton
			LayoutOrder={order}
			Size={new UDim2(1, 0, 0, 0)}
			AutomaticSize={Enum.AutomaticSize.Y}
			Text=""
			BackgroundColor3={rowBg}
			BackgroundTransparency={lit ? 0 : 1}
			BorderSizePixel={0}
			AutoButtonColor={false}
			Event={{
				MouseEnter: () => setHover(true),
				MouseLeave: () => setHover(false),
				Activated: () => {
					if (!option.disabled) onPick();
				},
			}}
		>
			<uicorner CornerRadius={new UDim(0, 5)} />
			<uipadding PaddingTop={new UDim(0, 5)} PaddingBottom={new UDim(0, 5)} PaddingLeft={new UDim(0, 8)} PaddingRight={new UDim(0, 8)} />
			<uilistlayout
				FillDirection={Enum.FillDirection.Horizontal}
				VerticalAlignment={Enum.VerticalAlignment.Center}
				HorizontalFlex={Enum.UIFlexAlignment.SpaceBetween}
				Padding={new UDim(0, 8)}
				SortOrder={Enum.SortOrder.LayoutOrder}
			/>
			<textlabel
				key="label"
				LayoutOrder={1}
				Size={new UDim2(1, -22, 0, 0)}
				AutomaticSize={Enum.AutomaticSize.Y}
				BackgroundTransparency={1}
				BorderSizePixel={0}
				Text={option.label}
				{...style.text}
				TextTransparency={transparency}
			/>
			{selected ? (
				checkIcon?.kind === "image" ? (
					<imagelabel
						key="check"
						LayoutOrder={2}
						Size={UDim2.fromOffset(14, 14)}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						{...iconImageProps(checkIcon)}
						ImageColor3={style.text.TextColor3}
						ImageTransparency={transparency}
						ScaleType={Enum.ScaleType.Fit}
					/>
				) : (
					<textlabel
						key="check"
						LayoutOrder={2}
						Size={UDim2.fromOffset(14, 14)}
						BackgroundTransparency={1}
						BorderSizePixel={0}
						Text={checkIcon?.value ?? "√"}
						{...selectGlyphProps(style.text, 1, transparency)}
					/>
				)
			) : undefined}
		</textbutton>
	);
}

/** The open list of a <select>, drawn in the overlay under its box. Clicking outside closes it. */
export function SelectPopup(props: {
	overlay: Frame;
	anchor: GuiObject;
	scale?: number;
	options: OptionData[];
	value: string;
	style: PopupStyle;
	onPick: (value: string) => void;
	onClose: () => void;
}) {
	const { overlay, anchor, style } = props;
	const scale = props.scale ?? 1;
	const [, setTick] = useState(0);
	useEffect(() => {
		const bump = () => setTick((n) => n + 1);
		const c1 = anchor.GetPropertyChangedSignal("AbsolutePosition").Connect(bump);
		const c2 = anchor.GetPropertyChangedSignal("AbsoluteSize").Connect(bump);
		return () => {
			c1.Disconnect();
			c2.Disconnect();
		};
	}, [anchor]);
	const position = anchor.AbsolutePosition.sub(overlay.AbsolutePosition).div(scale).add(new Vector2(0, anchor.AbsoluteSize.Y / scale + 2));
	return createPortal(
		<frame key="select-popup" Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1} ZIndex={20}>
			<textbutton
				key="dismiss"
				Size={UDim2.fromScale(1, 1)}
				BackgroundTransparency={1}
				Text=""
				AutoButtonColor={false}
				Event={{ Activated: () => props.onClose() }}
			/>
			<frame
				key="list"
				Position={UDim2.fromOffset(position.X, position.Y)}
				Size={UDim2.fromOffset(anchor.AbsoluteSize.X / scale, 0)}
				AutomaticSize={Enum.AutomaticSize.Y}
				BackgroundColor3={style.background}
				BorderSizePixel={0}
				ZIndex={2}
			>
				<uicorner CornerRadius={new UDim(0, style.radius ?? 8)} />
				<uistroke ApplyStrokeMode={Enum.ApplyStrokeMode.Border} Color={style.border} Thickness={1} />
				<uipadding PaddingTop={new UDim(0, 4)} PaddingBottom={new UDim(0, 4)} PaddingLeft={new UDim(0, 4)} PaddingRight={new UDim(0, 4)} />
				<uilistlayout SortOrder={Enum.SortOrder.LayoutOrder} Padding={new UDim(0, 2)} />
				{props.options.map((option, i) => (
					<OptionRow
						key={`option-${i}`}
						option={option}
						selected={option.value === props.value}
						style={style}
						order={i}
						onPick={() => props.onPick(option.value)}
					/>
				))}
			</frame>
		</frame>,
		overlay,
	);
}

/** A child instance (UIStroke, UIScale) whose properties transition like the element's own. */
export function AnimatedPart({
	className,
	values,
	transitions,
	initial,
	run,
	children,
}: {
	className: string;
	values: Record<string, unknown>;
	transitions?: Transitions;
	/** Values from @starting-style, shown first. */
	initial?: Record<string, unknown>;
	run?: KeyframeRun;
	children?: React.ReactNode;
}) {
	const [host, setHost] = useState<Instance>();
	const own: Record<string, unknown> = { ...values };
	const owned = useMemo(() => (run !== undefined ? propertiesOf(run) : undefined), [run?.signature]);
	const released = useKeyframes(host, run);
	useAnimated(host, own, transitions, className, firstLook(run, initial), released ? undefined : owned);
	own.ref = setHost; // a stable ref: a new callback each render would detach and reattach every time
	return (React.createElement as unknown as (...args: unknown[]) => React.Element)(className, own, children);
}

/** A modal <dialog>: its ::backdrop over the page, with the dialog on top. A click on the backdrop calls onBackdrop. */
export function ModalLayer({
	overlay,
	shade,
	transparency,
	from,
	transitions,
	exiting,
	onBackdrop,
	children,
}: {
	overlay: Frame;
	shade: Color3;
	transparency: number;
	/** The backdrop's transparency before it fades in. */
	from?: number;
	transitions?: Transitions;
	exiting: boolean;
	onBackdrop?: () => void;
	children: React.ReactNode;
}) {
	return createPortal(
		<frame key="modal" Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1} ZIndex={10}>
			<AnimatedPart
				key="backdrop"
				className="TextButton"
				transitions={transitions}
				initial={from !== undefined ? { BackgroundTransparency: from } : undefined}
				values={{
					Name: "backdrop",
					Size: UDim2.fromScale(1, 1),
					BackgroundColor3: shade,
					BackgroundTransparency: transparency,
					BorderSizePixel: 0,
					AutoButtonColor: false,
					// A closing dialog gives the pointer back at once.
					Modal: !exiting,
					Active: !exiting,
					Text: "",
					ZIndex: 0,
					Event: { Activated: () => onBackdrop?.() },
				}}
			/>
			{children}
		</frame>,
		overlay,
	);
}
