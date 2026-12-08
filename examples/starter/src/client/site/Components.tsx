// Every shadcn-html component, live. The markup is shadcn-html's own (see each component's docs); Hula runs the
// scripts those components ship with, so tabs, menus, dialogs and the rest work without code here.
import React, { memo, useState } from "@rbxts/react";
import { Hula } from "@hula/core";
import { Calendar } from "../ui/calendar";
import { Carousel } from "../ui/carousel";
import { Combobox } from "../ui/combobox";
import { CommandDialog } from "../ui/command";
import { DatePicker } from "../ui/date-picker";
import { toast } from "../ui/toast";

// A real Roblox thumbnail (the Roblox account), so images and avatars have something to show.
const PHOTO = "rbxthumb://type=AvatarHeadShot&id=1&w=150&h=150";

function Accordion() {
	const item = (title: string, body: string, open = false) => (
		<details class="accordion-item" open={open}>
			<summary class="accordion-trigger">
				<span>{title}</span>
				<span class="accordion-chevron">▼</span>
			</summary>
			<div class="accordion-content">
				<p>{body}</p>
			</div>
		</details>
	);
	return (
		<div class="accordion" data-type="single" data-collapsible style="width: 100%; max-width: 28rem">
			{item("Is it accessible?", "Yes. It is built on details and summary.", true)}
			{item("Is it styled?", "Yes. It comes with styles that match the other components.")}
			{item("Is it animated?", "The chevron turns as an item opens.")}
		</div>
	);
}

function Alerts() {
	return (
		<div class="demo-stack">
			<div class="alert" role="alert">
				<div class="alert-content">
					<h5 class="alert-title">Heads up!</h5>
					<p class="alert-description">You can add components using the CLI.</p>
				</div>
			</div>
			<div class="alert" data-variant="destructive" role="alert">
				<div class="alert-content">
					<h5 class="alert-title">Error</h5>
					<p class="alert-description">Your session has expired. Please log in again.</p>
				</div>
			</div>
		</div>
	);
}

function AlertDialog() {
	return (
		<>
			<button class="btn" data-variant="outline" data-alert-dialog-trigger="demo-alert-dialog">
				Delete account
			</button>
			<dialog id="demo-alert-dialog" class="alert-dialog" role="alertdialog">
				<div class="alert-dialog-content">
					<div class="alert-dialog-header">
						<h2 class="alert-dialog-title">Are you absolutely sure?</h2>
						<p class="alert-dialog-description">This action cannot be undone. This will permanently delete your account.</p>
					</div>
					<div class="alert-dialog-footer">
						<button class="btn" data-variant="outline" data-alert-dialog-close>
							Cancel
						</button>
						<button class="btn" data-variant="destructive" data-alert-dialog-close onClick={() => toast.error("Account deleted")}>
							Delete
						</button>
					</div>
				</div>
			</dialog>
		</>
	);
}

function Avatars() {
	return (
		<div class="demo-row">
			<span class="avatar">
				<img class="avatar-image" src={PHOTO} alt="Roblox" />
				<span class="avatar-fallback">RB</span>
			</span>
			<span class="avatar">
				<span class="avatar-fallback">CN</span>
			</span>
			<span class="avatar">
				<img class="avatar-image" src={PHOTO} alt="Roblox" />
				<span class="avatar-fallback">RB</span>
				<span class="avatar-badge" />
			</span>
			<div class="avatar-group">
				{["A", "B", "C"].map((letter) => (
					<span key={letter} class="avatar">
						<span class="avatar-fallback">{letter}</span>
					</span>
				))}
			</div>
		</div>
	);
}

function Badges() {
	return (
		<div class="demo-row">
			<span class="badge" data-variant="default">
				Badge
			</span>
			<span class="badge" data-variant="secondary">
				Secondary
			</span>
			<span class="badge" data-variant="outline">
				Outline
			</span>
		</div>
	);
}

function Breadcrumb() {
	return (
		<nav class="breadcrumb" aria-label="Breadcrumb">
			<ol class="breadcrumb-list">
				<li class="breadcrumb-item">
					<a class="breadcrumb-link">Home</a>
				</li>
				<li class="breadcrumb-separator" aria-hidden="true">
					/
				</li>
				<li class="breadcrumb-item">
					<a class="breadcrumb-link">Components</a>
				</li>
				<li class="breadcrumb-separator" aria-hidden="true">
					/
				</li>
				<li class="breadcrumb-item">
					<span class="breadcrumb-page" aria-current="page">
						Breadcrumb
					</span>
				</li>
			</ol>
		</nav>
	);
}

