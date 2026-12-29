// The index order and short usage examples are shared by search, navigation and detail pages.
import type React from "@rbxts/react";
import { DEMOS } from "../site/Components";
import { CommandMenuDemo } from "../Library";
import { demos as controls } from "./controls";
import { demos as display } from "./display";

export interface Entry {
	slug: string;
	title: string;
	description: string;
	Demo: () => React.Element;
	usage: string;
	install?: string;
}

const examples: Array<[string, string, string?]> = [
	["Accordion", '<details class="accordion-item">\n  <summary class="accordion-trigger">Details</summary>\n  <p>More information</p>\n</details>'],
	["Alert", '<div class="alert" role="alert">\n  <p class="alert-description">Saved changes.</p>\n</div>'],
	["Alert Dialog", '<button data-alert-dialog-trigger="confirm">Delete</button>\n<dialog class="alert-dialog" id="confirm">\n  <button command="close" commandfor="confirm">Cancel</button>\n</dialog>'],
	["Aspect Ratio", '<div style="width: 100%; aspect-ratio: 16 / 9">\n  <img src={photo} alt="Landscape" />\n</div>', "image"],
	["Attachment", '<Attachment>\n  <AttachmentContent>\n    <AttachmentTitle>Map.pdf</AttachmentTitle>\n  </AttachmentContent>\n</Attachment>'],
	["Avatar", '<span class="avatar">\n  <span class="avatar-fallback">RB</span>\n</span>'],
	["Badge", '<span class="badge" data-variant="outline">New</span>'],
	["Breadcrumb", '<nav class="breadcrumb" aria-label="Path">\n  <a onClick={goHome}>Home</a>\n</nav>'],
	["Bubble", '<Bubble align="end">\n  <BubbleContent>On my way.</BubbleContent>\n</Bubble>'],
	["Button", '<button class="btn" onClick={save}>Save</button>'],
	["Button Group", '<div class="btn-group">\n  <button class="btn">Save</button>\n  <button class="btn">Close</button>\n</div>', "button button-group"],
	["Calendar", '<Calendar value={day} onChange={setDay} />'],
	["Card", '<div class="card">\n  <div class="card-header">\n    <h3 class="card-title">New project</h3>\n  </div>\n</div>'],
	["Carousel", '<Carousel>\n  <CarouselContent>\n    <CarouselItem><span>One</span></CarouselItem>\n    <CarouselItem><span>Two</span></CarouselItem>\n  </CarouselContent>\n  <CarouselPrevious />\n  <CarouselNext />\n</Carousel>'],
	["Chart", '<ChartContainer config={config}>\n  <BarChart data={data}>\n    <XAxis dataKey="month" />\n    <Bar dataKey="visits" />\n  </BarChart>\n</ChartContainer>'],
	["Checkbox", '<input class="checkbox" type="checkbox" defaultChecked />'],
	["Code Block", '<CodeBlock>\n  <CodeBlockContent lineNumbers>{source}</CodeBlockContent>\n</CodeBlock>'],
	["Collapsible", '<details class="collapsible">\n  <summary>More</summary>\n  <p>Extra settings</p>\n</details>'],
	["Combobox", '<Combobox label="Plan" items={plans} onChange={setPlan} />'],
	["Command", '<Command>\n  <CommandInput />\n  <CommandList>\n    <CommandItem onSelect={save}>Save</CommandItem>\n  </CommandList>\n</Command>'],
	["Context Menu", '<ContextMenu>\n  <ContextMenuTrigger>Options</ContextMenuTrigger>\n  <ContextMenuContent>\n    <ContextMenuItem onSelect={save}>Save</ContextMenuItem>\n  </ContextMenuContent>\n</ContextMenu>'],
	["Data Table", '<input class="input" onChange={e => setFilter(e.target.value)} />\n<table class="table"><tbody>{filteredRows}</tbody></table>', "table input"],
	["Date Picker", '<DatePicker onChange={setDate} />', "date-picker calendar"],
	["Dialog", '<button data-dialog-trigger="settings">Settings</button>\n<dialog id="settings" class="dialog">\n  <p>Account settings</p>\n</dialog>'],
	["Direction", '<div style={rtl ? "text-align: right" : "text-align: left"}>\n  {items}\n</div>', ""],
	["Drawer", '<button data-sheet-trigger="drawer">Open</button>\n<dialog class="sheet" data-side="bottom" id="drawer">\n  {content}\n</dialog>', "sheet"],
	["Dropdown Menu", '<button data-dropdown-trigger="menu">Menu</button>\n<div id="menu" role="menu" popover class="dropdown-content">\n  {actions}\n</div>', "dropdown"],
	["Empty", '<div class="card">\n  <p>No projects yet.</p>\n  <button class="btn" onClick={create}>Create project</button>\n</div>', "card"],
	["Field", '<label class="label" for="email">Email</label>\n<input class="input" id="email" type="email" />', "form label input"],
	["Hover Card", '<button data-tooltip-trigger="profile">Profile</button>\n<div id="profile" class="tooltip" popover="hint">{bio}</div>', "tooltip"],
	["Input", '<input class="input" placeholder="Search..." />'],
	["Input Group", '<div class="row">\n  <svg data-icon="search" />\n  <input class="input" placeholder="Find" />\n</div>', "input icon"],
	["Input OTP", '<input class="input" value={digits} onChange={onDigits} />', "input"],
	["Item", '<div class="card">\n  <h3 class="card-title">Workspace</h3>\n  <p class="card-description">Shared with your team</p>\n</div>', "card"],
	["Kbd", '<kbd>Ctrl</kbd><kbd>K</kbd>', "typography"],
	["Label", '<label class="label" for="name">Name</label>\n<input id="name" class="input" />', "label input"],
	["Marker", '<Marker variant="separator">\n  <MarkerContent>Today</MarkerContent>\n</Marker>'],
	["Menubar", '<nav class="toolbar">\n  <button data-dropdown-trigger="file">File</button>\n  <div class="dropdown-content" id="file" popover>{actions}</div>\n</nav>', "toolbar dropdown"],
	["Message", '<div class="demo-stack">\n  <span>{sender}</span>\n  <Bubble><BubbleContent>{body}</BubbleContent></Bubble>\n</div>', "bubble"],
	["Message Scroller", '<div class="scroll-area" style="height: 16rem">\n  {messages}\n</div>', "scroll-area bubble"],
	["Native Select", '<select>\n  <option value="one">One</option>\n  <option value="two">Two</option>\n</select>', "select"],
	["Navigation Menu", '<nav class="nav-menu">\n  <button onClick={goHome}>Home</button>\n</nav>'],
	["Pagination", '<nav class="pagination">\n  <button onClick={() => setPage(page + 1)}>Next</button>\n</nav>'],
	["Popover", '<button popovertarget="help">Help</button>\n<div id="help" popover class="popover">{hint}</div>'],
	["Progress", '<progress class="progress" value={33} max={100} />'],
	["Questionnaire", '<Questionnaire items={questions} onSubmit={submit}>\n  <QuestionnaireProgress />\n  {steps}\n  <QuestionnaireActions>\n    <QuestionnaireNext />\n    <QuestionnaireSubmit />\n  </QuestionnaireActions>\n</Questionnaire>'],
	["Radio Group", '<fieldset class="radio-group">\n  <input class="radio" type="radio" name="plan" value="free" />\n  <input class="radio" type="radio" name="plan" value="pro" />\n</fieldset>', "radio"],
	["Resizable", '<ResizablePanelGroup orientation="horizontal">\n  <ResizablePanel>Left</ResizablePanel>\n  <ResizableHandle withHandle />\n  <ResizablePanel>Right</ResizablePanel>\n</ResizablePanelGroup>'],
	["Scroll Area", '<div class="scroll-area" style="height: 12rem">{rows}</div>'],
	["Select", '<select class="select" onChange={onChange}>\n  <option value="apple">Apple</option>\n</select>'],
	["Separator", '<div class="separator" role="separator" />'],
	["Sheet", '<button data-sheet-trigger="info">Info</button>\n<dialog class="sheet" id="info" data-side="right">{content}</dialog>'],
	["Sidebar", '<SidebarProvider breakpoint={480}>\n  <Sidebar collapsible="icon">\n    <SidebarHeader>{teamSwitcher}</SidebarHeader>\n    <SidebarContent>{menu}</SidebarContent>\n    <SidebarFooter>{accountMenu}</SidebarFooter>\n  </Sidebar>\n  <SidebarInset><SidebarTrigger /></SidebarInset>\n</SidebarProvider>'],
	["Skeleton", '<div class="skeleton" style="width: 12rem; height: 1rem" />'],
	["Slider", '<input type="range" class="slider" min={0} max={100} />'],
	["Spinner", '<svg class="spinner" data-icon="spinner" aria-label="Loading" />'],
	["Switch", '<input class="switch" type="checkbox" role="switch" />'],
	["Table", '<table class="table">\n  <tbody><tr><td>{name}</td><td>{total}</td></tr></tbody>\n</table>'],
	["Tabs", '<div class="tabs">\n  <div role="tablist" class="tab-list">{triggers}</div>\n  {panels}\n</div>'],
	["Textarea", '<textarea class="textarea" placeholder="Write a message" />'],
	["Toast", '<button class="btn" onClick={() => toast("Saved")}>Save</button>\n<Toaster />'],
	["Toggle", '<button class="toggle" aria-pressed="false">Bold</button>'],
	["Toggle Group", '<div class="toggle-group" data-type="single">\n  <button class="toggle">Left</button>\n  <button class="toggle">Right</button>\n</div>', "toggle toggle-group"],
	["Tooltip", '<button data-tooltip-trigger="tip">Help</button>\n<div id="tip" class="tooltip" popover="hint">More info</div>'],
	["Trace", '<details>\n  <summary>Read file</summary>\n  <CodeBlock size="sm">\n    <CodeBlockContent>{output}</CodeBlockContent>\n  </CodeBlock>\n</details>', "code-block"],
	["Typography", '<h1 class="h1">Overview</h1>\n<p class="lead">Start with a heading.</p>'],
];

const gallery = [...DEMOS, ...controls, ...display];

export const entries: Entry[] = examples.map(([title, usage, dependencies]) => {
	const slug = title.lower().split(" ").join("-");
	const name = slug === "dropdown-menu" ? "dropdown" : slug === "radio-group" ? "radio" : slug;
	const demo = gallery.find(([key]) => key === name);
	if (!demo) error(`Missing example for ${title}`);
	const parts = dependencies ?? slug;
	// Reserve Ctrl+K for the documentation search rather than mounting a second dialog.
	return {
		slug, title, usage,
		description: slug === "command" ? "Filter grouped actions and choose an item with the arrow keys and Enter." : demo[1],
		Demo: slug === "command" ? CommandMenuDemo : demo[2],
		install: parts === "" ? undefined : `bun run add ${parts}`,
	};
});

export const featured = entries.filter(({ slug }) => slug === "code-block" || slug === "trace");
