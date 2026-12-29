// Each provider measures its own container. Desktop and mobile keep separate open states.
import { createContext, useContext, useEffect, useRef, useState } from "@rbxts/react";
import { cn, getFocusedTextBox, Hula, isCtrlDown, isKeyDown, onInputBegan, useHulaDocument, type HtmlProps } from "@hula/core";

export interface SidebarState {
	state: "expanded" | "collapsed";
	open: boolean;
	setOpen: (open: boolean) => void;
	isMobile: boolean;
	openMobile: boolean;
	setOpenMobile: (open: boolean) => void;
	toggleSidebar: () => void;
}

export interface SidebarProviderProps extends HtmlProps {
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	breakpoint?: number;
	shortcut?: boolean;
}

export interface SidebarProps extends HtmlProps {
	collapsible?: "offcanvas" | "icon" | "none";
	side?: "left" | "right";
	variant?: "sidebar" | "inset" | "floating";
	dir?: "ltr" | "rtl";
}

const Context = createContext<SidebarState | undefined>(undefined);
const Compact = createContext(false);

export function useSidebar() {
	const state = useContext(Context);
	if (!state) error("Wrap the sidebar and its controls in SidebarProvider");
	return state;
}

export function SidebarProvider(props: SidebarProviderProps) {
	const { defaultOpen, open, onOpenChange, breakpoint = 768, shortcut = true, className, children } = props;
	const doc = useHulaDocument();
	const [uncontrolled, setLocal] = useState(defaultOpen ?? true);
	const [openMobile, setOpenMobile] = useState(false);
	const [width, setWidth] = useState(doc?.viewport.X ?? 1280);
	const host = useRef<Frame>();
	const isMobile = width < breakpoint;
	function measure(frame: Frame) {
		const pixels = frame.AbsoluteSize.X;
		if (pixels > 0) setWidth(math.round(pixels / (doc?.scale ?? 1)));
	}
	useEffect(() => {
		if (host.current) measure(host.current);
	}, [doc?.scale]);
	const expanded = open ?? uncontrolled;

	function setOpen(value: boolean) {
		if (open === undefined) setLocal(value);
		onOpenChange?.(value);
	}
	function toggleSidebar() {
		if (isMobile) setOpenMobile((current) => !current);
		else setOpen(!expanded);
	}

	useEffect(() => {
		if (!isMobile) setOpenMobile(false);
	}, [isMobile]);
	useEffect(() => {
		if (!shortcut) return;
		const connection = onInputBegan((input, processed) => {
			if (processed || input.KeyCode !== Enum.KeyCode.B || getFocusedTextBox() !== undefined) return;
			if (isCtrlDown() || isKeyDown(Enum.KeyCode.LeftMeta) || isKeyDown(Enum.KeyCode.RightMeta)) toggleSidebar();
		});
		return () => connection.Disconnect();
	}, [shortcut, isMobile, expanded, open, onOpenChange]);

	return (
		<Context.Provider value={{ open: expanded, state: expanded ? "expanded" : "collapsed", setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar }}>
			<div {...props} className={cn("sb-provider", className)}>
				<frame Size={UDim2.fromScale(1, 1)} BackgroundTransparency={1} BorderSizePixel={0}
					ref={host} Change={{ AbsoluteSize: measure }}>
					<div class="sb-layout">{children}</div>
				</frame>
			</div>
		</Context.Provider>
	);
}

export function Sidebar(props: SidebarProps) {
	const { collapsible = "offcanvas", variant = "sidebar", dir, children, className } = props;
	const side = props.side ?? (dir === "rtl" ? "right" : "left");
	const { isMobile, open, openMobile, setOpenMobile } = useSidebar();
	const mobile = isMobile && collapsible !== "none";
	const compact = !mobile && !open && collapsible === "icon";
	const classes = cn("sb-panel", side === "right" && "sb-right", `sb-${variant}`, compact && "sb-compact", className);
	if (mobile) {
		return (
			<dialog {...props} modal open={openMobile} closedby="any" className={cn(classes, "sb-drawer")}
				data-side={side} data-dir={dir} onToggle={(event) => setOpenMobile(event.target.open)}>
				<SidebarTrigger>Close menu</SidebarTrigger>
				{children}
			</dialog>
		);
	}
	return (
		<Compact.Provider value={compact}>
			<aside {...props} className={classes} hidden={props.hidden || (!open && collapsible === "offcanvas")}
				data-state={compact || (!open && collapsible === "offcanvas") ? "collapsed" : "expanded"}
				data-side={side} data-dir={dir} data-collapsible={collapsible}>
				{children}
			</aside>
		</Compact.Provider>
	);
}

export function SidebarTrigger(props: HtmlProps) {
	const { className, children, onClick } = props;
	const { toggleSidebar, isMobile, open, openMobile } = useSidebar();
	const expanded = isMobile ? openMobile : open;
	return (
		<button type="button" aria-label="Toggle sidebar" aria-expanded={expanded} {...props}
			className={cn("sb-trigger", className)} onClick={(event) => {
				toggleSidebar();
				onClick?.(event);
			}}>
			{children ?? <svg data-icon="sidebar" />}
		</button>
	);
}

export function SidebarRail(props: HtmlProps) {
	return <SidebarTrigger {...props} className={cn("sb-rail", props.className)}>{props.children ?? "↔"}</SidebarTrigger>;
}

export function SidebarMenuButton(props: HtmlProps & {
	isActive?: boolean;
	icon?: HtmlProps["children"];
	render?: Hula.SlotRenderer;
}) {
	const { className, isActive, icon, children, render } = props;
	const compact = useContext(Compact);
	const { isMobile, setOpenMobile } = useSidebar();
	const target = Hula.slotElement(render)?.props;
	const onClick = props.onClick ?? target?.onClick;
	const label = children ?? target?.children;
	return Hula.renderSlot("button", render, {
		...props,
		className: cn("sb-button", isActive && "sb-active", className),
		"aria-current": isActive ? "page" : undefined,
		onClick: (event) => {
			if (props.disabled ?? target?.disabled) return;
			onClick?.(event);
			if (isMobile && onClick) setOpenMobile(false);
		},
		children: icon === undefined ? label : compact ? icon : [icon, label],
	});
}

function slot(base: string, hideCompact = false) {
	return (props: HtmlProps) => {
		const compact = useContext(Compact);
		return <div {...props} className={cn(base, props.className)} hidden={props.hidden || (compact && hideCompact)} />;
	};
}

function action(base: string) {
	return (props: HtmlProps) => {
		const compact = useContext(Compact);
		return <button type="button" {...props} className={cn("sb-trigger", base, props.className)} hidden={props.hidden || compact} />;
	};
}

export const SidebarInset = slot("sb-main");
export const SidebarHeader = slot("sb-header");
export const SidebarFooter = slot("sb-footer");
export const SidebarContent = slot("sb-content");
export const SidebarGroup = slot("sb-group");
export const SidebarGroupLabel = slot("sb-label", true);
export const SidebarGroupAction = action("sb-group-action");
export const SidebarGroupContent = slot("sb-group-content");
export const SidebarMenu = slot("sb-menu");
export const SidebarMenuItem = slot("sb-item");
export const SidebarMenuBadge = slot("sb-badge", true);
export const SidebarMenuAction = action("sb-menu-action");
export const SidebarMenuSub = slot("sb-sub", true);
export const SidebarMenuSubItem = slot("sb-item");
export const SidebarMenuSubButton = SidebarMenuButton;
export const SidebarMenuSkeleton = slot("sb-skeleton");