function Buttons() {
	return (
		<div class="demo-stack">
			<div class="demo-row">
				{["default", "secondary", "outline", "ghost", "destructive", "link"].map((variant) => (
					<button key={variant} class="btn" data-variant={variant} onClick={() => toast(`Clicked ${variant}`)}>
						{variant.sub(1, 1).upper() + variant.sub(2)}
					</button>
				))}
			</div>
			<div class="demo-row">
				{["xs", "sm", "default", "lg"].map((size) => (
					<button key={size} class="btn" data-size={size === "default" ? undefined : size}>
						{size === "default" ? "Default" : size}
					</button>
				))}
				<button class="btn" disabled>
					Disabled
				</button>
			</div>
		</div>
	);
}

function ButtonGroup() {
	return (
		<div class="btn-group" role="group" aria-label="Actions">
			<button class="btn" data-variant="outline">
				Save
			</button>
			<button class="btn" data-variant="outline">
				Edit
			</button>
			<button class="btn" data-variant="outline">
				Delete
			</button>
		</div>
	);
}

function CalendarDemo() {
	const [day, setDay] = useState<string>();
	return (
		<div class="demo-stack">
			<Calendar value={day} onChange={setDay} />
			<p class="muted">{day !== undefined ? `Picked ${day}` : "Pick a day."}</p>
		</div>
	);
}

function Card() {
	return (
		<div class="card" style="width: 22rem">
			<div class="card-header">
				<h3 class="card-title">Create project</h3>
				<p class="card-description">Deploy your new project in one click.</p>
			</div>
			<div class="card-content">
				<div class="form-field">
					<label class="label" for="card-name">
						Name
					</label>
					<input class="input" id="card-name" placeholder="Name of your project" />
				</div>
			</div>
			<div class="card-footer">
				<button class="btn" data-variant="outline">
					Cancel
				</button>
				<button class="btn" onClick={() => toast.success("Project created")}>
					Deploy
				</button>
			</div>
		</div>
	);
}

function CarouselDemo() {
	const slide = (n: number) => (
		<div class="card" style="display: flex; height: 10rem; align-items: center; justify-content: center">
			<span style="font-size: 2rem; font-weight: 600">{tostring(n)}</span>
		</div>
	);
	return (
		<div style="width: 20rem">
			<Carousel label="Numbers" indicator="dots" slides={[slide(1), slide(2), slide(3), slide(4), slide(5)]} />
		</div>
	);
}

function Checkboxes() {
	return (
		<div class="demo-stack">
			<div class="demo-row">
				<input class="checkbox" type="checkbox" id="demo-terms" />
				<label class="label" for="demo-terms" style="margin: 0">
					Accept terms and conditions
				</label>
			</div>
			<div class="demo-row">
				<input class="checkbox" type="checkbox" id="demo-checked" defaultChecked />
				<label class="label" for="demo-checked" style="margin: 0">
					Checked by default
				</label>
			</div>
			<div class="demo-row">
				<input class="checkbox" type="checkbox" id="demo-off" disabled />
				<label class="label" for="demo-off" style="margin: 0">
					Disabled
				</label>
			</div>
		</div>
	);
}

function Collapsible() {
	return (
		<details class="collapsible" style="width: 20rem">
			<summary class="collapsible-trigger">
				<span>3 repositories starred</span>
				<span class="collapsible-chevron">▼</span>
			</summary>
			<div class="collapsible-content">
				<p>roblox-ts/roblox-ts</p>
				<p>rojo-rbx/rojo</p>
				<p>codylindley/shadcn-html</p>
			</div>
		</details>
	);
}

function ComboboxDemo() {
	return (
		<Combobox
			label="Framework"
			width="14rem"
			placeholder="Select framework..."
			items={[
				{ value: "react", label: "React" },
				{ value: "vue", label: "Vue" },
				{ value: "svelte", label: "Svelte" },
				{ value: "solid", label: "Solid" },
				{ value: "angular", label: "Angular", disabled: true },
			]}
			onChange={(v) => toast(`Picked ${v}`)}
		/>
	);
}

