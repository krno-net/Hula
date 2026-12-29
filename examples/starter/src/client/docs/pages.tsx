// Index, detail pages and local Hula guides. Only the selected demo mounts.
import { useState } from "@rbxts/react";
import { Hula, useHulaDocument } from "@hula/core";
import { SidebarIcon } from "../SidebarIcon";
import { CodeBlock, CodeBlockContent } from "../ui/code-block";
import { entries, featured, type Entry } from "./catalog";
import type { Route, Navigate } from "./navigation";

const guides = [
	["introduction", "Introduction", "Build Roblox interfaces with TSX and CSS. Open an example to interact with native controls, inspect its markup and find the files you need."],
	["installation", "Installation", "From your Hula project, add the shared theme and a button. Start the development server, connect Rojo and open the Hula preview in Studio.", "bun run add theme button\nbun run dev"],
	["theming", "Theming", "Switch themes with the icon in the header. Change the shared colors in src/shared/styles/theme.css to restyle the controls in your project.", ".panel {\n  background: var(--background);\n  color: var(--foreground);\n}"],
	["cli", "CLI", "Add components by name. The CLI keeps existing files so you can edit your copies. Check which project is running before restarting it.", "bun run add sidebar resizable\nbun run status\nbun run restart\nbun run stop"],
	["skills", "Skills", "Give a coding assistant the target viewport, the controls to use and the states to check. Verify the result with the Studio preview.", "Build a sidebar with a collapsible icon rail.\nCheck the active item and keyboard toggle.\nTry a narrow viewport and both color themes."],
	["registry", "Registry", "The Hula registry pairs component styles with optional TSX files. Composed examples use several primitives. Their pages list the relevant packages.", "bun run add --all"],
	["source", "GitHub", "The original documentation and this native example live in separate repositories. Select an address to copy it.", "https://github.com/shadcn-ui/ui\nhttps://github.com/krno-net/Hula"],
	["changelog", "Changelog", "Code Block and Trace are featured in the latest group. Try a diff with line numbers or expand the steps of a search."],
	["new", "New Components", "Explore the latest additions to the component index."],
	["ai", "AI Elements", "Compose conversations from messages, attachments, tool results and input controls."],
	["blocks", "Blocks", "Explore larger layouts and workflows built from smaller controls."],
];

export function Page({ page, navigate, width }: Route & { width: number }) {
	const index = entries.findIndex((item) => item.slug === page);
	const entry = index >= 0 ? entries[index] : undefined;
	const guide = guides.find(([slug]) => slug === page);
	const title = entry?.title ?? guide?.[1] ?? "Components";
	const description = entry?.description ?? guide?.[2] ??
		"Explore the component library. Select a component to try it, see the code and find its installation command.";
	const previous = index > 0 ? entries[index - 1] : undefined;
	const forward = entries[index + 1];
	const [copy, setCopy] = useState(false);
	const list = page === "new" || page === "changelog" ? featured :
		page === "ai" ? entries.filter((item) => ["attachment", "bubble", "code-block", "marker", "message", "message-scroller", "trace"].includes(item.slug)) :
		page === "blocks" ? entries.filter((item) => ["chart", "sidebar", "questionnaire", "data-table", "resizable", "command"].includes(item.slug)) : entries;
	const columns = width < 768 ? 2 : 3;
	const text = [title, description, entry?.install ?? "", entry?.usage ?? guide?.[3] ?? list.map((item) => item.title).join("\n")].join("\n\n");
	return (
		<main class="sd-scroll" id="docs-main">
			<article class={page === "sidebar" ? "sd-article sd-sidebar-page" : "sd-article"}>
				<div class="sd-intro">
					<div class="sd-row">
						<h1 id="docs-title" class={width < 440 && title.size() > 13 ? "sd-title sd-fill sd-long" : "sd-title sd-fill"}>{title}</h1>
						{width >= 640 && <button class="sd-chip" onClick={() => setCopy(true)}>
							<SidebarIcon name="copy" /><span>Copy Page</span>
						</button>}
						{page !== "components" && <button class="sd-chip sd-arrow" aria-label={previous?.title ?? "Components"}
							onClick={() => navigate(previous?.slug ?? "components")}><svg data-icon="arrow-left" /></button>}
						{forward && <button class="sd-chip sd-arrow" id="docs-next" aria-label={`Next: ${forward.title}`}
							onClick={() => navigate(forward.slug)}><svg data-icon="arrow-right" /></button>}
					</div>
					<p class="sd-description">{description}</p>
				</div>
				{entry ? <Detail entry={entry} /> :
					<>
						{guide?.[3] !== undefined && <textarea class="sd-read" readOnly value={guide[3]} aria-label={title} />}
						{page === "components" && <IndexSection title="New Components" id="docs-featured" list={featured} navigate={navigate} columns={columns} />}
						<IndexSection title={list === entries ? "All Components" : "Examples"} id="docs-all" list={list}
							navigate={navigate} columns={columns} primary />
					</>}
				<footer class="sd-footer">
					<button class="sd-chip" onClick={() => navigate(previous?.slug ?? (page === "components" ? "registry" : "components"))}>
						{previous?.title ?? (page === "components" ? "Directory" : "Components")}
					</button>
					{forward && <button class="sd-chip" onClick={() => navigate(forward.slug)}>{forward.title}</button>}
				</footer>
			</article>
			{copy && <dialog open modal class="dialog" closedby="any" onToggle={e => setCopy(e.target.open)}>
				<div class="dialog-content demo-stack">
					<h2 class="dialog-title">Copy Page</h2>
					<p class="muted">Select the text and use Ctrl+C or Command+C.</p>
					<textarea class="sd-read" readOnly aria-label="Page text" value={text} />
					<button class="btn" onClick={() => setCopy(false)}>Done</button>
				</div>
			</dialog>}
		</main>
	);
}

