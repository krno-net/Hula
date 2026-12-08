// Pure stateless HTML5 parser & URL resolver for live runtime HTML rendering in Hula.
// Runs natively in Luau with zero dependencies and zero Roblox beta APIs.

export interface HtmlTextNode {
	kind: "text";
	text: string;
}

export interface HtmlElementNode {
	kind: "element";
	tag: string;
	attrs: Map<string, string>;
	children: HtmlAstNode[];
}

export type HtmlAstNode = HtmlTextNode | HtmlElementNode;

export interface ParsedHtmlDocument {
	title: string;
	styles: string[];
	stylesheetHrefs: string[];
	body: HtmlAstNode[];
	bodyAttrs: Map<string, string>;
	nodeCount: number;
}

const VOID_TAGS = new Set<string>([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"param",
	"source",
	"track",
	"wbr",
]);

const RAW_TEXT_TAGS = new Set<string>(["script", "style", "noscript", "template", "title"]);
const SKIP_BODY_TAGS = new Set<string>(["script", "style", "noscript", "template", "head", "meta", "link", "title", "base"]);
const MAX_NODES = 1500;

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	ndash: "–",
	mdash: "—",
	copy: "©",
	reg: "®",
	trade: "™",
	hellip: "…",
	bull: "•",
	middot: "·",
	larr: "←",
	rarr: "→",
	uarr: "↑",
	darr: "↓",
	times: "×",
	check: "✓",
	laquo: "«",
	raquo: "»",
	lsaquo: "‹",
	rsaquo: "›",
};

/** Decodes common HTML named and numeric character entities. */
export function decodeHtmlEntities(input: string): string {
	if (input.find("&", 1, true)[0] === undefined) return input;
	const [withNbsp] = input.gsub("&nbsp;?", " ");
	const [decoded] = withNbsp.gsub("&([#%a%d]+);", (entity: string) => {
		if (entity.sub(1, 2) === "#x" || entity.sub(1, 2) === "#X") {
			const code = tonumber(entity.sub(3), 16);
			if (code !== undefined && code >= 32 && code <= 0x10ffff) {
				const [ok, ch] = pcall(() => utf8.char(code));
				if (ok) return ch as string;
			}
			return "";
		}
		if (entity.sub(1, 1) === "#") {
			const code = tonumber(entity.sub(2));
			if (code !== undefined && code >= 32 && code <= 0x10ffff) {
				const [ok, ch] = pcall(() => utf8.char(code));
				if (ok) return ch as string;
			}
			return "";
		}
		return NAMED_ENTITIES[entity.lower()] ?? `&${entity};`;
	});
	return decoded;
}