function CommandDemo() {
	return (
		<div class="demo-stack">
			<button class="btn" data-variant="outline" command="show-modal" commandfor="demo-command">
				Open command menu
			</button>
			<p class="muted">Or press Ctrl+K.</p>
			<CommandDialog
				id="demo-command"
				items={[
					{ label: "Calendar", group: "Suggestions", onSelect: () => toast("Calendar") },
					{ label: "Search emoji", group: "Suggestions", onSelect: () => toast("Search emoji") },
					{ label: "Calculator", group: "Suggestions", disabled: true },
					{ label: "Profile", group: "Settings", shortcut: "Ctrl+P", onSelect: () => toast("Profile") },
					{ label: "Billing", group: "Settings", shortcut: "Ctrl+B", onSelect: () => toast("Billing") },
					{ label: "Settings", group: "Settings", shortcut: "Ctrl+S", onSelect: () => toast("Settings") },
				]}
			/>
		</div>
	);
}

function ContextMenu() {
	return (
		<>
			<div class="context-menu-trigger" data-context-menu="demo-context">
				Right click here
			</div>
			<div class="context-menu" id="demo-context" popover>
				{["Back", "Forward", "Reload"].map((label) => (
					<button key={label} class="context-menu-item" role="menuitem" onClick={() => toast(label)}>
						{label}
					</button>
				))}
			</div>
		</>
	);
}

function DatePickerDemo() {
	return (
		<div style="width: 16rem">
			<DatePicker onChange={(d) => toast(`Date set to ${d}`)} />
		</div>
	);
}

function Dialog() {
	return (
		<>
			<button class="btn" data-dialog-trigger="demo-dialog">
				Edit profile
			</button>
			<dialog id="demo-dialog" class="dialog" role="dialog">
				<div class="dialog-content">
					<div class="dialog-header">
						<h2 class="dialog-title">Edit profile</h2>
						<p class="dialog-description">Make changes to your profile here. Click save when you are done.</p>
					</div>
					<div class="dialog-body form">
						<div class="form-field">
							<label class="label" for="dialog-name">
								Name
							</label>
							<input class="input" id="dialog-name" defaultValue="Pedro Duarte" />
						</div>
						<div class="form-field">
							<label class="label" for="dialog-user">
								Username
							</label>
							<input class="input" id="dialog-user" defaultValue="@peduarte" />
						</div>
					</div>
					<div class="dialog-footer">
						<button class="btn" data-variant="outline" data-dialog-close>
							Cancel
						</button>
						<button class="btn" data-dialog-close onClick={() => toast.success("Profile saved")}>
							Save changes
						</button>
					</div>
				</div>
			</dialog>
		</>
	);
}

function Dropdown() {
	return (
		<>
			<button class="btn" data-variant="outline" data-dropdown-trigger="demo-menu">
				Options ▼
			</button>
			<div id="demo-menu" role="menu" popover class="dropdown-content">
				<div class="dropdown-label">My account</div>
				<div role="group">
					<button role="menuitem" class="dropdown-item" onClick={() => toast("Profile")}>
						Profile
					</button>
					<button role="menuitem" class="dropdown-item" onClick={() => toast("Settings")}>
						Settings
					</button>
				</div>
				<div class="dropdown-separator" role="separator" />
				<div role="group">
					<button role="menuitemcheckbox" class="dropdown-item dropdown-check" aria-checked="true">
						Show status bar
					</button>
					<button role="menuitemcheckbox" class="dropdown-item dropdown-check" aria-checked="false">
						Show activity bar
					</button>
				</div>
				<div class="dropdown-separator" role="separator" />
				<div role="group">
					<button role="menuitem" class="dropdown-item" onClick={() => toast("Exported")}>
						Export
						<span class="dropdown-shortcut">Ctrl+E</span>
					</button>
					<button role="menuitem" class="dropdown-item" data-variant="destructive" onClick={() => toast.error("Deleted")}>
						Delete
					</button>
				</div>
			</div>
		</>
	);
}

function Form() {
	return (
		<div class="form" style="width: 22rem">
			<div class="form-field">
				<label class="label" for="form-name">
					Name
				</label>
				<input class="input" id="form-name" />
				<p class="field-description">Your full name.</p>
			</div>
			<div class="form-field">
				<label class="label" for="form-email">
					Email
				</label>
				<input class="input" type="email" id="form-email" placeholder="you@example.com" />
			</div>
			<div class="form-actions">
				<button class="btn" onClick={() => toast.success("Submitted")}>
					Submit
				</button>
				<button class="btn" data-variant="outline">
					Reset
				</button>
			</div>
		</div>
	);
}

function Image() {
	return (
		<figure class="image" data-radius="md" style="width: 10rem">
			<img src={PHOTO} alt="Roblox" />
			<figcaption class="image-caption">A Roblox headshot</figcaption>
		</figure>
	);
}

