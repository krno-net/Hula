// Lay film frames out as one labelled picture, with the measured curves below.
import { label } from "./motion.mjs";

const FRAME_MS = 1000 / 60;
const colors = ["#4cc2ff", "#ffb454", "#7ee787", "#ff7b9c", "#c4a7ff", "#f2e35e"];
const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Room around boxes, kept inside the screen. Undefined when there is nothing to show. */
export function around(boxes, { width, height }, pad) {
	const seen = boxes.filter(({ w, h }) => w && h);
	if (!seen.length) return;
	const x = Math.max(Math.floor(Math.min(...seen.map((box) => box.x))) - pad, 0);
	const y = Math.max(Math.floor(Math.min(...seen.map((box) => box.y))) - pad, 0);
	const right = Math.min(Math.ceil(Math.max(...seen.map((box) => box.x + box.w))) + pad, width);
	const bottom = Math.min(Math.ceil(Math.max(...seen.map((box) => box.y + box.h))) + pad, height);
	if (right > x && bottom > y) return { x, y, width: right - x, height: bottom - y };
}

/** The area that moves, with room around it. The whole screen when most of it moves. */
export function focus(elements, samples, viewport) {
	const keys = new Set(elements.filter(({ changes, drawn, appears, leaves }) =>
		changes.some(({ instant }) => !instant) || (drawn && (appears !== undefined || leaves !== undefined))).map(({ key }) => key));
	if (!keys.size) for (const { key, drawn } of elements) if (drawn) keys.add(key);
	const whole = { x: 0, y: 0, ...viewport };
	const area = around(boxesOf(samples, keys), viewport, 24);
	if (!area) return whole;
	area.width = Math.max(area.width, 160);
	area.height = Math.max(area.height, 100);
	return area.width * area.height > viewport.width * viewport.height * 0.7 ? whole : area;
}

/** Where some elements are seen over a whole film. */
export const boxesOf = (samples, keys) => samples.flatMap(({ nodes }) => nodes.filter(({ key }) => keys.has(key)).map(({ visible }) => visible));

