// Inline command menu and the items-based dialog share filtering, ordering and selection.
import { Children, createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "@rbxts/react";
import { Hula, cn, getFocusedTextBox, isCtrlDown, onInputBegan, type HtmlNode } from "@hula/core";

export interface CommandItem {
	label: string;
	group?: string;
	shortcut?: string;
	disabled?: boolean;
	onSelect?: () => void;
}

interface Part {
	className?: string;
	children?: HtmlNode;
}

interface ItemProps extends Part {
	value?: string;
	disabled?: boolean;
	onSelect?: (value: string) => void;
}

interface Match {
	item: ItemProps;
	value: string;
	shortcut?: string;
}

interface Menu {
	query: string;
	search: (query: string) => void;
	focus: (focused: boolean) => void;
	matches: Map<ItemProps, Match>;
	empty: boolean;
	groups: Set<Part>;
	active?: Match;
	highlight: (match: Match) => void;
	pick: (match: Match) => void;
}

const MenuContext = createContext<Menu | undefined>(undefined);
let ids = 0;

export function Command(props: Part) {
	return <CommandMenu className={cn("command", props.className)}>{props.children}</CommandMenu>;
}

export function CommandInput(props: { className?: string; placeholder?: string }) {
	const menu = useContext(MenuContext);
	const placeholder = props.placeholder ?? "Type a command or search...";
	return (
		<div class="command-input-wrapper">
			<input
				class={cn("command-input", props.className)}
				type="text"
				aria-label={placeholder}
				placeholder={placeholder}
				value={menu?.query}
				onChange={(e) => menu?.search(e.target.value)}
				onFocus={() => menu?.focus(true)}
				onBlur={() => menu?.focus(false)}
			/>
		</div>
	);
}

export function CommandList(props: Part) {
	return <div class={cn("command-list", props.className)}>{childNodes(props.children)}</div>;
}

export function CommandEmpty(props: Part) {
	const menu = useContext(MenuContext);
	if (menu === undefined || !menu.empty) return undefined;
	return <div role="status" class={cn("command-empty", props.className)}>{props.children ?? "No results found."}</div>;
}

export function CommandGroup(props: Part & { heading?: string }) {
	const menu = useContext(MenuContext);
	if (!menu?.groups.has(props)) return undefined;
	return (
		<div role="group" aria-label={props.heading} class={cn("command-group", props.className)}>
			{props.heading !== undefined ? <p class="command-group-heading">{props.heading}</p> : undefined}
			{childNodes(props.children)}
		</div>
	);
}

export function CommandItem(props: ItemProps) {
	const menu = useContext(MenuContext);
	const match = menu?.matches.get(props);
	if (menu === undefined || match === undefined) return undefined;
	return (
		<button
			class={cn("command-item", props.className)}
			data-value={match.value}
			data-highlighted={menu.active === match ? "true" : undefined}
			disabled={props.disabled}
			aria-disabled={props.disabled ? "true" : undefined}
			onMouseEnter={() => menu.highlight(match)}
			onClick={() => menu.pick(match)}
		>
			{props.children ?? match.value}
		</button>
	);
}

export function CommandSeparator(props: { className?: string }) {
	const menu = useContext(MenuContext);
	if (menu?.query !== "" || menu.empty) return undefined;
	return <div role="separator" class={cn("command-separator", props.className)} />;
}

export function CommandShortcut(props: Part) {
	return <span class={cn("command-shortcut", props.className)}>{props.children}</span>;
}

/** Open with command="show-modal" commandfor={id}, or Ctrl+K. Picking an item closes the dialog. */
export function CommandDialog(props: {
	id: string;
	items: CommandItem[];
	placeholder?: string;
	emptyText?: string;
	shortcut?: boolean;
	className?: string;
}) {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		if (props.shortcut === false) return;
		const connection = onInputBegan((input, processed) => {
			if (!processed && input.KeyCode === Enum.KeyCode.K && isCtrlDown() && getFocusedTextBox() === undefined) {
				setOpen((previous) => !previous);
			}
		});
		return () => connection.Disconnect();
	}, [props.shortcut]);

	const groups = new Map<string, CommandItem[]>();
	const sections: { heading: string; items: CommandItem[] }[] = [];
	for (const item of props.items) {
		const heading = item.group ?? "";
		let group = groups.get(heading);
		if (group === undefined) {
			group = [];
			groups.set(heading, group);
			sections.push({ heading, items: group });
		}
		group.push(item);
	}

	return (
		<dialog
			id={props.id}
			class={cn("command", props.className)}
			aria-label="Command menu"
			modal
			closedby="any"
			open={open}
			onToggle={(e) => setOpen(e.target.open)}
		>
			{open ? (
				<CommandMenu close={() => setOpen(false)}>
					<CommandInput placeholder={props.placeholder} />
					<CommandList>
						<CommandEmpty>{props.emptyText}</CommandEmpty>
						{sections.map(({ heading, items }, index) => (
							<Hula.Fragment key={`group-${heading}`}>
								{index > 0 ? <CommandSeparator /> : undefined}
								<CommandGroup heading={heading === "" ? undefined : heading}>
									{items.map((item, i) => (
										<CommandItem
											key={`${item.label}-${i}`}
											value={item.label}
											disabled={item.disabled}
											onSelect={item.onSelect}
										>
											{item.label}
											{item.shortcut !== undefined ? <CommandShortcut>{item.shortcut}</CommandShortcut> : undefined}
										</CommandItem>
									))}
								</CommandGroup>
							</Hula.Fragment>
						))}
					</CommandList>
				</CommandMenu>
			) : undefined}
		</dialog>
	);
}