function Inputs() {
	return (
		<div class="demo-stack" style="width: 20rem">
			<label class="label" for="demo-email">
				Email
			</label>
			<input class="input" type="email" id="demo-email" placeholder="you@example.com" />
			<input class="input" placeholder="Disabled" disabled />
			<input class="input" placeholder="Invalid" aria-invalid="true" />
		</div>
	);
}

function Labels() {
	return (
		<div class="demo-stack">
			<label class="label" for="demo-labelled">
				Your email address
			</label>
			<input class="input" id="demo-labelled" style="width: 20rem" />
		</div>
	);
}

function NavigationMenu() {
	return (
		<nav class="nav-menu" aria-label="Main">
			<ul class="nav-menu-list">
				<li class="nav-menu-item">
					<a class="nav-menu-link">Home</a>
				</li>
				<li class="nav-menu-item">
					<button class="nav-menu-trigger" popovertarget="demo-nav-products">
						Products ▼
					</button>
					<div class="nav-menu-content" id="demo-nav-products" popover>
						<a class="nav-menu-content-link">
							<strong>Analytics</strong>
							<p>View your dashboard</p>
						</a>
						<a class="nav-menu-content-link">
							<strong>Reports</strong>
							<p>Generate custom reports</p>
						</a>
					</div>
				</li>
				<li class="nav-menu-item">
					<a class="nav-menu-link">Docs</a>
				</li>
			</ul>
		</nav>
	);
}

function NumberInput() {
	return (
		<div class="demo-stack" style="align-items: flex-start">
			<label class="label" for="demo-quantity">
				Quantity
			</label>
			<div class="number-input">
				<button data-action="decrement" aria-label="Decrease">
					−
				</button>
				<input type="number" id="demo-quantity" min={0} max={10} step={1} defaultValue={1} />
				<button data-action="increment" aria-label="Increase">
					+
				</button>
			</div>
		</div>
	);
}

function Pagination() {
	const [page, setPage] = useState(2);
	return (
		<nav class="pagination" aria-label="Pagination">
			<ul class="pagination-list">
				<li>
					<a class="pagination-prev" onClick={() => setPage(math.max(1, page - 1))}>
						‹ Previous
					</a>
				</li>
				{[1, 2, 3].map((n) => (
					<li key={`p${n}`}>
						<a
							class={n === page ? "pagination-link pagination-active" : "pagination-link"}
							aria-current={n === page ? "page" : undefined}
							onClick={() => setPage(n)}
						>
							{tostring(n)}
						</a>
					</li>
				))}
				<li>
					<span class="pagination-ellipsis" aria-hidden="true">
						…
					</span>
				</li>
				<li>
					<a class="pagination-next" onClick={() => setPage(math.min(3, page + 1))}>
						Next ›
					</a>
				</li>
			</ul>
		</nav>
	);
}

function Popover() {
	return (
		<>
			<button class="btn" data-variant="outline" popovertarget="demo-popover">
				Open popover
			</button>
			<div class="popover" id="demo-popover" popover>
				<div class="popover-header">
					<p class="popover-title">Dimensions</p>
					<p class="popover-description">Set the dimensions for the layer.</p>
				</div>
				<div class="popover-content form">
					<div class="form-field">
						<label class="label" for="pop-width">
							Width
						</label>
						<input class="input" id="pop-width" defaultValue="100%" />
					</div>
					<div class="form-field">
						<label class="label" for="pop-height">
							Height
						</label>
						<input class="input" id="pop-height" defaultValue="25px" />
					</div>
				</div>
			</div>
		</>
	);
}

function Progress() {
	const [value, setValue] = useState(33);
	return (
		<div class="demo-stack" style="width: 20rem">
			<progress class="progress" value={value} max={100} />
			<div class="demo-row">
				<button class="btn" data-variant="outline" data-size="sm" onClick={() => setValue(math.max(0, value - 10))}>
					−10
				</button>
				<button class="btn" data-variant="outline" data-size="sm" onClick={() => setValue(math.min(100, value + 10))}>
					+10
				</button>
				<span class="muted">{`${value}%`}</span>
			</div>
		</div>
	);
}

function Radios() {
	return (
		<fieldset class="radio-group">
			<legend class="label">Choose a plan</legend>
			{[
				["free", "Free"],
				["pro", "Pro"],
				["enterprise", "Enterprise"],
			].map(([value, label]) => (
				<div key={value} class="radio-item">
					<input class="radio" type="radio" name="demo-plan" id={`plan-${value}`} value={value} defaultChecked={value === "free"} />
					<label for={`plan-${value}`}>{label}</label>
				</div>
			))}
		</fieldset>
	);
}