function chart(report, width) {
	const lines = report.elements.flatMap(({ node, changes }) => changes.filter(({ series }) => series.length > 2).map((change) => ({ node, change }))).slice(0, colors.length);
	if (!lines.length) return { html: "", height: 0 };
	const end = Math.max(...lines.map(({ change }) => change.startMs + change.durationMs), 1);
	const [left, top, plotWidth, plotHeight] = [44, 28, width - 420, 150];
	const x = (time) => left + (time / end) * plotWidth;
	const y = (value) => top + plotHeight - value * (plotHeight - 24);
	const grid = [0, 0.25, 0.5, 0.75, 1].map((part) => `<text x="${x(end * part)}" y="${top + plotHeight + 18}" fill="#9aa" font-size="12" text-anchor="middle">${Math.round(end * part)} ms</text><line x1="${x(end * part)}" x2="${x(end * part)}" y1="${top}" y2="${top + plotHeight}" stroke="#333"/>`).join("");
	const paths = lines.map(({ node, change }, i) => {
		const points = change.series.map(([t, p]) => `${x(change.startMs + t * change.durationMs).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
		const name = `${label(node).slice(0, 30)} ${change.property}`;
		return `<polyline points="${points}" fill="none" stroke="${colors[i]}" stroke-width="2"/><text x="${left + plotWidth + 20}" y="${top + 14 + i * 20}" fill="${colors[i]}" font-size="13">${escape(name)}</text>`;
	}).join("");
	const height = top + plotHeight + 30;
	return { height, html: `<svg width="${width}" height="${height}" style="position:absolute;left:0;bottom:0;font-family:sans-serif"><line x1="${left}" x2="${left + plotWidth}" y1="${y(1)}" y2="${y(1)}" stroke="#555" stroke-dasharray="4 4"/><text x="8" y="${y(1) + 4}" fill="#9aa" font-size="12">end</text><text x="8" y="${y(0) + 4}" fill="#9aa" font-size="12">start</text>${grid}${paths}</svg>` };
}

const maxSide = 4096;

/** With `zoom`, every interface pixel is drawn that many times larger. Without it, the frames fit a normal picture. */
export function filmSheet({ painted, picked, area, viewport, report, zoom }) {
	const html = new Map(painted);
	const known = [...html.keys()].sort((a, b) => a - b);
	const shown = (frame) => html.get(known.findLast((key) => key <= frame) ?? known[0]) ?? "";
	const wide = area.width / area.height;
	const columns = Math.min(picked.length, zoom ? Math.max(Math.floor(1480 / (area.width * zoom + 10)), 1) : wide > 2.4 ? 3 : wide < 0.8 ? 6 : 4);
	const cell = Math.min(Math.floor(1480 / columns), Math.max(area.width * 2, 200));
	const scale = zoom ?? Math.min(cell / area.width, 420 / area.height, 2);
	const cellWidth = Math.ceil(area.width * scale), cellHeight = Math.ceil(area.height * scale) + 22;
	const rows = Math.ceil(picked.length / columns);
	const width = Math.max(columns * (cellWidth + 10) + 10, 760);
	const curves = chart(report, width);
	const height = rows * (cellHeight + 10) + 10 + curves.height;
	if (zoom && Math.max(width, height) > maxSide) throw new Error(`At zoom ${zoom} this film needs a picture of ${width} x ${height}, and ${maxSide} is the limit. Show fewer frames, zoom less or pick a smaller target.`);
	const cells = picked.map((frame, i) => {
		const left = 10 + (i % columns) * (cellWidth + 10), top = 10 + Math.floor(i / columns) * (cellHeight + 10);
		return `<div style="position:absolute;left:${left}px;top:${top}px;width:${cellWidth}px;height:${cellHeight}px"><div style="font:13px sans-serif;color:#ddd;height:22px">${Math.round(frame * FRAME_MS)} ms</div><div style="position:absolute;top:22px;width:${cellWidth}px;height:${cellHeight - 22}px;overflow:hidden;${backdrop}"><div style="position:absolute;transform-origin:0 0;transform:scale(${scale}) translate(${-area.x}px,${-area.y}px);width:${viewport.width}px;height:${viewport.height}px">${shown(frame)}</div></div></div>`;
	}).join("");
	return { html: `<div style="position:relative;width:${width}px;height:${height}px;background:#17181b;overflow:hidden">${cells}${curves.html}</div>`, width, height };
}

/** One screen per size, side by side, at the largest scale that fits. */
export function sizesSheet(screens) {
	const gap = 12, tall = 640;
	const scales = screens.map(({ height, width }) => Math.min(tall / height, 760 / width, 1));
	const widths = screens.map(({ width }, i) => Math.ceil(width * scales[i]));
	const width = widths.reduce((sum, value) => sum + value + gap, gap);
	const height = Math.ceil(Math.max(...screens.map((screen, i) => screen.height * scales[i]))) + 22 + gap * 2;
	let left = gap;
	const cells = screens.map((screen, i) => {
		const cell = `<div style="position:absolute;left:${left}px;top:${gap}px"><div style="font:13px sans-serif;color:#ddd;height:22px;white-space:nowrap">${escape(screen.name)} at ${Math.round(scales[i] * 100)}%</div><div style="position:relative;width:${widths[i]}px;height:${Math.ceil(screen.height * scales[i])}px;overflow:hidden;${backdrop}"><div style="position:absolute;transform-origin:0 0;transform:scale(${scales[i]});width:${screen.width}px;height:${screen.height}px">${screen.html}</div></div></div>`;
		left += widths[i] + gap;
		return cell;
	});
	return { html: `<div style="position:relative;width:${width}px;height:${height}px;background:#17181b;overflow:hidden">${cells.join("")}</div>`, width, height };
}

// A calm stand-in for the game world behind transparent interface parts.
const backdrop = "background:linear-gradient(#5b6b7d,#39424d)";

export function screenPage(html, { width, height }, marks = []) {
	const boxes = marks.map(({ x, y, w, h }, i) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;outline:1px solid #ff3b6b;z-index:99"><span style="position:absolute;left:0;top:-15px;font:bold 11px sans-serif;background:#ff3b6b;color:#fff;padding:0 4px">${i + 1}</span></div>`).join("");
	return `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;${backdrop}">${html}${boxes}</div>`;
}