function IndexSection({ title, id, list, navigate, primary, columns }: {
	title: string; id: string; list: Entry[]; navigate: Navigate; primary?: boolean; columns: number;
}) {
	const rows: Entry[][] = [];
	for (const item of list) {
		if (rows.size() === 0 || rows[rows.size() - 1].size() === columns) rows.push([]);
		rows[rows.size() - 1].push(item);
	}
	return (
		<section class="sd-section" id={id}>
			<h2 class="sd-heading">{title}</h2>
			<div class="sd-grid">
				{rows.map((row) => (
					<div class="sd-index-row" key={row[0].slug}>
						{row.map((item) => (
							<button class="sd-index" key={item.slug} id={primary ? `docs-link-${item.slug}` : undefined}
								onClick={() => navigate(item.slug)}>
								<span>{item.title}</span>
								{primary && featured.includes(item) && <span class="sd-dot" aria-label="New" />}
							</button>
						))}
						{row.size() < columns && <div class="sd-space" style={`flex: ${columns - row.size()}`} />}
					</div>
				))}
			</div>
		</section>
	);
}

function Detail({ entry }: { entry: Entry }) {
	const [code, setCode] = useState(false);
	const jump = useJump();
	const Demo = entry.Demo;
	return (
		<>
			<section class="sd-example" id="docs-example">
				<div class="sd-row">
					<button class="sd-tab" aria-selected={!code ? "true" : "false"} onClick={() => setCode(false)}>Preview</button>
					<button class="sd-tab" id="docs-code" aria-selected={code ? "true" : "false"} onClick={() => setCode(true)}>Code</button>
					{entry.slug === "sidebar" && <button class="sd-tab" onClick={() => jump("docs-install")}>Installation</button>}
				</div>
				{code ? <CodeBlock><CodeBlockContent wrap>{entry.usage}</CodeBlockContent></CodeBlock> :
					entry.slug === "sidebar" ? <Demo /> : <div class="sd-stage"><Demo /></div>}
			</section>
			<section class="sd-section" id="docs-install">
				<h2 class="sd-heading">Installation</h2>
				{entry.install ? <CodeBlock><CodeBlockContent wrap>{entry.install}</CodeBlockContent></CodeBlock>
					: <p>Use the built-in layout properties. No registry files are required.</p>}
				<p class="muted">Use the shared theme and button styles. The Code tab shows the TSX pattern. Supply your own data and event handlers.</p>
			</section>
		</>
	);
}

function useJump() {
	const doc = useHulaDocument();
	return (id: string) => {
		const section = doc?.presence.getTarget(id);
		const scroll = doc?.presence.getTarget("docs-main");
		if (!section || !scroll?.IsA("ScrollingFrame")) return;
		const offset = (section.AbsolutePosition.Y - scroll.AbsolutePosition.Y) / (doc?.scale ?? 1);
		scroll.CanvasPosition = new Vector2(0, math.max(0, scroll.CanvasPosition.Y + offset - 24));
	};
}

export function Contents({ page, navigate }: Route) {
	const jump = useJump();
	const targets = page === "components" ? [["docs-featured", "New Components"], ["docs-all", "All Components"]] :
		entries.some(({ slug }) => slug === page) ? [["docs-example", "Preview"], ["docs-install", "Installation"]] : [["docs-all", "Examples"]];
	return (
		<aside class="sd-toc">
			<span class="sd-caption">On This Page</span>
			{targets.map(([id, title]) => <button id={`jump-${id}`} class="sd-jump" key={id} onClick={() => jump(id)}>{title}</button>)}
			<div class="sd-callout">
				<strong>Build with Hula</strong>
				<p>Use these controls in your Roblox project.</p>
				<button class="btn" data-size="sm" onClick={() => navigate(page === "installation" ? "cli" : "installation")}>
					{page === "installation" ? "CLI commands" : "Get started"}
				</button>
			</div>
		</aside>
	);
}