function ScrollArea() {
	const tags: string[] = [];
	for (let i = 50; i >= 1; i--) tags.push(`v1.2.0-beta.${i}`);
	return (
		<div class="scroll-area" style="height: 12rem; width: 12rem">
			<div style="padding: 1rem">
				<p class="large" style="margin-bottom: 0.5rem">
					Tags
				</p>
				{tags.map((tag) => (
					<p key={tag} class="small" style="padding: 0.25rem 0">
						{tag}
					</p>
				))}
			</div>
		</div>
	);
}

function Select() {
	return (
		<div class="demo-stack" style="width: 14rem">
			<label class="label" for="demo-fruit">
				Fruit
			</label>
			<select class="select" id="demo-fruit" onChange={(e) => toast(`Picked ${e.target.value}`)}>
				<option value="apple">Apple</option>
				<option value="banana">Banana</option>
				<option value="cherry">Cherry</option>
			</select>
		</div>
	);
}

function Separator() {
	return (
		<div style="width: 20rem">
			<p class="large">Radix Primitives</p>
			<p class="muted">An open-source UI component library.</p>
			<div class="separator" role="separator" style="margin: 1rem 0" />
			<div class="demo-row" style="height: 1.25rem">
				<span>Blog</span>
				<div class="separator" data-orientation="vertical" role="separator" />
				<span>Docs</span>
				<div class="separator" data-orientation="vertical" role="separator" />
				<span>Source</span>
			</div>
		</div>
	);
}

function Sheet() {
	return (
		<div class="demo-row">
			{["right", "left", "top", "bottom"].map((side) => (
				<Hula.Fragment key={side}>
					<button class="btn" data-variant="outline" data-sheet-trigger={`demo-sheet-${side}`}>
						{side.sub(1, 1).upper() + side.sub(2)}
					</button>
					<dialog id={`demo-sheet-${side}`} class="sheet" data-side={side} role="dialog">
						<div class="sheet-content">
							<div class="sheet-header">
								<h2 class="sheet-title">Edit profile</h2>
								<p class="sheet-description">Make changes to your profile here.</p>
							</div>
							<div class="sheet-body form">
								<div class="form-field">
									<label class="label" for={`sheet-name-${side}`}>
										Name
									</label>
									<input class="input" id={`sheet-name-${side}`} defaultValue="Pedro Duarte" />
								</div>
							</div>
							<div class="sheet-footer">
								<button class="btn" data-sheet-close>
									Save changes
								</button>
							</div>
						</div>
					</dialog>
				</Hula.Fragment>
			))}
		</div>
	);
}

function Skeleton() {
	return (
		<div class="demo-row">
			<div class="skeleton skeleton-round" style="width: 3rem; height: 3rem" />
			<div class="demo-stack">
				<div class="skeleton" style="width: 15rem; height: 1rem" />
				<div class="skeleton" style="width: 12rem; height: 1rem" />
			</div>
		</div>
	);
}

function Slider() {
	const [value, setValue] = useState(50);
	return (
		<div class="demo-stack" style="width: 20rem">
			<input class="slider" type="range" min={0} max={100} value={value} onChange={(e) => setValue(tonumber(e.target.value) ?? 0)} />
			<span class="muted">{`Value ${value}`}</span>
		</div>
	);
}

function Spinner() {
	return (
		<div class="demo-row">
			<svg class="spinner" data-size="sm" data-icon="spinner" role="status" aria-label="Loading" />
			<svg class="spinner" data-icon="spinner" role="status" aria-label="Loading" />
			<svg class="spinner" data-size="lg" data-icon="spinner" role="status" aria-label="Loading" />
		</div>
	);
}

function Statistic() {
	return (
		<div class="demo-row" style="align-items: flex-start">
			<div class="statistic">
				<p class="statistic-title">Total revenue</p>
				<p class="statistic-value">$45,231.89</p>
				<p class="statistic-description">
					<span class="statistic-trend" data-trend="up">
						+20.1%
					</span>{" "}
					from last month
				</p>
			</div>
			<div class="statistic">
				<p class="statistic-title">Churn</p>
				<p class="statistic-value">2.4%</p>
				<p class="statistic-description">
					<span class="statistic-trend" data-trend="down">
						-0.3%
					</span>{" "}
					from last month
				</p>
			</div>
		</div>
	);
}

