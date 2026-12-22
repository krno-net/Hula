// A Studio preview entry with local fixtures. Nothing here requires a player or game services.
import { useState } from "@rbxts/react";
import { Hula, usePreviewState } from "@hula/core";

function Inventory({ items, loading }: { items: string[]; loading?: boolean }) {
	const [expanded, setExpanded] = usePreviewState<boolean>("inventory.expanded", true);
	return (
		<section id="inventory" className="card">
			<h2 className="card-title">Inventory</h2>
			<button id="inventory-toggle" className="btn" onClick={() => setExpanded(!expanded)}>
				{expanded ? "Collapse" : "Expand"}
			</button>
			{expanded && (
				<div className="card-content">
					{loading ? <p>Loading inventory…</p> : items.size() === 0 ? <p>No items yet.</p> :
						items.map((item) => <p key={item}>{item}</p>)}
				</div>
			)}
		</section>
	);
}

export function App() {
	const [empty, setEmpty] = useState(false);
	return (
		<div className="card">
			<Inventory items={empty ? [] : ["Compass", "Lantern", "Rope"]} />
			<button id="inventory-reset" className="btn" onClick={() => setEmpty(!empty)}>
				{empty ? "Restock" : "Empty inventory"}
			</button>
		</div>
	);
}

export const Previews = {
	Empty: () => <Inventory items={[]} />,
	Loading: () => <Inventory items={[]} loading />,
	LongNames: () => <Inventory items={["Traveller’s weatherproof field notebook", "海辺のランタン", "UnbrokenItemNameWithNoSpacesForTesting"]} />,
};
