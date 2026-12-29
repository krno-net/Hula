// Interactive examples for the controls in the components guide.
import React, { useRef, useState } from "@rbxts/react";
import { getFocusedTextBox, Hula } from "@hula/core";

const payments = [
	{ name: "Avery", status: "Paid", total: 125 },
	{ name: "Sam", status: "Pending", total: 48 },
	{ name: "Noor", status: "Paid", total: 320 },
	{ name: "Jordan", status: "Failed", total: 80 },
];

function DataTable() {
	const [filter, setFilter] = useState("");
	const [ascending, setAscending] = useState(true);
	const query = filter.lower();
	const rows = payments.filter((payment) => payment.name.lower().find(query, 1, true)[0] !== undefined);
	rows.sort((a, b) => ascending ? a.total < b.total : a.total > b.total);

	return (
		<div class="demo-stack sd-controls-payments">
			<input class="input" data-size="sm" placeholder="Filter by name..." aria-label="Filter by name"
				value={filter} onChange={(event) => setFilter(event.target.value)} />
			<div class="table-container">
				<table class="table" aria-label="Payments">
					<thead>
						<tr class="table-row">
							<th class="table-head">Name</th>
							<th class="table-head">Status</th>
							<th class="table-head" aria-sort={ascending ? "ascending" : "descending"}>
								<button class="btn sd-controls-sort" data-variant="ghost" data-size="xs" onClick={() => setAscending(!ascending)}>
									{ascending ? "Total ↑" : "Total ↓"}
								</button>
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map(({ name, status, total }) => (
							<tr class="table-row" key={name}>
								<td class="table-cell">{name}</td>
								<td class="table-cell">{status}</td>
								<td class="table-cell sd-controls-total">{`$${total}.00`}</td>
							</tr>
						))}
					</tbody>
				</table>
				{rows.size() === 0 ? <div role="status" class="table-caption">No matching payments.</div> : undefined}
			</div>
		</div>
	);
}

function Drawer() {
	const [minutes, setMinutes] = useState(25);
	const [draft, setDraft] = useState(minutes);
	return (
		<>
			<button class="btn" data-variant="outline" data-sheet-trigger="sd-controls-drawer" onClick={() => setDraft(minutes)}>
				{`Focus time · ${minutes} min`}
			</button>
			<dialog class="sheet sd-controls-drawer" data-side="bottom" id="sd-controls-drawer" role="dialog" aria-label="Focus time">
				<div class="sheet-content sd-controls-settings">
					<div class="sd-controls-handle" aria-hidden="true" />
					<h2 class="sheet-title">Focus time</h2>
					<p class="sheet-description">Choose a length for each session.</p>
					<div class="sd-controls-actions">
						<button class="btn" data-variant="outline" data-size="icon" aria-label="Remove five minutes"
							disabled={draft <= 5} onClick={() => setDraft(draft - 5)}>−</button>
						<output class="sd-controls-minutes">{`${draft} min`}</output>
						<button class="btn" data-variant="outline" data-size="icon" aria-label="Add five minutes"
							disabled={draft >= 60} onClick={() => setDraft(draft + 5)}>+</button>
					</div>
					<div class="sd-controls-actions">
						<button class="btn" data-variant="outline" data-sheet-close>Cancel</button>
						<button class="btn" data-sheet-close onClick={() => setMinutes(draft)}>Save</button>
					</div>
				</div>
			</dialog>
		</>
	);
}

function Field() {
	const [name, setName] = useState("");
	const invalid = name !== "" && (name.size() < 3 || name.size() > 16 || name.find("[^%w_]")[0] !== undefined);
	return (
		<div class="form-field sd-controls-field">
			<label class="label" for="sd-controls-name">Username</label>
			<input class="input" id="sd-controls-name" placeholder="alex_42" value={name}
				aria-invalid={invalid ? "true" : "false"} aria-describedby="sd-controls-hint" onChange={(event) => setName(event.target.value)} />
			<p class={invalid ? "field-error" : "field-description"} id="sd-controls-hint" role="status">
				{invalid ? "Use 3 to 16 letters, digits or underscores." : "This name appears on your profile."}
			</p>
		</div>
	);
}

function HoverCard() {
	const [open, setOpen] = useState(false);
	return (
		<div class="sd-controls-actions">
			<button class="btn" data-variant="link" data-size="sm" data-tooltip-trigger="sd-controls-profile"
				aria-expanded={open ? "true" : "false"} aria-controls="sd-controls-profile"
				data-delay="250" data-close-delay="200" popovertarget="sd-controls-profile">@alex</button>
			<div class="popover sd-controls-profile" id="sd-controls-profile" popover="hint" onToggle={(event) => setOpen(event.target.open)}>
				<div class="sd-controls-actions">
					<span class="avatar">AR</span>
					<div class="sd-controls-bio">
						<h3 class="popover-title">Alex Rivera</h3>
						<p class="popover-description">Designs maps and builds puzzle games.</p>
					</div>
				</div>
			</div>
		</div>
	);
}