function isSpaceChar(ch: string): boolean {
	return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

function isNameChar(ch: string): boolean {
	return ch !== "" && ch.match("^[%a%d_%-:]$")[0] !== undefined;
}

/** Resolves a relative or protocol-relative href against a base http(s) URL. */
export function resolveUrl(baseUrl: string, href: string): string {
	const raw = href.gsub("^%s+", "")[0].gsub("%s+$", "")[0];
	if (raw === "" || raw.sub(1, 1) === "#") return baseUrl;
	const lower = raw.lower();
	if (lower.sub(1, 7) === "http://" || lower.sub(1, 8) === "https://") return raw;
	const [scheme, host] = baseUrl.match("^(https?://)([^/%?#]+)") as LuaTuple<[string?, string?]>;
	if (scheme === undefined || host === undefined) return raw;
	if (raw.sub(1, 2) === "//") return `${scheme.sub(1, -3)}${raw}`;
	if (raw.sub(1, 1) === "/") return `${scheme}${host}${raw}`;
	// Relative to current directory
	const noQuery = baseUrl.match("^([^%?#]+)")[0] as string;
	const lastSlash = noQuery.match("^(.*)/[^/]*$")[0] as string | undefined;
	const dir = lastSlash !== undefined && lastSlash.size() >= (scheme + host).size() ? lastSlash : `${scheme}${host}`;
	return `${dir}/${raw}`;
}

/** Parses an HTML string into a lightweight AST, extracting <title>, <style>, and <link rel="stylesheet">. */
export function parseHtml(html: string): ParsedHtmlDocument {
	const root: HtmlElementNode = { kind: "element", tag: "#document", attrs: new Map(), children: [] };
	const stack: HtmlElementNode[] = [root];
	const styles: string[] = [];
	const stylesheetHrefs: string[] = [];
	let title = "";
	let nodeCount = 0;

	const len = html.size();
	let pos = 1;

	const currentParent = () => stack[stack.size() - 1];

	while (pos <= len && nodeCount < MAX_NODES) {
		const [lt] = html.find("<", pos, true);
		if (lt === undefined) {
			const tail = html.sub(pos);
			if (tail.size() > 0) {
				const decoded = decodeHtmlEntities(tail);
				if (decoded.match("%S")[0] !== undefined) {
					currentParent().children.push({ kind: "text", text: decoded });
					nodeCount++;
				}
			}
			break;
		}

		// Text before '<'
		if (lt > pos) {
			const textChunk = html.sub(pos, lt - 1);
			const decoded = decodeHtmlEntities(textChunk);
			if (decoded.match("%S")[0] !== undefined) {
				currentParent().children.push({ kind: "text", text: decoded });
				nodeCount++;
			}
		}

		// Comment: <!-- ... -->
		if (html.sub(lt, lt + 3) === "<!--") {
			const [, closeEnd] = html.find("-->", lt + 4, true);
			pos = closeEnd !== undefined ? closeEnd + 1 : len + 1;
			continue;
		}

		// Declaration or PI: <!DOCTYPE ...> or <?...?>
		const second = html.sub(lt + 1, lt + 1);
		if (second === "!" || second === "?") {
			const [, closeEnd] = html.find(">", lt + 2, true);
			pos = closeEnd !== undefined ? closeEnd + 1 : len + 1;
			continue;
		}

		// Closing tag: </tag>
		if (second === "/") {
			const [, closeEnd] = html.find(">", lt + 2, true);
			if (closeEnd === undefined) break;
			const closeTag = html.sub(lt + 2, closeEnd - 1).gsub("%s+", "")[0].lower();
			// Pop back to matching open tag (graceful recovery for unclosed tags)
			for (let i = stack.size() - 1; i >= 1; i--) {
				if (stack[i].tag === closeTag) {
					while (stack.size() > i) stack.pop();
					break;
				}
			}
			pos = closeEnd + 1;
			continue;
		}

		// Opening tag: <tag attr="val" ...>
		let cursor = lt + 1;
		while (cursor <= len && isNameChar(html.sub(cursor, cursor))) cursor++;
		const tag = html.sub(lt + 1, cursor - 1).lower();
		if (tag === "") {
			// Stray '<' in text
			pos = lt + 1;
			continue;
		}

		const attrs = new Map<string, string>();
		let selfClosing = false;

		while (cursor <= len) {
			while (cursor <= len && isSpaceChar(html.sub(cursor, cursor))) cursor++;
			if (cursor > len) break;
			const ch = html.sub(cursor, cursor);
			if (ch === ">") {
				cursor++;
				break;
			}
			if (ch === "/" && html.sub(cursor + 1, cursor + 1) === ">") {
				selfClosing = true;
				cursor += 2;
				break;
			}
			// Attribute name
			const nameStart = cursor;
			while (cursor <= len) {
				const c = html.sub(cursor, cursor);
				if (c === "" || isSpaceChar(c) || c === "=" || c === ">" || c === "/") break;
				cursor++;
			}
			const attrName = html.sub(nameStart, cursor - 1).lower();
			while (cursor <= len && isSpaceChar(html.sub(cursor, cursor))) cursor++;
			let attrVal = "";
			if (html.sub(cursor, cursor) === "=") {
				cursor++;
				while (cursor <= len && isSpaceChar(html.sub(cursor, cursor))) cursor++;
				const q = html.sub(cursor, cursor);
				if (q === '"' || q === "'") {
					cursor++;
					const valStart = cursor;
					const [qEnd] = html.find(q, cursor, true);
					if (qEnd !== undefined) {
						attrVal = decodeHtmlEntities(html.sub(valStart, qEnd - 1));
						cursor = qEnd + 1;
					} else {
						attrVal = decodeHtmlEntities(html.sub(valStart));
						cursor = len + 1;
					}
				} else {
					const valStart = cursor;
					while (cursor <= len) {
						const c = html.sub(cursor, cursor);
						if (c === "" || isSpaceChar(c) || c === ">") break;
						cursor++;
					}
					attrVal = decodeHtmlEntities(html.sub(valStart, cursor - 1));
				}
			}
			if (attrName !== "") attrs.set(attrName, attrVal);
		}

		pos = cursor;

		// Handle raw-text tags (<style>, <script>, <title>, <noscript>, <template>)
		if (RAW_TEXT_TAGS.has(tag) && !selfClosing) {
			const closePattern = `</${tag}`;
			const lowerHtml = html.lower();
			const [closeStart] = lowerHtml.find(closePattern, pos, true);
			const rawContent = closeStart !== undefined ? html.sub(pos, closeStart - 1) : html.sub(pos);
			if (tag === "style" && rawContent.size() > 0) styles.push(rawContent);
			else if (tag === "title" && title === "") title = decodeHtmlEntities(rawContent).gsub("^%s+", "")[0].gsub("%s+$", "")[0];
			if (closeStart !== undefined) {
				const [, gtEnd] = html.find(">", closeStart + closePattern.size(), true);
				pos = gtEnd !== undefined ? gtEnd + 1 : len + 1;
			} else {
				pos = len + 1;
			}
			continue;
		}

		// Extract <link rel="stylesheet" href="...">
		if (tag === "link") {
			const rel = (attrs.get("rel") ?? "").lower();
			const href = attrs.get("href");
			if (rel.find("stylesheet", 1, true)[0] !== undefined && href !== undefined && href !== "") {
				stylesheetHrefs.push(href);
			}
			continue;
		}

		// Skip inline <svg> internals (keep the <svg> element itself so Hula renders it via IconRegistry/placeholder)
		if (tag === "svg" && !selfClosing) {
			const lowerHtml = html.lower();
			const [closeStart] = lowerHtml.find("</svg", pos, true);
			if (closeStart !== undefined) {
				const [, gtEnd] = html.find(">", closeStart + 5, true);
				pos = gtEnd !== undefined ? gtEnd + 1 : len + 1;
			}
			const node: HtmlElementNode = { kind: "element", tag: "svg", attrs, children: [] };
			currentParent().children.push(node);
			nodeCount++;
			continue;
		}

		const node: HtmlElementNode = { kind: "element", tag, attrs, children: [] };
		currentParent().children.push(node);
		nodeCount++;

		if (!selfClosing && !VOID_TAGS.has(tag)) {
			stack.push(node);
		}
	}

	// Find <body> if present, else filter top-level non-head nodes
	const findBody = (nodes: HtmlAstNode[]): HtmlElementNode | undefined => {
		for (const n of nodes) {
			if (n.kind !== "element") continue;
			if (n.tag === "body") return n;
			const found = findBody(n.children);
			if (found !== undefined) return found;
		}
		return undefined;
	};

	const bodyNode = findBody(root.children);
	const bodyAttrs = bodyNode !== undefined ? bodyNode.attrs : new Map<string, string>();
	const body =
		bodyNode !== undefined
			? bodyNode.children
			: root.children.filter((n) => n.kind === "text" || !SKIP_BODY_TAGS.has(n.tag));

	return { title, styles, stylesheetHrefs, body, bodyAttrs, nodeCount };
}
