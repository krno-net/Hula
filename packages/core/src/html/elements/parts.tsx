// Cohesive JSX builders for element decorations, native controls (TextBox, Range, Progress, Select), and wrappers.
import React, { useEffect, useState } from "@rbxts/react";
import { createPortal } from "@rbxts/react-roblox";
import type { Computed } from "../../css/cascade";
import type { El } from "../../css/selector";
import { parseNumber, type LenContext, type Rgba } from "../../css/values";
import type { CornerRadii } from "../../layout/corners";
import {
	alignment,
	automatic,
	colorOf,
	length,
	LINE_ALIGN,
	prop,
	px,
	selectGlyphProps,
	selectTextProps,
	textAlignment,
	isHidden,
	opacityOf,
	textPaint,
	textProps,
	type ParentInfo,
} from "../../layout/layout";
import {
	AnimatedPart,
	makeEvent,
	ModalLayer,
	RangeParts,
	readRange,
	SelectPopup,
	snap,
	type HulaEvent,
	type OptionData,
	type RangeLook,
} from "../controls";
import type { Transform } from "../../layout/transform";
import type { DocumentRegistry } from "../document";
import { iconImageProps } from "../icons";
import { readTransitions, transitionsStroke, type Transitions } from "../motion";
import { BgGradientLayer, type GradientSpec, type OutlineSpec } from "../visuals";

/** `around` is the margin of a wrapper that takes the same limits: [width, height]. */
export function sizeConstraint(c: Computed, ctx: LenContext, extraMinW = 0, around = [0, 0]) {
	const least = (limit: number, margin: number) => (limit > 0 ? limit + margin : 0);
	const min = new Vector2(least(math.max(px(c, "min-width", ctx), extraMinW), around[0]), least(px(c, "min-height", ctx), around[1]));
	const maxW = length(c, "max-width", ctx);
	const maxH = length(c, "max-height", ctx);
	if (min.X === 0 && min.Y === 0 && maxW === undefined && maxH === undefined) return undefined;
	// shortcut: only pixel limits; percentage max sizes are ignored.
	const max = new Vector2(
		maxW !== undefined && maxW.pct === 0 ? maxW.px + around[0] : math.huge,
		maxH !== undefined && maxH.pct === 0 ? maxH.px + around[1] : math.huge,
	);
	return <uisizeconstraint key="limits" MinSize={min} MaxSize={max} />;
}

/** `shrinks` lets a text give way to the others in its row. */
export function flexItem(c: Computed, parent: ParentInfo, slotIndex: number, shrinks = false) {
	// CSS `margin: 0 auto` / `margin-inline: auto` centers a block or column item horizontally via UIFlexItem.ItemLineAlignment.Center.
	const autoCenterX =
		(parent.layout === "block" || parent.layout === "column") &&
		prop(c, "margin-left") === "auto" &&
		prop(c, "margin-right") === "auto";
	if (parent.layout !== "row" && parent.layout !== "column") {
		if (!autoCenterX) return undefined;
		return <uiflexitem key="flex" FlexMode={Enum.UIFlexMode.None} ItemLineAlignment={Enum.ItemLineAlignment.Center} />;
	}
	const gridFr = parent.grid !== undefined && !parent.grid.uniform ? (parent.grid.fr[slotIndex - 1] ?? 0) : 0;
	const autoMarginPush = parent.layout === "row" && prop(c, "margin-left") === "auto" ? 1 : 0;
	const grow = math.max(parseNumber(prop(c, "flex-grow") ?? "0") ?? 0, gridFr, autoMarginPush);
	const stretchSelf = prop(c, "align-self") === "stretch";
	// Stretching a line ignores the height a child asks for.
	const height = length(c, "height");
	const keepsHeight = parent.layout === "row" && parent.stretch && !stretchSelf && height !== undefined && (height.pct === 0 || !parent.autoHeight);
	const ownAlign = alignment(prop(c, "align-self")) ?? (autoCenterX ? "center" : keepsHeight ? "start" : undefined);
	if (grow <= 0 && ownAlign === undefined && !stretchSelf && !shrinks) return undefined;
	return (
		<uiflexitem
			key="flex"
			FlexMode={grow > 0 || shrinks ? Enum.UIFlexMode.Custom : Enum.UIFlexMode.None}
			GrowRatio={grow}
			ShrinkRatio={parseNumber(prop(c, "flex-shrink") ?? "1") ?? 1}
			ItemLineAlignment={stretchSelf ? Enum.ItemLineAlignment.Stretch : ownAlign !== undefined ? LINE_ALIGN[ownAlign] : Enum.ItemLineAlignment.Automatic}
		/>
	);
}