function InputGroup() {
	const available = 250;
	const [amount, setAmount] = useState("");
	return (
		<div class="form-field sd-controls-field">
			<label class="label" for="sd-controls-amount">Amount</label>
			<div class="sd-controls-group">
				<span aria-hidden="true">$</span>
				<input class="sd-controls-amount" type="number" min={0} max={available} id="sd-controls-amount"
					placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} />
				<span>USD</span>
				<button class="btn" data-size="xs" data-variant="secondary" onClick={() => setAmount(tostring(available))}>Max</button>
			</div>
			<p class="field-description">{`$${available} available`}</p>
		</div>
	);
}

function InputOTP() {
	const [code, setCode] = useState("");
	const [focused, setFocused] = useState(false);
	const field = useRef<TextBox>();
	const edit = (value: string) => {
		const [digits] = value.gsub("%D", "");
		const clean = digits.sub(1, 6);
		// A rejected keystroke leaves React state unchanged. Keep the native text in sync too.
		if (field.current !== undefined && value !== clean) field.current.Text = clean;
		setCode(clean);
	};
	return (
		<div class="form-field sd-controls-code">
			<label class="label" for="sd-controls-otp">One-time code</label>
			<div class="sd-controls-slots">
				{[1, 2, 3, 4, 5, 6].map((index) => (
					<span key={index} class="sd-controls-slot" aria-hidden="true"
						data-state={focused && index === math.min(code.size() + 1, 6) ? "active" : undefined}>
						{code.sub(index, index)}
					</span>
				))}
				<input class="sd-controls-entry" id="sd-controls-otp" value={code} aria-describedby="sd-controls-progress"
					onChange={(event) => edit(event.target.value)}
					onFocus={() => {
						field.current = getFocusedTextBox();
						setFocused(true);
					}}
					onBlur={() => {
						field.current = undefined;
						setFocused(false);
					}} />
			</div>
			<p class="field-description" id="sd-controls-progress" role="status">
				{code.size() === 6 ? "Code complete." : "Enter six sample digits."}
			</p>
		</div>
	);
}

function Menubar() {
	const example = "Meet at the trailhead";
	const [note, setNote] = useState(example);
	const [showCount, setShowCount] = useState(false);
	const [active, setActive] = useState<string>();
	const menus: Array<[string, Array<[string, () => void]>]> = [
		["File", [["New note", () => setNote("")], ["Load example", () => setNote(example)]]],
		["Edit", [["Uppercase", () => setNote(note.upper())], ["Lowercase", () => setNote(note.lower())]]],
		["View", [[showCount ? "Hide size" : "Show size", () => setShowCount(!showCount)]]],
	];
	return (
		<div class="demo-stack sd-controls-field">
			<div class="toolbar sd-controls-bar" role="menubar" aria-label="Note">
				{menus.map(([title, actions]) => (
					<Hula.Fragment key={title}>
						<button class="btn" data-variant="ghost" data-size="sm" role="menuitem" aria-haspopup="menu"
							aria-expanded={active === title ? "true" : "false"} data-dropdown-trigger={`sd-controls-${title}`}>{title}</button>
						<div class="dropdown-content sd-controls-menu" id={`sd-controls-${title}`} popover role="menu" aria-label={title}
							onToggle={(event) => setActive(event.target.open ? title : undefined)}>
							{actions.map(([label, run]) => (
								<button key={label} role="menuitem" class="dropdown-item" onClick={run}>{label}</button>
							))}
						</div>
					</Hula.Fragment>
				))}
			</div>
			<input class="input" aria-label="Note" value={note} placeholder="Write a note..." onChange={(event) => setNote(event.target.value)} />
			{showCount ? <p class="field-description">{`${note.size()} bytes`}</p> : undefined}
		</div>
	);
}

function NativeSelect() {
	const [delivery, setDelivery] = useState("Standard");
	return (
		<div class="form-field sd-controls-field">
			<label class="label" for="sd-controls-delivery">Delivery</label>
			<select class="select" id="sd-controls-delivery" value={delivery} onChange={(event) => setDelivery(event.target.value)}>
				<option value="Standard">Standard</option>
				<option value="Express">Express</option>
				<option value="Pickup">Pickup</option>
			</select>
			<p class="field-description" role="status">
				{delivery === "Pickup" ? "Ready today." : delivery === "Express" ? "Arrives tomorrow." : "Arrives in 3 to 5 days."}
			</p>
		</div>
	);
}

export const demos: Array<[string, string, () => React.Element]> = [
	["data-table", "Filter payments by name and sort them by total.", DataTable],
	["drawer", "A panel that opens from the bottom to edit a setting.", Drawer],
	["field", "A label, input and validation message in one group.", Field],
	["hover-card", "Hover over a handle or tap it to preview a profile.", HoverCard],
	["input-group", "Text and an action share the input’s border.", InputGroup],
	["input-otp", "Type or paste a one-time code into six slots.", InputOTP],
	["menubar", "A row of menus with commands for the current note.", Menubar],
	["native-select", "Choose one option using Hula’s built-in select control.", NativeSelect],
];
