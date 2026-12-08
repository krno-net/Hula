// Live runtime HTML + CSS renderer: turns parsed HTML AST nodes into live Hula elements inside an isolated <HulaProvider>.
// Supports modern HTML5 + CSS, <form method="get"> search submission, and legacy HTML attributes (<center>, <font>, bgcolor, align).
import React, { createContext, memo, useContext, useEffect, useMemo, useRef } from "@rbxts/react";
import { Hula, HulaProvider } from "./hula";
import { parseHtml, resolveUrl, type HtmlAstNode, type HtmlElementNode, type ParsedHtmlDocument } from "./html/parseHtml";
import { HTML_TAGS } from "./html/ua";

const KNOWN_TAGS = new Set<string>(HTML_TAGS);

export interface HtmlViewProps {
	/** Raw HTML document or fragment string to render live. */
	html: string;
	/** External CSS stylesheets fetched for this document. */
	css?: string[];
	/** Base URL used to resolve relative <a href="..."> and <form action="..."> links. */
	baseUrl?: string;
	/** Optional root classes (e.g. "dark"). */
	className?: string;
	/** Called when the user clicks an <a href="..."> link or submits a <form>. */
	onNavigate?: (url: string) => void;
	/** Called whenever the HTML is parsed (reports title, stylesheet count, node count). */
	onParsed?: (doc: ParsedHtmlDocument) => void;
}

const BROWSER_BASE_CSS = `
html { margin: 0; padding: 0; width: 100%; height: 100%; }
body { margin: 0; padding: 1rem; width: 100%; min-height: 100%; background-color: #ffffff; color: #000000; font-family: sans-serif; line-height: 1.5; }
a { cursor: pointer; color: #1d4ed8; }
img { max-width: 100%; }
`;

const FONT_SIZE_MAP: Record<string, string> = {
	"1": "10px",
	"2": "13px",
	"3": "16px",
	"4": "18px",
	"5": "24px",
	"6": "32px",
	"7": "48px",
};

interface FormBridge {
	setField: (name: string, value: string) => void;
	submit: () => void;
}

const FormContext = createContext<FormBridge | undefined>(undefined);

function urlEncode(s: string): string {
	const [encoded] = s.gsub("([^%w%-_%.~])", (ch: string) => {
		if (ch === " ") return "+";
		const [b] = ch.byte(1);
		return b !== undefined ? "%%%02X".format(b) : "";
	});
	return encoded;
}

function collectInitialFields(nodes: HtmlAstNode[], out: Map<string, string>) {
	for (const n of nodes) {
		if (n.kind !== "element") continue;
		if (n.tag === "input" || n.tag === "textarea" || n.tag === "select") {
			const name = n.attrs.get("name");
			const inputType = (n.attrs.get("type") ?? "text").lower();
			if (name !== undefined && name !== "" && inputType !== "submit" && inputType !== "button" && inputType !== "reset") {
				out.set(name, n.attrs.get("value") ?? "");
			}
		}
		collectInitialFields(n.children, out);
	}
}

const HtmlForm = memo(
	({
		node,
		baseUrl,
		onNavigate,
		items,
	}: {
		node: HtmlElementNode;
		baseUrl: string;
		onNavigate?: (url: string) => void;
		items: Array<React.Element | string>;
	}) => {
		const fieldsRef = useRef<Map<string, string>>();
		if (fieldsRef.current === undefined) {
			fieldsRef.current = new Map();
			collectInitialFields(node.children, fieldsRef.current);
		}
		const bridge = useMemo<FormBridge>(
			() => ({
				setField: (name, value) => {
					fieldsRef.current!.set(name, value);
				},
				submit: () => {
					if (onNavigate === undefined) return;
					const action = node.attrs.get("action") ?? "";
					const target = action !== "" ? resolveUrl(baseUrl, action) : baseUrl;
					const parts: string[] = [];
					for (const [k, v] of fieldsRef.current!) {
						parts.push(`${urlEncode(k)}=${urlEncode(v)}`);
					}
					const sep = target.find("?", 1, true)[0] !== undefined ? "&" : "?";
					onNavigate(parts.size() > 0 ? `${target}${sep}${parts.join("&")}` : target);
				},
			}),
			[baseUrl, onNavigate, node],
		);
		const props: Record<string, unknown> = {};
		for (const [k, v] of node.attrs) props[k] = v;
		return (
			<FormContext.Provider value={bridge}>
				{Hula.createElement("form", props, ...items)}
			</FormContext.Provider>
		);
	},
);