export function padding(top: number, right: number | UDim, bottom: number, left: number) {
	if (right === 0 && top + bottom + left === 0) return undefined;
	return (
		<uipadding
			key="padding"
			PaddingTop={new UDim(0, top)}
			PaddingRight={typeIs(right, "number") ? new UDim(0, right) : right}
			PaddingBottom={new UDim(0, bottom)}
			PaddingLeft={new UDim(0, left)}
		/>
	);
}

/** The translate of an element in a row or column. Opposite sides change by the same amount, so the space it takes stays the same. */
export function shiftPadding(
	{ x, y }: Transform,
	host: GuiObject | undefined,
	docScale: number,
	autoX: boolean,
	autoY: boolean,
): Record<string, UDim> {
	// A share of the element's own size. An automatic size is only known once it has been measured.
	const dx = new UDim(autoX ? 0 : x.pct, x.px + (autoX && host !== undefined ? (host.AbsoluteSize.X / docScale) * x.pct : 0));
	const dy = new UDim(autoY ? 0 : y.pct, y.px + (autoY && host !== undefined ? (host.AbsoluteSize.Y / docScale) * y.pct : 0));
	return {
		PaddingTop: dy,
		PaddingRight: new UDim(-dx.Scale, -dx.Offset),
		PaddingBottom: new UDim(-dy.Scale, -dy.Offset),
		PaddingLeft: dx,
	};
}

/** The padding that moves an element inside a row or column. A share of an automatic size follows that size. */
export function ShiftPart({ host, measured, motion }: { host: GuiObject | undefined; measured: boolean; motion: () => Omit<Parameters<typeof AnimatedPart>[0], "className"> }) {
	const [, remeasure] = useState(0);
	useEffect(() => {
		if (!measured || host === undefined) return;
		const connection = host.GetPropertyChangedSignal("AbsoluteSize").Connect(() => remeasure((n) => n + 1));
		remeasure((n) => n + 1);
		return () => connection.Disconnect();
	}, [host, measured]);
	return <AnimatedPart className="UIPadding" {...motion()} />;
}

/** The border and the outline, each its own UIStroke (animated when transitions target border/opacity). */
export function buildStrokes(input: {
	focusRing: OutlineSpec | undefined;
	stroke: number;
	strokeColor: Rgba | undefined;
	transitions: Transitions | undefined;
	opacity: number;
	isGroup: boolean;
}): React.Element[] {
	const { focusRing, stroke, strokeColor, transitions, opacity, isGroup } = input;
	const hasBorderStroke = stroke > 0 && strokeColor !== undefined && strokeColor[1] > 0;
	const animateStroke = transitionsStroke(transitions);
	const effectiveOpacity = isGroup ? 1 : opacity;
	const out: React.Element[] = [];
	const add = (key: string, values: Record<string, unknown>) =>
		out.push(animateStroke ? <AnimatedPart key={key} className="UIStroke" transitions={transitions} values={values} /> : <uistroke key={key} {...values} />);
	if (focusRing !== undefined) {
		const values = {
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			BorderStrokePosition: Enum.BorderStrokePosition.Outer,
			BorderOffset: new UDim(0, focusRing.offset),
			ZIndex: 2,
			Thickness: focusRing.width,
			Color: focusRing.color[0],
			Transparency: math.clamp(1 - focusRing.color[1] * effectiveOpacity, 0, 1),
		};
		add("outline", values);
	}
	if (hasBorderStroke) {
		const values = {
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			BorderStrokePosition: Enum.BorderStrokePosition.Inner,
			Thickness: stroke,
			Color: strokeColor![0],
			Transparency: 1 - strokeColor![1] * effectiveOpacity,
		};
		add("border", values);
	}
	return out;
}

