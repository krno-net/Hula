// Conversation bubbles with independently actionable content and reactions.
import { createContext, useContext, useState } from "@rbxts/react";
import { cn, Hula, useHulaDocument, type HtmlProps } from "@hula/core";

type Align = "start" | "end";

export interface BubbleProps extends HtmlProps {
	variant?: "default" | "secondary" | "muted" | "tinted" | "outline" | "ghost" | "destructive";
	align?: Align;
}

export interface BubbleContentProps extends HtmlProps {
	as?: "div" | "button";
	render?: Hula.SlotRenderer;
}

export interface BubbleReactionsProps extends HtmlProps {
	side?: "top" | "bottom";
	align?: Align;
}

const WidthLimit = createContext(0);

export function Bubble(props: BubbleProps) {
	const { children, className, variant = "default", align = "start" } = props;
	const document = useHulaDocument();
	const [limit, setLimit] = useState(0);
	// Roblox size constraints only accept pixels. Measure the row, never the text it constrains.
	return (
		<div {...props} className={cn("bubble", className)} data-variant={variant} data-align={align}>
			<frame
				BackgroundTransparency={1}
				BorderSizePixel={0}
				Size={UDim2.fromScale(1, 0)}
				AutomaticSize={Enum.AutomaticSize.Y}
				Change={{ AbsoluteSize: (row) => {
					const width = row.AbsoluteSize.X / (document?.scale ?? 1);
					if (width > 0) setLimit(math.floor(width * 0.8));
				} }}
			>
				<WidthLimit.Provider value={variant === "ghost" ? 0 : limit}>
					<div class="bubble-row">
						<div class="bubble-body">
							{typeIs(children, "string") || typeIs(children, "number") ? <BubbleContent>{children}</BubbleContent> : children}
						</div>
					</div>
				</WidthLimit.Provider>
			</frame>
		</div>
	);
}

export function BubbleContent(props: BubbleContentProps) {
	const { as, className, render } = props;
	const limit = useContext(WidthLimit);
	const target = Hula.slotElement(render);
	const style = props.style ?? target?.props.style;
	return Hula.renderSlot(as === "button" || props.onClick ? "button" : "div", render, {
		...props,
		className: cn("bubble-content", className),
		style: limit === 0 ? style : `max-width: ${limit}px; ${style ?? ""}`,
	});
}

export function BubbleGroup(props: HtmlProps) {
	const { children, className } = props;
	return <div {...props} className={cn("bubble-group", className)}>{children}</div>;
}

export function BubbleReactions(props: BubbleReactionsProps) {
	const { children, className, side = "bottom", align = "end" } = props;
	return (
		<div {...props} className={cn("bubble-reactions", className)} data-side={side} data-align={align}>
			{children}
		</div>
	);
}
