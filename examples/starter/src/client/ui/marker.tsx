// Inline conversation notes, status rows and labeled dividers.
import { cn, Hula, type HtmlProps } from "@hula/core";

export type MarkerVariant = "default" | "border" | "separator";

export interface MarkerProps extends HtmlProps {
	variant?: MarkerVariant;
	render?: Hula.SlotRenderer;
}

export function markerVariants(options: MarkerVariant | Pick<MarkerProps, "variant" | "className"> = {}) {
	const variant = typeIs(options, "string") ? options : options.variant;
	const className = typeIs(options, "string") ? undefined : options.className;
	return cn("marker", variant === "border" && "marker-border", variant === "separator" && "marker-separator", className);
}

export function Marker(props: MarkerProps) {
	const { render, variant = "default" } = props;
	const target = Hula.slotElement(render);
	const children = props.children ?? target?.props.children;
	// Hula folds pseudo-elements into bare text. Keep the separator lines in the flex row.
	const wrap = variant === "separator" && (typeIs(children, "string") || typeIs(children, "number"));
	return Hula.renderSlot(props.onClick ? "button" : "div", render, {
		...props,
		"data-variant": variant,
		className: markerVariants(props),
		children: wrap ? <MarkerContent>{children}</MarkerContent> : children,
	});
}

export function MarkerIcon(props: HtmlProps) {
	return <span {...props} className={cn("marker-icon", props.className)} aria-hidden="true" />;
}

export function MarkerContent(props: HtmlProps) {
	return <span {...props} className={cn("marker-content", props.className)} />;
}
