// File presentation only. The caller owns upload state, previews and actions.
import { useEffect, useRef } from "@rbxts/react";
import { cn, Hula, useHulaDocument, type HtmlProps } from "@hula/core";

export interface AttachmentProps extends HtmlProps {
	state?: "idle" | "uploading" | "processing" | "error" | "done";
	size?: "default" | "sm" | "xs";
	orientation?: "horizontal" | "vertical";
}

export interface AttachmentMediaProps extends HtmlProps {
	variant?: "icon" | "image";
}

export interface AttachmentActionProps extends HtmlProps {
	variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "link";
	size?: "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg";
}

export function Attachment(props: AttachmentProps) {
	const { children, className, state = "done", size = "default", orientation = "horizontal" } = props;
	return (
		<div
			{...props}
			className={cn("attachment", className)}
			data-state={state}
			data-size={size}
			data-orientation={orientation}
			aria-busy={state === "uploading" || state === "processing"}
			aria-invalid={state === "error"}
		>
			<div class="attachment-layout">{children}</div>
		</div>
	);
}

export function AttachmentMedia(props: AttachmentMediaProps) {
	const { children, className, variant = "icon" } = props;
	return <div {...props} className={cn("attachment-media", className)} data-variant={variant}>{children}</div>;
}

export function AttachmentContent(props: HtmlProps) {
	const { children, className } = props;
	return <div {...props} className={cn("attachment-content", className)}>{children}</div>;
}

export function AttachmentTitle(props: HtmlProps) {
	const { children, className } = props;
	return <div {...props} className={cn("attachment-title", className)}>{children}</div>;
}

export function AttachmentDescription(props: HtmlProps) {
	const { children, className } = props;
	return <div {...props} className={cn("attachment-description", className)}>{children}</div>;
}

export function AttachmentAction(props: AttachmentActionProps) {
	const { children, className, size, variant = "ghost" } = props;
	const text = typeIs(children, "string") || typeIs(children, "number");
	return (
		<button
			type="button"
			{...props}
			className={cn("btn", "attachment-action", className)}
			data-size={size ?? (text ? "xs" : "icon-xs")}
			data-variant={variant}
		>
			{children}
		</button>
	);
}

export function AttachmentActions(props: HtmlProps) {
	const { children, className } = props;
	return <div {...props} className={cn("attachment-actions", className)}>{children}</div>;
}

export function AttachmentTrigger(props: HtmlProps & { render?: Hula.SlotRenderer }) {
	return Hula.renderSlot("button", props.render, {
		...props,
		className: cn("attachment-trigger", props.className),
	});
}

export function AttachmentGroup(props: HtmlProps) {
	const { children, className } = props;
	const scroll = useHulaDocument()?.scroll;
	const viewport = useRef<ScrollingFrame>();
	useEffect(() => {
		const frame = viewport.current;
		if (!scroll || !frame) return;
		scroll.register(frame);
		return () => scroll.unregister(frame);
	}, [scroll]);

	return (
		<div {...props} className={cn("attachment-group", className)}>
			<scrollingframe
				ref={viewport}
				Size={UDim2.fromScale(1, 0)}
				AutomaticSize={Enum.AutomaticSize.Y}
				CanvasSize={new UDim2()}
				AutomaticCanvasSize={Enum.AutomaticSize.X}
				ScrollingDirection={Enum.ScrollingDirection.X}
				BackgroundTransparency={1}
				BorderSizePixel={0}
				ScrollBarThickness={4}
				ClipsDescendants={true}
				Event={{
					MouseEnter: (frame) => {
						if (frame.AbsoluteCanvasSize.X > frame.AbsoluteWindowSize.X) scroll?.enter(frame);
					},
					MouseLeave: (frame) => scroll?.leave(frame),
				}}
			>
				<div class="attachment-track">{children}</div>
			</scrollingframe>
		</div>
	);
}
