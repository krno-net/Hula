// Shared UI helper for the top-level navigation tabs.
import { Hula } from "@hula/core";

/** shadcn-html tabs: a pill row, or an underlined row with variant "line". */
export function Tabs<T extends string>(props: {
	items: Array<[T, string]>;
	value: T;
	onChange: (value: T) => void;
	variant?: "line";
}) {
	return (
		<div class="tab-list" role="tablist" data-variant={props.variant}>
			{props.items.map(([id, label]) => (
				<button key={id} class="tab-trigger" role="tab" aria-selected={id === props.value ? "true" : "false"} onClick={() => props.onChange(id)}>
					{label}
				</button>
			))}
		</div>
	);
}