const FormAwareInput = memo(
	({
		tag,
		props,
		fieldName,
		isSubmit,
		submitLabel,
	}: {
		tag: string;
		props: Record<string, unknown>;
		fieldName?: string;
		isSubmit: boolean;
		submitLabel?: string;
	}) => {
		const form = useContext(FormContext);
		if (isSubmit) {
			return Hula.createElement(
				"button",
				{
					...props,
					onClick: () => form?.submit(),
				},
				submitLabel ?? "Submit",
			);
		}
		return Hula.createElement(tag, {
			...props,
			onChange: (e: { target: { value: string } }) => {
				if (fieldName !== undefined) form?.setField(fieldName, e.target.value);
			},
		});
	},
);

function buildLegacyStyle(node: HtmlElementNode): string {
	const extra: string[] = [];
	if (node.tag === "center") {
		extra.push("display: flex; flex-direction: column; align-items: center; text-align: center; width: 100%");
	} else if (node.tag === "font") {
		const color = node.attrs.get("color");
		const sz = node.attrs.get("size");
		if (color !== undefined && color !== "") extra.push(`color: ${color}`);
		if (sz !== undefined && FONT_SIZE_MAP[sz] !== undefined) extra.push(`font-size: ${FONT_SIZE_MAP[sz]}`);
	} else if (node.tag === "big") {
		extra.push("font-size: 1.25em");
	}
	const bgcolor = node.attrs.get("bgcolor");
	if (bgcolor !== undefined && bgcolor !== "") extra.push(`background-color: ${bgcolor}`);
	const align = node.attrs.get("align")?.lower();
	if (align === "center" || align === "left" || align === "right") {
		extra.push(`text-align: ${align}`);
		if (align === "center" && (node.tag === "table" || node.tag === "div")) extra.push("margin-inline: auto");
	}
	const wAttr = node.attrs.get("width");
	if (wAttr !== undefined && wAttr !== "" && node.tag !== "img" && node.tag !== "svg") {
		extra.push(`width: ${wAttr.match("^%d+$")[0] !== undefined ? `${wAttr}px` : wAttr}`);
	}
	if (node.tag === "input") {
		const sz = tonumber(node.attrs.get("size"));
		if (sz !== undefined && sz > 0) extra.push(`width: ${math.min(math.round(sz * 9), 480)}px`);
	}
	const ownStyle = node.attrs.get("style");
	if (ownStyle !== undefined && ownStyle !== "") extra.push(ownStyle);
	return extra.join("; ");
}