/** A unique id for a palette and the button that opens it. */
export function useCommandId(): string {
	return useMemo(() => `command-${++ids}`, []);
}

function CommandMenu(props: Part & { close?: () => void }) {
	const [query, setQuery] = useState("");
	const [focused, setFocused] = useState(false);
	const [index, setIndex] = useState(0);
	const { matches, groups, enabled, empty } = useMemo(() => filterItems(props.children, query.lower()), [props.children, query]);
	const current = index < enabled.size() ? index : 0;
	const active = enabled[current];
	const pick = (match: Match) => {
		if (match.item.disabled) return;
		props.close?.();
		match.item.onSelect?.(match.value);
	};

	useEffect(() => {
		if ((!focused && props.close === undefined) || enabled.size() === 0) return;
		const connection = onInputBegan((input, processed) => {
			if (!focused && (processed || getFocusedTextBox() !== undefined)) return;
			const key = input.KeyCode;
			if (isCtrlDown()) {
				const shortcut = `ctrl+${key.Name.lower()}`;
				const match = enabled.find((entry) => entry.shortcut === shortcut);
				if (match !== undefined) pick(match);
			} else if (key === Enum.KeyCode.Down || key === Enum.KeyCode.Up) {
				const step = key === Enum.KeyCode.Down ? 1 : -1;
				setIndex((current + step + enabled.size()) % enabled.size());
			} else if (key === Enum.KeyCode.Return || key === Enum.KeyCode.KeypadEnter) {
				pick(active);
			}
		});
		return () => connection.Disconnect();
	}, [focused, props.close, enabled, current]);

	const menu: Menu = {
		query,
		matches,
		empty,
		groups,
		active,
		pick,
		focus: setFocused,
		search: (text) => {
			setQuery(text);
			setIndex(0);
		},
		highlight: (match) => {
			if (!match.item.disabled) setIndex(enabled.indexOf(match));
		},
	};
	return (
		<MenuContext.Provider value={menu}>
			<div class={cn("command-content", props.className)}>{childNodes(props.children)}</div>
		</MenuContext.Provider>
	);
}

// Inspect the authored order before rendering so filtering and keyboard navigation agree across groups.
function filterItems(children: HtmlNode, query: string) {
	const matches = new Map<ItemProps, Match>();
	const groups = new Set<Part>();
	const enabled: Match[] = [];
	function visit(nodes: HtmlNode, group?: Part & { heading?: string }) {
		for (const node of childNodes(nodes)) {
			if (!typeIs(node, "table") || !("type" in node) || !("props" in node)) continue;
			const props: ItemProps = node.props;
			if (node.type === CommandGroup) {
				visit(props.children, props);
			} else if (node.type === CommandList || node.type === Hula.Fragment) {
				visit(props.children, group);
			} else if (node.type === CommandItem) {
				const match = readItem(props);
				const search = `${match.value} ${match.label} ${group?.heading ?? ""} ${match.shortcut ?? ""}`;
				if (query !== "" && search.lower().find(query, 1, true)[0] === undefined) continue;
				matches.set(props, match);
				if (group !== undefined) groups.add(group);
				if (!props.disabled) enabled.push(match);
			}
		}
	}
	visit(children);
	return { matches, groups, enabled, empty: matches.size() === 0 };
}

function readItem(item: ItemProps) {
	let shortcut: string | undefined;
	function textOf(children: HtmlNode): string {
		const parts: string[] = [];
		for (const child of childNodes(children)) {
			if (typeIs(child, "string") || typeIs(child, "number")) {
				parts.push(tostring(child));
			} else if (typeIs(child, "table") && "type" in child && "props" in child) {
				const props: Part = child.props;
				const text = textOf(props.children);
				if (child.type === CommandShortcut) shortcut = text.lower();
				else if (text !== "") parts.push(text);
			}
		}
		return parts.join(" ");
	}
	const label = textOf(item.children);
	return { item, value: item.value ?? label, label, shortcut };
}

// Normalize child arrays at each layout boundary so memoized containers refresh with the menu.
function childNodes(children: HtmlNode) {
	return Children.toArray(children as ReactNode);
}