function Steps() {
	const [current, setCurrent] = useState(2);
	const steps = [
		["Account", "Create credentials"],
		["Profile", "Personal details"],
		["Complete", "Review and confirm"],
	];
	return (
		<div class="demo-stack">
			<ol class="steps">
				{steps.map(([title, description], i) => {
					const n = i + 1;
					return (
						<li key={title} class="step" data-status={n < current ? "complete" : n === current ? "current" : undefined}>
							<div class="step-indicator">{n < current ? "√" : tostring(n)}</div>
							<div class="step-content">
								<p class="step-title">{title}</p>
								<p class="step-description">{description}</p>
							</div>
						</li>
					);
				})}
			</ol>
			<div class="demo-row">
				<button class="btn" data-variant="outline" data-size="sm" onClick={() => setCurrent(math.max(1, current - 1))}>
					Back
				</button>
				<button class="btn" data-size="sm" onClick={() => setCurrent(math.min(4, current + 1))}>
					Next
				</button>
			</div>
		</div>
	);
}

function Switches() {
	return (
		<div class="demo-stack">
			<div class="switch-item demo-row">
				<input class="switch" type="checkbox" role="switch" id="demo-airplane" />
				<label for="demo-airplane">Airplane mode</label>
			</div>
			<div class="switch-item demo-row">
				<input class="switch" type="checkbox" role="switch" id="demo-wifi" defaultChecked />
				<label for="demo-wifi">Wi-Fi</label>
			</div>
		</div>
	);
}