/** Inner TextBox inside the padded Frame shell (eliminates TextBox+UIPadding caret offset bug). */
export function buildTextBoxInner(input: {
	c: Computed;
	el: El;
	doc: DocumentRegistry;
	tag: string;
	display: string;
	inputType: string;
	autoX: boolean;
	autoY: boolean;
	opacity: number;
	background: Rgba | undefined;
	value: string | undefined;
	placeholder: string | undefined;
	disabled: boolean;
	readonly: boolean;
	min: string | number | undefined;
	max: string | number | undefined;
	step: string | number | undefined;
	isControlled: boolean;
	tracksFocus: boolean;
	uiFocus: boolean;
	textBoxRef: React.MutableRefObject<TextBox | undefined>;
	lastValidNumber: React.MutableRefObject<string>;
	setFocus: (focus: boolean) => void;
	setOwnValue: (val: string) => void;
	onFocus?: (e: HulaEvent) => void;
	onBlur?: (e: HulaEvent) => void;
	onChange?: (e: HulaEvent) => void;
}): React.Element {
	const {
		c,
		el,
		doc,
		tag,
		display,
		inputType,
		autoX,
		autoY,
		opacity,
		background,
		value,
		placeholder,
		disabled,
		readonly,
		min,
		max,
		step,
		isControlled,
		tracksFocus,
		uiFocus,
		textBoxRef,
		lastValidNumber,
		setFocus,
		setOwnValue,
		onFocus,
		onBlur,
		onChange,
	} = input;
	const paint = textPaint(c, opacity);
	const phColor = doc.engine.mayHavePlaceholder(el)
		? colorOf(doc.engine.compute({ ...el, pseudo: "placeholder" }, c), "color")?.[0]
		: undefined;
	const numeric = inputType === "number";
	return (
		<textbox
			key="textbox"
			ref={textBoxRef}
			Size={new UDim2(autoX ? 0 : 1, 0, autoY ? 0 : 1, 0)}
			AutomaticSize={automatic(autoX, autoY)}
			BackgroundTransparency={1}
			BorderSizePixel={0}
			ClipsDescendants={true}
			Text={value ?? ""}
			PlaceholderText={placeholder ?? ""}
			PlaceholderColor3={phColor ?? paint.TextColor3.Lerp(background?.[0] ?? new Color3(1, 1, 1), 0.45)}
			{...textProps(c, doc)}
			{...paint}
			TextXAlignment={textAlignment(c, display)}
			TextYAlignment={tag === "textarea" ? Enum.TextYAlignment.Top : Enum.TextYAlignment.Center}
			TextWrapped={tag === "textarea"}
			MultiLine={tag === "textarea"}
			ClearTextOnFocus={false}
			TextEditable={!disabled && !readonly}
			Event={{
				Focused: () => {
					if (tracksFocus) setFocus(true);
					onFocus?.(makeEvent(value ?? ""));
				},
				FocusLost: (rbx: TextBox) => {
					if (tracksFocus || uiFocus) setFocus(false);
					if (numeric && rbx.Text !== "") {
						const spec = readRange(min ?? -math.huge, max ?? math.huge, step);
						const n = tonumber(rbx.Text);
						if (n !== undefined) rbx.Text = tostring(math.clamp(n, spec.min, spec.max));
					}
					onBlur?.(makeEvent(rbx.Text));
				},
			}}
			Change={{
				Text: (rbx: TextBox) => {
					if (numeric) {
						if (rbx.Text.match("^%-?%d*%.?%d*$")[0] === undefined) {
							rbx.Text = lastValidNumber.current;
							return;
						}
						lastValidNumber.current = rbx.Text;
					}
					if (!isControlled) setOwnValue(rbx.Text);
					onChange?.(makeEvent(rbx.Text));
				},
			}}
		/>
	);
}

