// Cohesive JSX builders for element decorations, native controls (TextBox, Range, Progress, Select), and wrappers.
import React, { useState } from "@rbxts/react";
import { createPortal } from "@rbxts/react-roblox";
import type { Computed } from "../../css/cascade";
import type { El } from "../../css/selector";
import { parseNumber, type LenContext, type Rgba } from "../../css/values";
import type { CornerRadii } from "../../layout/corners";
import {
	alignment,
	automatic,
	colorOf,
	fontOf,
	length,
	LINE_ALIGN,
	prop,
	px,
	textAlignment,
	textProps,
	type ParentInfo,
} from "../../layout/layout";
import {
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
import type { DocumentRegistry } from "../document";
import { readTransitions, transitionsStroke, useAnimated, type Transitions } from "../motion";
import { BgGradientLayer, type GradientSpec, type OutlineSpec } from "../visuals";

/** A child instance (UIStroke, UIScale) whose properties transition like the element's own. */
export function AnimatedPart({
	className,
	values,
	transitions,
	children,
}: {
	className: string;
	values: Record<string, unknown>;
	transitions?: Transitions;
	children?: React.ReactNode;
}) {
	const [host, setHost] = useState<Instance>();
	const own: Record<string, unknown> = { ...values };
	useAnimated(host, own, transitions, className);
	own.ref = setHost; // a stable ref: a new callback each render would detach and reattach every time
	return (React.createElement as unknown as (...args: unknown[]) => React.Element)(className, own, children);
}

export function sizeConstraint(c: Computed, ctx: LenContext, extraMinW = 0) {
	const min = new Vector2(math.max(px(c, "min-width", ctx), extraMinW), px(c, "min-height", ctx));
	const maxW = length(c, "max-width", ctx);
	const maxH = length(c, "max-height", ctx);
	if (min.X === 0 && min.Y === 0 && maxW === undefined && maxH === undefined) return undefined;
	// shortcut: only pixel limits; percentage max sizes are ignored.
	const max = new Vector2(maxW !== undefined && maxW.pct === 0 ? maxW.px : math.huge, maxH !== undefined && maxH.pct === 0 ? maxH.px : math.huge);
	return <uisizeconstraint MinSize={min} MaxSize={max} />;
}

export function flexItem(c: Computed, parent: ParentInfo, slotIndex: number) {
	// CSS `margin: 0 auto` / `margin-inline: auto` centers a block or column item horizontally via UIFlexItem.ItemLineAlignment.Center.
	const autoCenterX =
		(parent.layout === "block" || parent.layout === "column") &&
		prop(c, "margin-left") === "auto" &&
		prop(c, "margin-right") === "auto";
	if (parent.layout !== "row" && parent.layout !== "column") {
		if (!autoCenterX) return undefined;
		return <uiflexitem FlexMode={Enum.UIFlexMode.None} ItemLineAlignment={Enum.ItemLineAlignment.Center} />;
	}
	const gridFr = parent.grid !== undefined && !parent.grid.uniform ? (parent.grid.fr[slotIndex - 1] ?? 0) : 0;
	const autoMarginPush = parent.layout === "row" && prop(c, "margin-left") === "auto" ? 1 : 0;
	const grow = math.max(parseNumber(prop(c, "flex-grow") ?? "0") ?? 0, gridFr, autoMarginPush);
	const ownAlign = alignment(prop(c, "align-self")) ?? (autoCenterX ? "center" : undefined);
	const stretchSelf = prop(c, "align-self") === "stretch";
	if (grow <= 0 && ownAlign === undefined && !stretchSelf) return undefined;
	return (
		<uiflexitem
			FlexMode={grow > 0 ? Enum.UIFlexMode.Custom : Enum.UIFlexMode.None}
			GrowRatio={grow}
			ShrinkRatio={parseNumber(prop(c, "flex-shrink") ?? "1") ?? 1}
			ItemLineAlignment={stretchSelf ? Enum.ItemLineAlignment.Stretch : ownAlign !== undefined ? LINE_ALIGN[ownAlign] : Enum.ItemLineAlignment.Automatic}
		/>
	);
}

export function padding(top: number, right: number, bottom: number, left: number) {
	if (top + right + bottom + left === 0) return undefined;
	return (
		<uipadding
			PaddingTop={new UDim(0, top)}
			PaddingRight={new UDim(0, right)}
			PaddingBottom={new UDim(0, bottom)}
			PaddingLeft={new UDim(0, left)}
		/>
	);
}

/** Builds border or focus-ring UIStroke (animated when transitions target border/opacity). */
export function buildStrokeDecoration(input: {
	focusRing: OutlineSpec | undefined;
	stroke: number;
	strokeColor: Rgba | undefined;
	transitions: Transitions | undefined;
	opacity: number;
	isGroup: boolean;
}): React.Element | undefined {
	const { focusRing, stroke, strokeColor, transitions, opacity, isGroup } = input;
	const hasBorderStroke = stroke > 0 && strokeColor !== undefined && strokeColor[1] > 0;
	const animateStroke = transitionsStroke(transitions);
	const effectiveOpacity = isGroup ? 1 : opacity;
	if (focusRing !== undefined && !hasBorderStroke) {
		const values = {
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			BorderStrokePosition: Enum.BorderStrokePosition.Outer,
			Thickness: focusRing.width,
			Color: focusRing.color[0],
			Transparency: math.clamp(1 - focusRing.color[1] * effectiveOpacity, 0, 1),
		};
		return animateStroke ? <AnimatedPart className="UIStroke" transitions={transitions} values={values} /> : <uistroke {...values} />;
	}
	if (hasBorderStroke) {
		const values = {
			ApplyStrokeMode: Enum.ApplyStrokeMode.Border,
			BorderStrokePosition: Enum.BorderStrokePosition.Inner,
			Thickness: focusRing !== undefined ? math.max(stroke, 1.5) : stroke,
			Color: strokeColor![0],
			Transparency: 1 - strokeColor![1] * effectiveOpacity,
		};
		return animateStroke ? <AnimatedPart className="UIStroke" transitions={transitions} values={values} /> : <uistroke {...values} />;
	}
	return undefined;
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
	const [textColor, textAlpha] = colorOf(c, "color") ?? [new Color3(), 1];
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
			PlaceholderColor3={phColor ?? textColor.Lerp(background?.[0] ?? new Color3(1, 1, 1), 0.45)}
			TextColor3={textColor}
			TextTransparency={1 - textAlpha * opacity}
			TextSize={c.fontSize}
			FontFace={fontOf(c, doc)}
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
				BackgroundTransparency: barColor !== undefined ? 1 - barColor[1] : 0,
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
	const [textColor, textAlpha] = colorOf(c, "color") ?? [new Color3(), 1];
	const chevron = doc.icons.resolve("chevron-down");
	const iconAlpha = 1 - textAlpha * opacity;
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
				TextXAlignment={Enum.TextXAlignment.Left}
				TextYAlignment={Enum.TextYAlignment.Center}
				TextTruncate={Enum.TextTruncate.AtEnd}
				{...textProps(c, doc, opacity)}
			/>
			{chevron?.kind === "image" ? (
				<imagelabel
					key="select-icon"
					LayoutOrder={2}
					Size={UDim2.fromOffset(14, 14)}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Image={chevron.value}
					ImageColor3={textColor}
					ImageTransparency={iconAlpha}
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
					FontFace={fontOf(c, doc)}
					TextSize={math.max(c.fontSize - 2, 10)}
					TextColor3={textColor}
					TextTransparency={iconAlpha}
					TextXAlignment={Enum.TextXAlignment.Right}
					TextYAlignment={Enum.TextYAlignment.Center}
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
	const [textColor] = colorOf(c, "color") ?? [new Color3()];
	return (
		<SelectPopup
			overlay={overlay}
			anchor={host}
			scale={doc.scale}
			options={options}
			value={selectedValue}
			style={{
				font: fontOf(c, doc),
				textSize: c.fontSize,
				text: textColor,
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
	host: GuiObject | undefined;
	autoX: boolean;
	autoY: boolean;
	width: UDim;
	height: UDim;
	effectiveOrder: number;
	effectiveCorner: UDim | undefined;
	cornerRadii: CornerRadii;
	layerNode: React.Element | undefined;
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
		host,
		autoX,
		autoY,
		width,
		height,
		effectiveOrder,
		effectiveCorner,
		cornerRadii,
		layerNode,
	} = input;

	if (modal) {
		const backdrop = doc.engine.compute({ ...el, pseudo: "backdrop" }, c);
		const [shade, alpha] = colorOf(backdrop, "background-color") ?? [new Color3(), 0.1];
		// shadcn-html's dialog.js and sheet.js close on a backdrop click; natively, closedby="any" does.
		const alertDialog = el.classes.has("alert-dialog");
		const backdropCloses = closedby === "any" || (!alertDialog && (el.classes.has("dialog") || el.classes.has("sheet")));
		return (
			<ModalLayer overlay={overlay!} shade={shade} transparency={1 - alpha} onBackdrop={backdropCloses ? onCloseModal : undefined}>
				{element}
			</ModalLayer>
		);
	}
	if (absolute) return createPortal(element, target!);
	if (!hasMargin && !externalLayer && !externalGrad) return element;

	// Wrapper for CSS margins, auto-sized AbsoluteLayer, and/or text-box BgGradientLayer (mounted as sibling so AutomaticSize never feeds back & UIGradient never tints TextColor3).
	// shortcut: vertical margins do not collapse as they do in browsers.
	const wrapW = autoX ? new UDim(0, 0) : width.Scale === 0 && width.Offset > 0 ? new UDim(0, width.Offset + margins[1] + margins[3]) : width;
	const wrapH = autoY ? new UDim(0, 0) : height.Scale === 0 && height.Offset > 0 ? new UDim(0, height.Offset + margins[0] + margins[2]) : height;
	return (
		<frame
			BackgroundTransparency={1}
			Size={new UDim2(wrapW, wrapH)}
			AutomaticSize={automatic(autoX, autoY)}
			LayoutOrder={effectiveOrder}
		>
			{hasMargin ? padding(margins[0], margins[1], margins[2], margins[3]) : undefined}
			{flexItem(c, parent, slotIndex)}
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
			{element}
			{externalLayer ? layerNode : undefined}
		</frame>
	);
}
