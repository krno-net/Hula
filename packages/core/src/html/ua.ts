// Hula's built-in browser defaults, the same job a browser's user-agent stylesheet does.
// Values follow the WHATWG HTML rendering section; it sits below every author stylesheet.
export const USER_AGENT_CSS = `
html, body, div, section, article, aside, nav, main, header, footer, form, fieldset, figure, figcaption,
details, summary, dialog, blockquote, address, ul, ol, dl, dt, dd, p, h1, h2, h3, h4, h5, h6, hr, pre,
table, thead, tbody, tfoot, tr, legend, menu, caption { display: block; }
li { display: list-item; }
tr { display: flex; }
td, th { display: block; flex: 1; }
span, a, strong, b, em, i, small, code, label, abbr, time, output, kbd, sub, sup, mark, s, u, q, cite, var,
samp, data, bdi, bdo, ins, del, strike, dfn { display: inline; }
button, input, select, textarea, img, progress, meter, svg { display: inline-block; }
[hidden], template, script, style, head, title, meta, link, datalist, option, optgroup, dialog:not([open]) { display: none; }

html { color: black; font-family: sans-serif; font-size: 16px; line-height: normal; }
h1 { font-size: 2em; font-weight: bold; margin: 0.67em 0; }
h2 { font-size: 1.5em; font-weight: bold; margin: 0.83em 0; }
h3 { font-size: 1.17em; font-weight: bold; margin: 1em 0; }
h4 { font-size: 1em; font-weight: bold; margin: 1.33em 0; }
h5 { font-size: 0.83em; font-weight: bold; margin: 1.67em 0; }
h6 { font-size: 0.67em; font-weight: bold; margin: 2.33em 0; }
p, pre, dl { margin: 1em 0; }
blockquote, figure { margin: 1em 40px; }
ul, ol, menu { margin: 1em 0; padding-left: 40px; }
dd { margin-left: 40px; }
strong, b, th, dt { font-weight: bold; }
small { font-size: smaller; }
code, kbd, samp, pre { font-family: monospace; }
a { color: #0000ee; text-decoration: underline; }
hr { height: 0; margin: 0.5em 0; border: 1px solid #c0c0c0; }
fieldset { margin: 0 2px; padding: 0.35em 0.75em 0.625em; border: 2px groove #c0c0c0; }
button, input, select, textarea { font-size: 13.333px; font-family: sans-serif; color: black; }
button { padding: 1px 6px; border: 1px solid #767676; border-radius: 3px; background-color: #efefef; text-align: center; }
input, textarea, select { padding: 1px 2px; border: 1px solid #767676; border-radius: 2px; background-color: white; }
input { width: 150px; }
textarea { width: 180px; height: 36px; }
button:disabled, input:disabled, select:disabled, textarea:disabled { color: #6d6d6d; }

ul, menu { list-style-type: disc; }
ol { list-style-type: decimal; }
ul ul, ol ul { list-style-type: circle; }
em, i, cite, var, dfn { font-style: italic; }
u, ins { text-decoration: underline; }
s, del, strike { text-decoration: line-through; }
mark { background-color: yellow; color: black; }
sub, sup { font-size: smaller; }
pre { white-space: pre; }
dialog { margin: auto; border: 1px solid black; padding: 1em; background-color: white; color: black; }
html { accent-color: #0075ff; }
[popover] { position: fixed; }
[popover]:not(:popover-open) { display: none; }

input[type="checkbox"], input[type="radio"] {
  width: 13px; height: 13px; padding: 0; margin: 3px 3px 3px 4px; border: 1px solid #767676; border-radius: 2px;
  background-color: white; color: white; font-size: 11px; line-height: 1; text-align: center;
}
input[type="radio"] { border-radius: 50%; }
input[type="checkbox"]:checked, input[type="radio"]:checked { background-color: #0075ff; border-color: #0075ff; }
input[type="range"] { width: 129px; height: 16px; padding: 0; border: none; background-color: transparent; }
progress { width: 160px; height: 8px; padding: 0; border: none; border-radius: 4px; background-color: #e0e0e0; }
meter { width: 80px; height: 16px; padding: 0; border: none; border-radius: 4px; background-color: #e0e0e0; accent-color: #22a33a; }
select { padding: 1px 4px; text-align: left; }
`;

/** Every tag Hula renders itself. Anything else is passed to React as a Roblox class name. */
export const HTML_TAGS = [
	"html", "body", "div", "section", "article", "aside", "nav", "main", "header", "footer", "form", "fieldset",
	"figure", "figcaption", "details", "summary", "dialog", "blockquote", "address", "ul", "ol", "li", "dl", "dt",
	"dd", "p", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "pre", "table", "thead", "tbody", "tfoot", "tr", "td",
	"th", "legend", "menu", "caption", "span", "a", "strong", "b", "em", "i", "small", "code", "label", "abbr",
	"time", "output", "kbd", "sub", "sup", "mark", "s", "u", "q", "cite", "var", "samp", "data", "bdi", "bdo",
	"button", "input", "select", "textarea", "img", "progress", "meter", "svg", "option", "optgroup", "br",
	"ins", "del", "strike", "dfn",
] as const;

export type HtmlTag = (typeof HTML_TAGS)[number];