/** Builds <input type="range"> inner slider parts. */
export function buildRangeDecoration(input: {
	c: Computed;
	el: El;
	doc: DocumentRegistry;
	host: GuiObject | undefined;
	appearanceNone: boolean;
	accent: Color3;
	disabled: boolean;
	min: string | number | undefined;
	max: string | number | undefined;
	step: string | number | undefined;
	value: string | undefined;
	unit: string | undefined;
	isControlled: boolean;
	setOwnValue: (val: string) => void;
	onChange?: (e: HulaEvent) => void;
}): React.Element {
	const { c, el, doc, host, appearanceNone, accent, disabled, min, max, step, value, unit, isControlled, setOwnValue, onChange } = input;
	const spec = readRange(min, max, step);
	const current = snap(tonumber(value) ?? (spec.min + spec.max) / 2, spec);
	let look: RangeLook | undefined;
	if (appearanceNone) {
		const thumb = doc.engine.compute({ ...el, pseudo: "-webkit-slider-thumb" }, c);
		const tw = length(thumb, "width");
		if (tw !== undefined) {
			const th = length(thumb, "height") ?? tw;
			const borderWidth = px(thumb, "border-top-width");
			const borderColor = colorOf(thumb, "border-top-color");
			look = {
				thumbSize: new Vector2(tw.px, th.px),
				thumbColor: colorOf(thumb, "background-color")?.[0] ?? accent,
				thumbBorder: borderWidth > 0 && borderColor !== undefined ? [borderColor[0], borderWidth] : undefined,
				thumbRadius: (() => {
					const r = length(thumb, "border-radius");
					return r !== undefined ? new UDim(math.min(r.pct, 0.5), r.px) : new UDim(0.5, 0);
				})(),
			};
		}
	}
	return (
		<RangeParts
			host={host}
			value={current}
			spec={spec}
			accent={accent}
			disabled={disabled}
			look={look}
			unit={unit}
			hidden={isHidden(c) || opacityOf(c) === 0}
			onValue={(upcoming) => {
				if (upcoming === current) return;
				if (!isControlled) setOwnValue(tostring(upcoming));
				onChange?.(makeEvent(tostring(upcoming)));
			}}
		/>
	);
}

/** Builds <progress> or <meter> inner fill bar. */
export function buildProgressDecoration(input: {
	c: Computed;
	el: El;
	doc: DocumentRegistry;
	tag: string;
	min: string | number | undefined;
	max: string | number | undefined;
	value: string | number | undefined;
	accent: Color3;
	cornerRadius: UDim | undefined;
}): React.Element {
	const { c, el, doc, tag, min, max, value, accent, cornerRadius } = input;
	const maxNum = tonumber(max) ?? 1;
	const minNum = tag === "meter" ? (tonumber(min) ?? 0) : 0;
	const v = tonumber(value);
	// shortcut: an indeterminate <progress> (no value) shows empty instead of animating.
	const fraction = v !== undefined && maxNum > minNum ? (v - minNum) / (maxNum - minNum) : 0;
	const bar = doc.engine.compute({ ...el, pseudo: "-webkit-progress-value" }, c);
	const barColor = colorOf(bar, "background-color");
	const barRadius = length(bar, "border-radius");
	return (
		<AnimatedPart
			key="fill"
			className="Frame"
			transitions={readTransitions(bar)}
			values={{
				Size: new UDim2(math.clamp(fraction, 0, 1), 0, 1, 0),
				BackgroundColor3: barColor?.[0] ?? accent,
				BackgroundTransparency: isHidden(c) ? 1 : barColor !== undefined ? 1 - barColor[1] : 0,
				BorderSizePixel: 0,
			}}
		>
			{barRadius !== undefined || cornerRadius !== undefined ? (
				<uicorner CornerRadius={barRadius !== undefined ? new UDim(math.min(barRadius.pct, 0.5), barRadius.px) : cornerRadius} />
			) : undefined}
		</AnimatedPart>
	);
}