function Table() {
	const rows = [
		["INV001", "Paid", "Credit card", "$250.00"],
		["INV002", "Pending", "PayPal", "$150.00"],
		["INV003", "Unpaid", "Bank transfer", "$350.00"],
	];
	return (
		<div class="table-container" style="width: 32rem">
			<table class="table">
				<thead>
					<tr class="table-row">
						<th class="table-head">Invoice</th>
						<th class="table-head">Status</th>
						<th class="table-head">Method</th>
						<th class="table-head" style="text-align: right">
							Amount
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row[0]} class="table-row">
							{row.map((cell, i) => (
								<td key={`${row[0]}-${i}`} class="table-cell" style={i === 3 ? "text-align: right" : undefined}>
									{cell}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function Tabs() {
	return (
		<div class="tabs" style="width: 24rem">
			<div class="tab-list" role="tablist" aria-label="Account settings">
				<button class="tab-trigger" role="tab" aria-selected="true" aria-controls="demo-panel-account" id="demo-tab-account">
					Account
				</button>
				<button class="tab-trigger" role="tab" aria-selected="false" aria-controls="demo-panel-password" id="demo-tab-password">
					Password
				</button>
			</div>
			<div class="tab-content" role="tabpanel" id="demo-panel-account">
				<p class="muted">Make changes to your account here.</p>
			</div>
			<div class="tab-content" role="tabpanel" id="demo-panel-password" hidden>
				<p class="muted">Change your password here.</p>
			</div>
		</div>
	);
}

function Textarea() {
	return <textarea class="textarea" placeholder="Type your message here." style="width: 22rem" />;
}

function Timeline() {
	return (
		<ol class="timeline">
			<li class="timeline-item">
				<div class="timeline-dot" />
				<div class="timeline-content">
					<p class="timeline-title">Project started</p>
					<p class="timeline-description">The first commit went in.</p>
					<time class="timeline-time">January 2024</time>
				</div>
			</li>
			<li class="timeline-item">
				<div class="timeline-dot" data-variant="active" />
				<div class="timeline-content">
					<p class="timeline-title">Beta</p>
					<p class="timeline-description">This is the current step.</p>
					<time class="timeline-time">March 2024</time>
				</div>
			</li>
		</ol>
	);
}

function ToastDemo() {
	return (
		<div class="demo-row">
			<button class="btn" data-variant="outline" onClick={() => toast({ title: "Event created", description: "Sunday, December 3 at 9:00 AM" })}>
				Default
			</button>
			<button class="btn" data-variant="outline" onClick={() => toast.success("Saved")}>
				Success
			</button>
			<button class="btn" data-variant="outline" onClick={() => toast.warning("Storage almost full")}>
				Warning
			</button>
			<button class="btn" data-variant="outline" onClick={() => toast.error({ title: "Upload failed", action: { label: "Retry" } })}>
				Error with action
			</button>
		</div>
	);
}

function Toggles() {
	return (
		<div class="demo-row">
			<button class="toggle" aria-pressed="false" aria-label="Bold">
				B
			</button>
			<button class="toggle" data-variant="outline" aria-pressed="true" aria-label="Italic">
				I
			</button>
			<button class="toggle" aria-pressed="false" disabled>
				Disabled
			</button>
		</div>
	);
}

function ToggleGroup() {
	return (
		<div class="demo-stack">
			<div class="toggle-group" role="group" aria-label="Text alignment" data-type="single" data-variant="outline">
				<button class="toggle" aria-pressed="true">
					Left
				</button>
				<button class="toggle" aria-pressed="false">
					Center
				</button>
				<button class="toggle" aria-pressed="false">
					Right
				</button>
			</div>
			<div class="toggle-group" role="group" aria-label="Text style" data-type="multiple">
				<button class="toggle" aria-pressed="false">
					Bold
				</button>
				<button class="toggle" aria-pressed="false">
					Italic
				</button>
				<button class="toggle" aria-pressed="false">
					Underline
				</button>
			</div>
		</div>
	);
}

function Toolbar() {
	return (
		<div class="toolbar" role="toolbar" aria-label="Formatting" aria-orientation="horizontal">
			<div class="toggle-group" role="group" aria-label="Text style" data-type="multiple">
				<button class="toggle" aria-pressed="false">
					B
				</button>
				<button class="toggle" aria-pressed="false">
					I
				</button>
			</div>
			<div class="separator" data-orientation="vertical" role="separator" />
			<div class="toggle-group" role="group" aria-label="Alignment" data-type="single">
				<button class="toggle" aria-pressed="true">
					Left
				</button>
				<button class="toggle" aria-pressed="false">
					Right
				</button>
			</div>
			<div class="separator" data-orientation="vertical" role="separator" />
			<button class="btn" data-variant="link">
				Link
			</button>
		</div>
	);
}

function Tooltip() {
	return (
		<div class="demo-row">
			<button class="btn" data-variant="outline" data-tooltip-trigger="demo-tip">
				Hover me
			</button>
			<div class="tooltip" id="demo-tip" popover="hint" role="tooltip">
				Add to library
			</div>
			<button class="btn" data-variant="outline" data-tooltip-trigger="demo-tip-2">
				And me
			</button>
			<div class="tooltip" id="demo-tip-2" popover="hint" role="tooltip" data-side="right">
				Opens at once while another was just open
			</div>
		</div>
	);
}

function TreeView() {
	const leaf = (name: string) => (
		<li class="tree-item" role="treeitem">
			<span class="tree-leaf">
				<span>{title(name)}</span>
			</span>
		</li>
	);
	return (
		<ul class="tree" role="tree" aria-label="File explorer">
			<li class="tree-item" role="treeitem" aria-expanded="true">
				<details class="tree-branch" open>
					<summary class="tree-branch-trigger">
						<span>src</span>
					</summary>
					<ul class="tree-group" role="group">
						{leaf("index.ts")}
						<li class="tree-item" role="treeitem" aria-expanded="false">
							<details class="tree-branch">
								<summary class="tree-branch-trigger">
									<span>components</span>
								</summary>
								<ul class="tree-group" role="group">
									{leaf("button.tsx")}
									{leaf("card.tsx")}
								</ul>
							</details>
						</li>
					</ul>
				</details>
			</li>
			{leaf("package.json")}
		</ul>
	);
}

function Typography() {
	return (
		<div class="demo-stack" style="width: 34rem">
			<h1 class="h1">The Joke Tax Chronicles</h1>
			<p class="lead">A modal dialog that interrupts the user with important content.</p>
			<h2 class="h2">The King's Plan</h2>
			<p class="p">The king thought long and hard, and finally came up with a brilliant plan.</p>
			<blockquote class="blockquote">"After all," he said, "everyone enjoys a good joke."</blockquote>
			<p class="p">
				Run <code class="code">hula add --all</code> to install every component.
			</p>
			<p class="small">Email address</p>
		</div>
	);
}

/** [name, description, demo]. Names match `hula add <name>`. */
const DEMOS: Array<[string, string, () => React.Element]> = [
	["accordion", "Stacked headings that each reveal a section. data-type=single keeps one open.", Accordion],
	["alert", "A callout for important information.", Alerts],
	["alert-dialog", "A modal that asks for confirmation. Escape and the backdrop do not close it.", AlertDialog],
	["avatar", "An image with a fallback for the user.", Avatars],
	["badge", "A small label.", Badges],
	["breadcrumb", "The path to the current page.", Breadcrumb],
	["button", "Variants and sizes.", Buttons],
	["button-group", "Buttons joined into one control.", ButtonGroup],
	["calendar", "A month grid to pick a day. React component in src/client/ui/calendar.tsx.", CalendarDemo],
	["card", "Header, content and footer in one container.", Card],
	["carousel", "One slide at a time. React component in src/client/ui/carousel.tsx.", CarouselDemo],
	["checkbox", "A box that is on or off.", Checkboxes],
	["collapsible", "One section that opens and closes.", Collapsible],
	["combobox", "A button that opens a searchable list. React component in src/client/ui/combobox.tsx.", ComboboxDemo],
	["command", "A command palette in a dialog. React component in src/client/ui/command.tsx.", CommandDemo],
	["context-menu", "A menu at the pointer on right click.", ContextMenu],
	["date-picker", "A date field that opens a calendar. React component in src/client/ui/date-picker.tsx.", DatePickerDemo],
	["dialog", "A modal over the page. The backdrop and Escape close it.", Dialog],
	["dropdown", "A menu from a button, with checkbox items.", Dropdown],
	["form", "Fields with labels, descriptions and actions.", Form],
	["image", "An image with a caption.", Image],
	["input", "A text field, disabled and invalid.", Inputs],
	["label", "A caption for a control.", Labels],
	["navigation-menu", "Links with a dropdown panel.", NavigationMenu],
	["number-input", "A number field with step buttons.", NumberInput],
	["pagination", "Page links.", Pagination],
	["popover", "Floating content anchored to a button.", Popover],
	["progress", "How far along a task is.", Progress],
	["radio", "Pick one of a set.", Radios],
	["scroll-area", "A box that scrolls its content.", ScrollArea],
	["select", "Pick one value from a list.", Select],
	["separator", "A line between content, horizontal or vertical.", Separator],
	["sheet", "A dialog that slides in from an edge.", Sheet],
	["skeleton", "A placeholder while content loads.", Skeleton],
	["slider", "Pick a value in a range.", Slider],
	["spinner", "A loading indicator.", Spinner],
	["statistic", "A number with a title and trend.", Statistic],
	["steps", "Progress through a sequence.", Steps],
	["switch", "A toggle between on and off.", Switches],
	["table", "Rows and columns.", Table],
	["tabs", "Panels shown one at a time.", Tabs],
	["textarea", "A multi-line text field.", Textarea],
	["timeline", "Events in order.", Timeline],
	["toast", "A short message in a corner. React component in src/client/ui/toast.tsx.", ToastDemo],
	["toggle", "A button that stays pressed.", Toggles],
	["toggle-group", "A set of toggles, single or multiple.", ToggleGroup],
	["toolbar", "Groups of controls in a row.", Toolbar],
	["tooltip", "A hint on hover, after a short delay.", Tooltip],
	["tree-view", "Nested folders that open and close.", TreeView],
	["typography", "Headings, paragraphs, quotes and code.", Typography],
];

/** "toggle-group" -> "Toggle Group", as shadcn's docs list them. */
function title(name: string): string {
	return name
		.split("-")
		.map((word) => word.sub(1, 1).upper() + word.sub(2))
		.join(" ");
}

/** Every component, stacked like shadcn's gallery. The sidebar narrows it to one. Memoized: the market tick does not redraw it. */
export const Components = memo(() => {
	const [only, setOnly] = useState<string>();
	const shown = only === undefined ? DEMOS : DEMOS.filter(([name]) => name === only);
	const link = (name: string | undefined, label: string) => (
		<a key={name ?? "all"} class="sidebar-link" aria-current={name === only ? "page" : undefined} onClick={() => setOnly(name)}>
			<span>{label}</span>
		</a>
	);
	return (
		<div class="sidebar-layout components-page">
			<aside class="app-sidebar" id="components-sidebar" data-state="expanded">
				<div class="sidebar-header">
					<span class="sidebar-logo-text">Components</span>
				</div>
				<div class="sidebar-content">
					<nav class="sidebar-nav">
						{link(undefined, `All ${DEMOS.size()}`)}
						{DEMOS.map(([name]) => link(name, title(name)))}
					</nav>
				</div>
			</aside>
			<main class="components-main">
				{shown.map(([name, description, Demo]) => (
					<section key={name} class="components-section">
						<div>
							<h2 class="h3">{title(name)}</h2>
							<p class="muted">{description}</p>
						</div>
						<div class="components-preview">
							<Demo />
						</div>
						<pre class="code components-install">{`hula add ${name}`}</pre>
					</section>
				))}
			</main>
		</div>
	);
});
