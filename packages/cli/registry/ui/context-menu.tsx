// Hula owns pointer placement and dismissal. Each submenu anchors to its own trigger.
import { createContext, useContext, useMemo, useState } from "@rbxts/react";
import { Hula, cn, type HtmlNode } from "@hula/core";

interface Part {
	className?: string;
	children?: HtmlNode;
}

interface MenuProps extends Part {
	id?: string;
	dir?: "ltr" | "rtl";
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}

interface ContentProps extends Part {
	side?: "top" | "bottom" | "left" | "right" | "inline-start" | "inline-end";
	align?: "start" | "center" | "end";
}

interface ItemProps extends Part {
	disabled?: boolean;
	onSelect?: () => void;
	variant?: "default" | "destructive";
}

interface RadioGroupProps extends Part {
	value: string;
	onValueChange?: (value: string) => void;
}

interface Menu {
	id: string;
	rtl: boolean;
	open: boolean;
	setOpen: (open: boolean) => void;
	parent?: Menu;
}

const MenuContext = createContext<Menu | undefined>(undefined);
const RadioContext = createContext<RadioGroupProps | undefined>(undefined);
let ids = 0;

export function ContextMenu(props: MenuProps) {
	return <MenuLevel {...props} />;
}

export function ContextMenuTrigger(props: Part & { disabled?: boolean }) {
	return <Trigger {...props} submenu={false} />;
}

export function ContextMenuContent(props: ContentProps) {
	const menu = useContext(MenuContext);
	if (!menu) return undefined;
	const { side = "bottom", align = "start" } = props;
	const inlineStart = menu.rtl ? "right" : "left";
	const inlineEnd = menu.rtl ? "left" : "right";
	const edge = side === "inline-start" ? inlineStart : side === "inline-end" ? inlineEnd : side;
	const vertical = edge === "top" || edge === "bottom";
	const startEdge = vertical ? inlineStart : "top";
	const endEdge = vertical ? inlineEnd : "bottom";
	const area = align === "center" ? edge : `${edge} ${align === "start" ? startEdge : endEdge}`;
	return (
		<div
			id={menu.id}
			class={cn("context-menu", props.className)}
			role="menu"
			popover
			open={menu.open}
			onToggle={(event) => menu.setOpen(event.target.open)}
			style={`position-area: ${area}`}
		>
			{props.children}
		</div>
	);
}

export function ContextMenuGroup(props: Part) {
	return <div role="group" class={cn("context-menu-group", props.className)}>{props.children}</div>;
}

export function ContextMenuLabel(props: Part) {
	return <div class={cn("context-menu-label", props.className)}>{props.children}</div>;
}

export function ContextMenuSeparator(props: { className?: string }) {
	return <div role="separator" class={cn("context-menu-separator", props.className)} />;
}

export function ContextMenuShortcut(props: Part) {
	return <span class={cn("context-menu-shortcut", props.className)}>{props.children}</span>;
}

export function ContextMenuItem(props: ItemProps) {
	const menu = useContext(MenuContext);
	return (
		<button
			type="button"
			role="menuitem"
			class={cn("context-menu-item", props.className)}
			data-variant={props.variant}
			disabled={props.disabled}
			onClick={() => {
				// Hula closes the nearest popover on menuitem activation.
				for (let parent = menu?.parent; parent !== undefined; parent = parent.parent) parent.setOpen(false);
				props.onSelect?.();
			}}
		>
			{props.children}
		</button>
	);
}

export function ContextMenuCheckboxItem(props: ItemProps & { checked: boolean; onCheckedChange?: (checked: boolean) => void }) {
	return <Choice {...props} role="menuitemcheckbox" onChange={() => props.onCheckedChange?.(!props.checked)} />;
}

export function ContextMenuRadioGroup(props: RadioGroupProps) {
	return (
		<RadioContext.Provider value={props}>
			<ContextMenuGroup className={props.className}>{props.children}</ContextMenuGroup>
		</RadioContext.Provider>
	);
}

export function ContextMenuRadioItem(props: ItemProps & { value: string }) {
	const group = useContext(RadioContext);
	if (!group) return undefined;
	const checked = group.value === props.value;
	return (
		<Choice
			{...props}
			role="menuitemradio"
			checked={checked}
			onChange={() => {
				if (!checked) group.onValueChange?.(props.value);
			}}
		/>
	);
}

export function ContextMenuSub(props: MenuProps) {
	const parent = useContext(MenuContext);
	return <MenuLevel {...props} parent={parent} />;
}

export function ContextMenuSubTrigger(props: Part & { disabled?: boolean }) {
	return <Trigger {...props} submenu />;
}

export function ContextMenuSubContent(props: ContentProps) {
	return <ContextMenuContent {...props} side={props.side ?? "inline-end"} />;
}

function MenuLevel(props: MenuProps & { parent?: Menu }) {
	const id = useMemo(() => `context-menu-${++ids}`, []);
	const [open, setOpen] = useState(false);
	const menu: Menu = {
		id: props.id ?? id,
		rtl: props.dir === undefined ? props.parent?.rtl ?? false : props.dir === "rtl",
		open: props.open ?? open,
		setOpen: (upcoming) => {
			if (props.open === undefined) setOpen(upcoming);
			props.onOpenChange?.(upcoming);
		},
		parent: props.parent,
	};
	return (
		<MenuContext.Provider value={menu}>
			<div class={cn(props.parent ? "context-menu-sub" : "context-menu-root", props.className)}>{props.children}</div>
		</MenuContext.Provider>
	);
}

function Trigger(props: Part & { disabled?: boolean; submenu: boolean }) {
	const menu = useContext(MenuContext);
	if (!menu) return undefined;
	// The menuitem role and context-menu-item class both dismiss the parent in Hula.
	return (
		<button
			type="button"
			class={cn(props.submenu ? "context-menu-sub-trigger" : "context-menu-trigger", props.className)}
			disabled={props.disabled}
			data-context-menu={props.disabled || props.submenu ? undefined : menu.id}
			popovertarget={menu.id}
			aria-haspopup="menu"
			aria-controls={menu.id}
			aria-expanded={menu.open ? "true" : "false"}
		>
			{props.children}
			{props.submenu ? <svg data-icon={menu.rtl ? "chevron-left" : "chevron-right"} aria-hidden="true" /> : undefined}
		</button>
	);
}

function Choice(props: ItemProps & { role: "menuitemcheckbox" | "menuitemradio"; checked: boolean; onChange: () => void }) {
	return (
		<button
			type="button"
			role={props.role}
			class={cn("context-menu-item", props.className)}
			data-variant={props.variant}
			aria-checked={props.checked ? "true" : "false"}
			disabled={props.disabled}
			onClick={() => {
				props.onChange();
				props.onSelect?.();
			}}
		>
			<span class="context-menu-indicator" aria-hidden="true">
				{props.checked ? <svg data-icon={props.role === "menuitemcheckbox" ? "check" : "dot"} /> : undefined}
			</span>
			{props.children}
		</button>
	);
}