/** Builds <select> button inner label + chevron row. */
export function buildSelectContent(input: {
	c: Computed;
	doc: DocumentRegistry;
	autoX: boolean;
	autoY: boolean;
	opacity: number;
	label: string;
}): React.Element {
	const { c, doc, autoX, autoY, opacity, label } = input;
	const text = selectTextProps(c, doc, opacity);
	const chevron = doc.icons.resolve("chevron-down");
	return (
		<frame
			key="select-content"
			Size={new UDim2(autoX ? 0 : 1, 0, autoY ? 0 : 1, 0)}
			AutomaticSize={automatic(autoX, autoY)}
			BackgroundTransparency={1}
			BorderSizePixel={0}
		>
			<uilistlayout
				key="select-layout"
				FillDirection={Enum.FillDirection.Horizontal}
				VerticalAlignment={Enum.VerticalAlignment.Center}
				HorizontalFlex={Enum.UIFlexAlignment.SpaceBetween}
				Padding={new UDim(0, 8)}
				SortOrder={Enum.SortOrder.LayoutOrder}
			/>
			<textlabel
				key="select-label"
				LayoutOrder={1}
				Size={new UDim2(autoX ? 0 : 1, autoX ? 0 : -22, autoY ? 0 : 1, 0)}
				AutomaticSize={automatic(autoX, autoY)}
				BackgroundTransparency={1}
				BorderSizePixel={0}
				Text={label}
				{...text}
			/>
			{chevron?.kind === "image" ? (
				<imagelabel
					key="select-icon"
					LayoutOrder={2}
					Size={UDim2.fromOffset(14, 14)}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					{...iconImageProps(chevron)}
					ImageColor3={text.TextColor3}
					ImageTransparency={text.TextTransparency}
					ScaleType={Enum.ScaleType.Fit}
				/>
			) : (
				<textlabel
					key="select-icon"
					LayoutOrder={2}
					Size={UDim2.fromOffset(14, 14)}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Text={chevron?.value ?? "▼"}
					{...selectGlyphProps(text, 2)}
				/>
			)}
		</frame>
	);
}

/** Builds <select> open dropdown popup portal. */
export function buildSelectPopup(input: {
	c: Computed;
	doc: DocumentRegistry;
	overlay: Frame;
	host: GuiObject;
	options: OptionData[];
	selectedValue: string;
	background: Rgba | undefined;
	strokeColor: Rgba | undefined;
	accent: Color3;
	cornerRadii: CornerRadii;
	isControlled: boolean;
	setPopupOpen: (open: boolean) => void;
	setOwnValue: (val: string) => void;
	onChange?: (e: HulaEvent) => void;
}): React.Element {
	const {
		c,
		doc,
		overlay,
		host,
		options,
		selectedValue,
		background,
		strokeColor,
		accent,
		cornerRadii,
		isControlled,
		setPopupOpen,
		setOwnValue,
		onChange,
	} = input;
	return (
		<SelectPopup
			overlay={overlay}
			anchor={host}
			scale={doc.scale}
			options={options}
			value={selectedValue}
			style={{
				text: selectTextProps(c, doc, 1),
				background: background !== undefined && background[1] > 0 ? background[0] : new Color3(1, 1, 1),
				border: strokeColor?.[0] ?? Color3.fromRGB(118, 118, 118),
				accent,
				radius: cornerRadii.maxPx > 0 ? cornerRadii.maxPx : 8,
				checkIcon: doc.icons.resolve("check"),
			}}
			onPick={(picked) => {
				setPopupOpen(false);
				if (!isControlled) setOwnValue(picked);
				onChange?.(makeEvent(picked));
			}}
			onClose={() => setPopupOpen(false)}
		/>
	);
}

