// The same routes drive the rails, the mobile menu and the keyboard search dialog.
import { useEffect, useState } from "@rbxts/react";
import { Hula, onInputBegan, useHulaDocument } from "@hula/core";
import { entries } from "./catalog";

export type Navigate = (page: string) => void;
export interface Route { page: string; navigate: Navigate }

const links = [
	["introduction", "Docs"], ["components", "Components"], ["blocks", "Blocks"],
	["chart", "Charts"], ["registry", "Directory"], ["typography", "Typeset"],
];
const sections = [
	["introduction", "Introduction"], ["components", "Components"], ["ai", "AI Elements"],
	["installation", "Installation"], ["theming", "Theming"], ["cli", "CLI"],
	["typography", "Typeset"], ["skills", "Skills"], ["registry", "Registry"], ["changelog", "Changelog"],
];

export function Header(props: Route & {
	compact: boolean; menu: boolean; width: number; toggle: () => void; dark: boolean; theme: () => void; search: () => void;
}) {
	const { page, navigate, compact, width } = props;
	return (
		<header class="sd-header">
			{compact && <button id="docs-menu" class="sd-icon" aria-label="Toggle menu" aria-expanded={props.menu ? "true" : "false"}
				onClick={props.toggle}><svg data-icon={props.menu ? "x" : "menu"} /></button>}
			<button id="docs-home" class="sd-home" aria-label="Components home" onClick={() => navigate("components")}>
				<span class="sd-mark"><span class="sd-slash" /><span class="sd-slash sd-short" /></span>
			</button>
			{!compact && <nav class="sd-links">{links.map(([route, title]) => (
				<button key={route} class="sd-top" aria-current={page === route ? "page" : undefined}
					onClick={() => navigate(route)}>{title}</button>
			))}</nav>}
			<div class="sd-space" />
			<button id="docs-search" aria-label="Search documentation" class={width < 540 ? "sd-icon" : "sd-search"}
				onClick={props.search}>
				<svg data-icon="search" />
				{width >= 540 && <span class="sd-fill">{width >= 1280 ? "Search documentation..." : "Search..."}</span>}
				{width >= 540 && <kbd class="sd-key">Ctrl K</kbd>}
			</button>
			{width >= 760 && <button class="sd-top" aria-label="GitHub source" onClick={() => navigate("source")}>
				<svg data-icon="star" /><span>GitHub</span>
			</button>}
			<span class="sd-divider" />
			<button id="docs-theme" class="sd-icon" aria-label={props.dark ? "Use light theme" : "Use dark theme"}
				onClick={props.theme}><svg data-icon={props.dark ? "moon" : "sun"} /></button>
			<button class="sd-new" onClick={() => navigate("new")}><span>New</span><svg data-icon="plus" /></button>
		</header>
	);
}

export function Navigation({ page, navigate, compact }: Route & { compact: boolean }) {
	function link(route: string, title: string) {
		return <button key={route} class="sd-nav-link" aria-current={route === page ? "page" : undefined}
			onClick={() => navigate(route)}>{title}</button>;
	}
	return (
		<aside class={compact ? "sd-nav sd-nav-full" : "sd-nav"} aria-label="Documentation">
			<span class="sd-caption">Sections</span>
			{sections.map(([route, title]) => link(route, title))}
			{compact && link("blocks", "Blocks")}
			{compact && link("source", "GitHub")}
			<span class="sd-caption sd-nav-title">Components</span>
			{entries.map(({ slug, title }) => link(slug, title))}
		</aside>
	);
}

export function Search({ navigate, close }: { navigate: Navigate; close: () => void }) {
	const doc = useHulaDocument();
	const [query, setQuery] = useState("");
	const [index, setIndex] = useState(0);
	const term = query.lower().gsub("%s+", " ")[0];
	const results = entries.filter(({ title, slug }) =>
		title.lower().find(term, 1, true)[0] !== undefined || slug.find(term, 1, true)[0] !== undefined);

	useEffect(() => {
		doc?.controls.get("docs-query")?.();
	}, [doc]);
	useEffect(() => {
		const listener = onInputBegan((input) => {
			const key = input.KeyCode;
			if (results.size() === 0) return;
			if (key === Enum.KeyCode.Return || key === Enum.KeyCode.KeypadEnter) navigate(results[index].slug);
			if (key === Enum.KeyCode.Up || key === Enum.KeyCode.Down) {
				const forward = (index + (key === Enum.KeyCode.Up ? -1 : 1) + results.size()) % results.size();
				setIndex(forward);
				const target = doc?.presence.getTarget(`docs-result-${results[forward].slug}`);
				const scroll = target?.FindFirstAncestorWhichIsA("ScrollingFrame");
				if (target && scroll) {
					const y = target.AbsolutePosition.Y - scroll.AbsolutePosition.Y;
					const delta = y < 0 ? y : math.max(0, y + target.AbsoluteSize.Y - scroll.AbsoluteSize.Y);
					scroll.CanvasPosition = new Vector2(0, scroll.CanvasPosition.Y + delta / (doc?.scale ?? 1));
				}
			}
		});
		return () => listener.Disconnect();
	}, [index, query, doc, navigate]);

	return (
		<dialog class="command sd-palette" aria-label="Search documentation" open modal closedby="any"
			onToggle={(e) => { if (!e.target.open) close(); }}>
			<div class="sd-palette-head">
				<svg data-icon="search" />
				<input id="docs-query" class="command-input sd-fill" placeholder="Search documentation..." aria-label="Find a component"
					value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0); }} />
				<button class="sd-icon" aria-label="Close search" onClick={close}><svg data-icon="x" /></button>
			</div>
			<div key={term} class="sd-results">
				{results.size() === 0 && <p id="docs-empty" role="status" class="command-empty">No results found.</p>}
				{results.map(({ title, slug }, i) => (
					<button id={`docs-result-${slug}`} key={slug} class="command-item" data-highlighted={i === index ? "true" : undefined}
						onClick={() => navigate(slug)} onMouseEnter={() => setIndex(i)}>
						<svg data-icon="panel" /><span>{title}</span>
					</button>
				))}
			</div>
		</dialog>
	);
}