function renderAstNode(
	node: HtmlAstNode,
	key: string,
	baseUrl: string,
	onNavigate?: (url: string) => void,
): React.Element | string | undefined {
	if (node.kind === "text") {
		const collapsed = node.text.gsub("%s+", " ")[0];
		if (collapsed === " " || collapsed === "") return undefined;
		return collapsed;
	}

	if (node.tag === "input" && (node.attrs.get("type") ?? "").lower() === "hidden") {
		return undefined;
	}

	if (node.tag === "form") {
		const children: Array<React.Element | string> = [];
		node.children.forEach((child, i) => {
			const rendered = renderAstNode(child, `${key}-${i}`, baseUrl, onNavigate);
			if (rendered !== undefined) children.push(rendered);
		});
		return <HtmlForm key={key} node={node} baseUrl={baseUrl} onNavigate={onNavigate} items={children} />;
	}

	const mappedTag =
		node.tag === "center"
			? "div"
			: node.tag === "font" || node.tag === "big"
				? "span"
				: KNOWN_TAGS.has(node.tag)
					? node.tag
					: "div";

	const props: Record<string, unknown> = { key };
	for (const [k, v] of node.attrs) {
		if (k === "style") continue;
		if (k === "value") props.defaultValue = v;
		else if (k === "checked") props.defaultChecked = true;
		else if (k === "disabled" || k === "open" || k === "readonly" || k === "required" || k === "popover") props[k] = true;
		else props[k] = v;
	}
	const mergedStyle = buildLegacyStyle(node);
	if (mergedStyle !== "") props.style = mergedStyle;

	if (node.tag === "input" || node.tag === "textarea") {
		const inputType = (node.attrs.get("type") ?? "text").lower();
		const isSubmit = node.tag === "input" && (inputType === "submit" || inputType === "button");
		return (
			<FormAwareInput
				key={key}
				tag={mappedTag}
				props={props}
				fieldName={node.attrs.get("name")}
				isSubmit={isSubmit}
				submitLabel={node.attrs.get("value") ?? "Submit"}
			/>
		);
	}

	if (mappedTag === "button" && (node.attrs.get("type") ?? "submit").lower() === "submit") {
		const children: Array<React.Element | string> = [];
		node.children.forEach((child, i) => {
			const rendered = renderAstNode(child, `${key}-${i}`, baseUrl, onNavigate);
			if (rendered !== undefined) children.push(rendered);
		});
		return (
			<FormAwareInput
				key={key}
				tag="button"
				props={props}
				isSubmit={true}
				submitLabel={children.size() === 1 && typeIs(children[0], "string") ? (children[0] as string) : "Submit"}
			/>
		);
	}

	if (mappedTag === "a" && onNavigate !== undefined) {
		const href = node.attrs.get("href");
		if (href !== undefined && href !== "" && href.sub(1, 1) !== "#" && href.lower().sub(1, 11) !== "javascript:") {
			props.onClick = () => onNavigate(resolveUrl(baseUrl, href));
		}
	}

	const children: Array<React.Element | string> = [];
	node.children.forEach((child, i) => {
		const rendered = renderAstNode(child, `${key}-${i}`, baseUrl, onNavigate);
		if (rendered !== undefined) children.push(rendered);
	});

	return Hula.createElement(mappedTag, props, ...children);
}

/** Renders arbitrary runtime HTML and CSS live inside an isolated Hula document viewport. */
export const HtmlView = memo(({ html, css, baseUrl = "", className, onNavigate, onParsed }: HtmlViewProps) => {
	const parsed = useMemo(() => parseHtml(html), [html]);

	useEffect(() => {
		onParsed?.(parsed);
	}, [parsed]);

	const allCss = useMemo(() => {
		const list: string[] = [BROWSER_BASE_CSS];
		if (css !== undefined) for (const s of css) list.push(s);
		for (const s of parsed.styles) list.push(s);
		return list;
	}, [css, parsed]);

	const renderedBody = useMemo(() => {
		const out: Array<React.Element | string> = [];
		parsed.body.forEach((node, i) => {
			const el = renderAstNode(node, `n-${i}`, baseUrl, onNavigate);
			if (el !== undefined) out.push(el);
		});
		return out;
	}, [parsed, baseUrl, onNavigate]);

	const bodyProps: Record<string, unknown> = {};
	for (const [k, v] of parsed.bodyAttrs) {
		if (k !== "style") bodyProps[k] = v;
	}
	const bg = parsed.bodyAttrs.get("bgcolor");
	const fg = parsed.bodyAttrs.get("text");
	const ownBodyStyle = parsed.bodyAttrs.get("style");
	const bodyStyleParts: string[] = [];
	if (bg !== undefined && bg !== "") bodyStyleParts.push(`background-color: ${bg}`);
	if (fg !== undefined && fg !== "") bodyStyleParts.push(`color: ${fg}`);
	if (ownBodyStyle !== undefined && ownBodyStyle !== "") bodyStyleParts.push(ownBodyStyle);
	if (bodyStyleParts.size() > 0) bodyProps.style = bodyStyleParts.join("; ");

	const canvasBg = bg !== undefined && bg !== "" ? bg : "#ffffff";

	// Full-width scrollable canvas wrapping <body>: fills 100% width with the page background and centers max-width bodies cleanly.
	return (
		<HulaProvider css={allCss} className={className} scale={1}>
			{Hula.createElement(
				"div",
				{ style: `width: 100%; height: 100%; overflow-y: auto; background-color: ${canvasBg}` },
				Hula.createElement("body", bodyProps, ...renderedBody),
			)}
		</HulaProvider>
	);
});