/** Wraps the built Roblox element with modal backdrop, absolute portal, or margin/external-layer wrapper. */
export function wrapElementOutput(input: {
	element: React.Element;
	c: Computed;
	el: El;
	doc: DocumentRegistry;
	parent: ParentInfo;
	slotIndex: number;
	modal: boolean;
	absolute: boolean;
	overlay: Frame | undefined;
	target: Frame | undefined;
	closedby: string | undefined;
	onCloseModal: () => void;
	hasMargin: boolean;
	margins: number[];
	externalLayer: boolean;
	externalGrad: boolean;
	bgGradient: GradientSpec | undefined;
	exiting: boolean;
	/** True until the element has been on screen. */
	entering: boolean;
	host: GuiObject | undefined;
	autoX: boolean;
	autoY: boolean;
	width: UDim;
	height: UDim;
	effectiveOrder: number;
	effectiveCorner: UDim | undefined;
	cornerRadii: CornerRadii;
	layerNode: React.Element | undefined;
	/** The background and what sits between it and the content, when both are next to the element. */
	underNode: React.Element | undefined;
	/** Moves an element inside a row or column without moving its neighbours. */
	shift: React.Element | undefined;
	zIndex: number;
	/** The element's own size limits, with room for its margins. */
	limits: React.Element | undefined;
}): React.Element {
	const {
		element,
		c,
		el,
		doc,
		parent,
		slotIndex,
		modal,
		absolute,
		overlay,
		target,
		closedby,
		onCloseModal,
		hasMargin,
		margins,
		externalLayer,
		externalGrad,
		bgGradient,
		exiting,
		entering,
		host,
		autoX,
		autoY,
		width,
		height,
		effectiveOrder,
		effectiveCorner,
		cornerRadii,
		layerNode,
		underNode,
		shift,
		zIndex,
		limits,
	} = input;

	if (modal) {
		const backdrop = doc.engine.compute({ ...el, pseudo: "backdrop" }, c);
		const [shade, alpha] = colorOf(backdrop, "background-color") ?? [new Color3(), 0.1];
		const startAlpha = entering && doc.engine.hasStartingStyles
			? colorOf(doc.engine.compute({ ...el, pseudo: "backdrop" }, c, undefined, true), "background-color")?.[1]
			: undefined;
		// shadcn-html's dialog.js and sheet.js close on a backdrop click; natively, closedby="any" does.
		const alertDialog = el.classes.has("alert-dialog");
		const backdropCloses = closedby === "any" || (!alertDialog && (el.classes.has("dialog") || el.classes.has("sheet")));
		return (
			<ModalLayer overlay={overlay!} shade={shade} transparency={1 - alpha} from={startAlpha !== undefined ? 1 - startAlpha : undefined}
				transitions={readTransitions(backdrop)} exiting={exiting} onBackdrop={backdropCloses ? onCloseModal : undefined}>
				{element}
			</ModalLayer>
		);
	}
	if (absolute) return createPortal(element, target!);
	if (!hasMargin && !externalLayer && !externalGrad && shift === undefined) return element;

	// Wrapper for CSS margins, auto-sized AbsoluteLayer, and/or text-box BgGradientLayer (mounted as sibling so AutomaticSize never feeds back & UIGradient never tints TextColor3).
	// shortcut: vertical margins do not collapse as they do in browsers.
	const boxed = (
		<>
			{externalGrad && bgGradient !== undefined && !exiting ? (
				<BgGradientLayer
					host={host}
					autoAny={autoX || autoY}
					scale={doc.scale}
					gradient={bgGradient}
					cornerRadius={effectiveCorner}
					cornerRadii={cornerRadii}
				/>
			) : undefined}
			{underNode}
			{element}
			{externalLayer ? layerNode : undefined}
		</>
	);
	// A menu stretches its items through the list, which reaches the wrapper only. A list in there passes it on.
	const stretched = parent.layout === "block" || (parent.layout === "column" && parent.stretch && prop(c, "align-self") === undefined);
	const inMenu = parent.autoWidth && (parent.minInnerWidth ?? 0) > 0 && stretched;
	const fill =
		inMenu && autoX && !externalLayer && !externalGrad && underNode === undefined ? (
			<uilistlayout HorizontalFlex={Enum.UIFlexAlignment.Fill} />
		) : undefined;
	// Margins get a frame of their own. Rounding a margin and a moving shift together would change the size by a pixel.
	const inner =
		shift !== undefined && hasMargin ? (
			<frame BackgroundTransparency={1} Size={new UDim2(autoX ? 0 : 1, 0, autoY ? 0 : 1, 0)} AutomaticSize={automatic(autoX, autoY)}>
				{shift}
				{fill}
				{boxed}
			</frame>
		) : (
			boxed
		);
	const wrapW = autoX ? new UDim(0, 0) : width.Scale === 0 && width.Offset > 0 ? new UDim(0, width.Offset + margins[1] + margins[3]) : width;
	const wrapH = autoY ? new UDim(0, 0) : height.Scale === 0 && height.Offset > 0 ? new UDim(0, height.Offset + margins[0] + margins[2]) : height;
	return (
		<frame
			BackgroundTransparency={1}
			Size={new UDim2(wrapW, wrapH)}
			AutomaticSize={automatic(autoX, autoY)}
			LayoutOrder={effectiveOrder}
			ZIndex={zIndex}
		>
			{limits}
			{hasMargin ? padding(margins[0], margins[1], margins[2], margins[3]) : shift}
			{flexItem(c, parent, slotIndex)}
			{fill}
			{inner}
		</frame>
	);
}
