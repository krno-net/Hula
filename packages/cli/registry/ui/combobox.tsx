// shadcn-html combobox, as a React port of combobox.js: a button that opens a searchable list.
import { useMemo, useState } from "@rbxts/react";
import { Hula } from "@hula/core";

export interface ComboboxItem {
	value: string;
	label: string;
	disabled?: boolean;
	/** Items with the same group are listed under that heading. */
	group?: string;
}

let ids = 0;

export function Combobox(props: {
	items: ComboboxItem[];
	value?: string;
	onChange?: (value: string) => void;
	placeholder?: string;
	searchPlaceholder?: string;
	emptyText?: string;
	label?: string;
	width?: string;
}) {
	const id = useMemo(() => `combobox-${++ids}`, []);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [ownValue, setOwnValue] = useState(props.value);
	const value = props.value ?? ownValue;
	const selected = props.items.find((i) => i.value === value);

	const q = query.lower();
	const shown = props.items.filter((i) => q === "" || i.label.lower().find(q, 1, true)[0] !== undefined);
	// Headings for groups that still have a match, in first-seen order.
	const groups: string[] = [];
	for (const item of shown) if (item.group !== undefined && !groups.includes(item.group)) groups.push(item.group);

	const pick = (item: ComboboxItem) => {
		if (item.disabled) return;
		if (props.value === undefined) setOwnValue(item.value);
		props.onChange?.(item.value);
		setOpen(false);
	};
	const option = (item: ComboboxItem) => (
		<div
			key={item.value}
			role="option"
			class="combobox-item"
			data-value={item.value}
			aria-selected={item.value === value ? "true" : "false"}
			aria-disabled={item.disabled ? "true" : undefined}
			onClick={() => pick(item)}
		>
			{item.label}
		</div>
	);

	return (
		<div class="combobox" style={props.width !== undefined ? `width: ${props.width}` : undefined}>
			{props.label !== undefined ? <label class="label">{props.label}</label> : undefined}
			<button class="btn combobox-trigger" data-variant="outline" aria-expanded={open ? "true" : "false"} popovertarget={id}>
				<span class="combobox-value" data-placeholder={selected === undefined ? props.placeholder ?? "Select..." : undefined}>
					{selected?.label ?? props.placeholder ?? "Select..."}
				</span>
				<span class="combobox-chevron">↕</span>
			</button>
			<div
				id={id}
				class="combobox-content"
				popover
				open={open}
				onToggle={(e) => {
					setOpen(e.target.open);
					if (e.target.open) setQuery("");
				}}
			>
				<div class="combobox-search">
					<input
						class="combobox-search-input"
						type="text"
						role="combobox"
						placeholder={props.searchPlaceholder ?? "Search..."}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</div>
				<div role="listbox" class="combobox-listbox">
					{shown.size() === 0 ? <div class="combobox-empty">{props.emptyText ?? "No results found."}</div> : undefined}
					{shown.filter((i) => i.group === undefined).map(option)}
					{groups.map((group) => (
						<div key={`group-${group}`} role="group">
							<div class="combobox-group-label">{group}</div>
							{shown.filter((i) => i.group === group).map(option)}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
