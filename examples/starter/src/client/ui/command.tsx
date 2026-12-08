// shadcn-html command palette, as a React port of command.js: a dialog with a search box over grouped actions.
import { useEffect, useMemo, useState } from "@rbxts/react";
import { UserInputService } from "@rbxts/services";
import { Hula } from "@hula/core";

export interface CommandItem {
	label: string;
	group?: string;
	shortcut?: string;
	disabled?: boolean;
	onSelect?: () => void;
}

let ids = 0;

/**
 * The palette. Open it with a button carrying command="show-modal" commandfor={id}, or Ctrl+K (as command.js does).
 * Picking an item runs it and closes the palette.
 */
export function CommandDialog(props: { id: string; items: CommandItem[]; placeholder?: string; emptyText?: string; shortcut?: boolean }) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");

	useEffect(() => {
		if (props.shortcut === false) return;
		const connection = UserInputService.InputBegan.Connect((input, processed) => {
			const ctrl = UserInputService.IsKeyDown(Enum.KeyCode.LeftControl) || UserInputService.IsKeyDown(Enum.KeyCode.RightControl);
			if (!processed && ctrl && input.KeyCode === Enum.KeyCode.K) setOpen((o) => !o);
		});
		return () => connection.Disconnect();
	}, [props.shortcut]);

	const q = query.lower();
	const shown = props.items.filter((i) => q === "" || i.label.lower().find(q, 1, true)[0] !== undefined);
	// "" stands for items without a group.
	const groups: string[] = [];
	for (const item of shown) if (!groups.includes(item.group ?? "")) groups.push(item.group ?? "");

	return (
		<dialog
			id={props.id}
			class="command"
			aria-label="Command menu"
			modal
			closedby="any"
			open={open}
			onToggle={(e) => {
				setOpen(e.target.open);
				if (!e.target.open) setQuery("");
			}}
		>
			<div class="command-content">
				<div class="command-input-wrapper">
					<input
						class="command-input"
						type="text"
						placeholder={props.placeholder ?? "Type a command or search..."}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</div>
				<div class="command-list">
					{groups.map((group, i) => (
						<Hula.Fragment key={`group-${group}-${i}`}>
							{i > 0 && q === "" ? <div class="command-separator" /> : undefined}
							<div class="command-group">
								{group !== "" ? <p class="command-group-heading">{group}</p> : undefined}
								{shown
									.filter((item) => (item.group ?? "") === group)
									.map((item) => (
										<button
											key={item.label}
											class="command-item"
											aria-disabled={item.disabled ? "true" : undefined}
											onClick={() => {
												if (item.disabled) return;
												setOpen(false);
												item.onSelect?.();
											}}
										>
											{item.label}
											{item.shortcut !== undefined ? <span class="command-shortcut">{item.shortcut}</span> : undefined}
										</button>
									))}
							</div>
						</Hula.Fragment>
					))}
				</div>
				{shown.size() === 0 ? <div class="command-empty">{props.emptyText ?? "No results found."}</div> : undefined}
			</div>
		</dialog>
	);
}

/** A unique id for a palette and the button that opens it. */
export function useCommandId(): string {
	return useMemo(() => `command-${++ids}`, []);
}
