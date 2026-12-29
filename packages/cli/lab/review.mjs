// Check one still screen for the defects that separate a careful interface from a rough one.
import { groupBy, label } from "./motion.mjs";

const tidy = (value) => Math.round(value * 100) / 100;
const fraction = (value) => Math.abs(value - Math.round(value)) > 0.05;
const drawnGap = (a, b) => Math.round(b) - Math.round(a);

function luminance([r, g, b]) {
	const part = (value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
	return part(r) * 0.2126 + part(g) * 0.7152 + part(b) * 0.0722;
}

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const over = (top, alpha, bottom) => top.map((part, i) => part * alpha + bottom[i] * (1 - alpha));

const covers = (other, node, room = 1) => other.x <= node.x + room && other.y <= node.y + room && other.x + other.w >= node.x + node.w - room && other.y + other.h >= node.y + node.h - room;

/** Places inside the letters. A background can be made of several boxes, or change halfway through a word. */
function placesIn(node) {
	const { x, y, w, h } = lettersOf(node);
	const reach = Math.min(h / 2 - 1, node.size * 0.25);
	return [0.1, 0.5, 0.9].flatMap((share) => [-reach, reach].map((up) => ({ x: x + w * share, y: y + h / 2 + up, w: 0, h: 0 })));
}

/** About where the letters are. A short line fills only part of its box. */
function lettersOf({ text, size, align, visible }) {
	const length = Math.max(...text.split("\n").map((line) => line.length)) * size * 0.6;
	if (length >= visible.w) return visible;
	const free = visible.w - length;
	return { ...visible, x: visible.x + (align === "Center" ? free / 2 : align === "Right" ? free : 0), w: length };
}

/**
 * The colours that can be behind one place in an element, blended from everything drawn below it.
 * A gradient gives one for each of its stops, and a turned box may or may not reach. Undefined when a picture decides it.
 */
function backdrops(node, place, painted, turned, base) {
	let colors = [base];
	for (const layer of painted) {
		if (layer.paint > node.paint) break;
		if (!covers(layer.visible, place, 0)) continue;
		const alpha = layer.fillAlpha * layer.opacity;
		const before = colors ?? [];
		if (layer.image) colors = undefined;
		else if (layer.gradient && alpha > 0.02) colors = colors && colors.flatMap((color) => layer.gradient.map((stop) => over(rgb(stop), alpha, color)));
		else if (alpha > 0.98) colors = [rgb(layer.fill)];
		else colors = colors?.map((color) => over(rgb(layer.fill), alpha, color));
		if (colors && alpha > 0.02 && (turned(layer) || (layer.gradient && layer.fades))) colors = [...colors, ...before];
		// Layers that repeat a color add nothing, and the lowest ones matter least.
		colors = colors && [...new Map(colors.map((color) => [color.map(Math.round).join(), color])).values()].slice(0, 32);
	}
	return colors;
}

export function contrast(a, b) {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (x + 0.05) / (y + 0.05);
}

export function review({ nodes, width, height, moving = [] }, missingImages = new Set()) {
	const issues = [];
	const byKey = new Map(nodes.map((node) => [node.key, node]));
	const flag = (rule, node, detail) => issues.push({ rule, element: label(node), detail });
	const seen = nodes.filter(({ visible, opacity }) => visible.w > 0 && visible.h > 0 && opacity > 0.02);
	const draws = (node) => node.fillAlpha > 0.02 || node.stroke || (node.text && node.inkAlpha) || node.image;
	const inScroll = (node) => {
		for (let at = byKey.get(node.parent); at; at = byKey.get(at.parent)) if (at.scrolls) return true;
		return false;
	};
	const phone = width <= 500;
	const painted = [...seen].sort((a, b) => a.paint - b.paint);
	const above = (node) => {
		const chain = [];
		for (let at = byKey.get(node.parent); at; at = byKey.get(at.parent)) chain.push(at);
		return chain;
	};
	const onTheMove = new Set(moving.map(({ key }) => key));
	const isTurned = (node) => Boolean(node.rotation || above(node).some(({ rotation }) => rotation));
	/** Turned parts have no straight edges to line up, and aria-hidden marks decoration. */
	const isArt = (node) => Boolean(node.hidden || isTurned(node));
	/** The nearest ancestor that is an element, past Hula's own wrappers. */
	const container = (node) => above(node).find(({ tag }) => tag);

	for (const node of seen) {
		const { x, y, w, h, visible, text } = node;
		if (text && node.inkAlpha > 0.02 && node.fits === false && !node.truncates) flag("text-cut", node, `The text needs more room than ${tidy(w)} x ${tidy(h)}.`);
		if (text && node.size < 12) flag("small-text", node, `Drawn at ${node.size}.`);
		if (text && node.inkAlpha > 0.1 && !node.disabled && !node.placeholder) {
			// Where the color is not certain, only text that is too weak on every one it could be is a sure defect.
			const best = (behind) => Math.max(...behind.map((color) => contrast(over(rgb(node.ink), node.inkAlpha * node.opacity, color), color)));
			const known = placesIn(node).map((place) => backdrops(node, place, painted, isTurned, [20, 20, 22])).filter(Boolean);
			// Text on its way in or out passes over anything.
			if (known.length && ![node, ...above(node)].some(({ key }) => onTheMove.has(key))) {
				const ratio = Math.min(...known.map(best));
				const need = node.size >= 30 || (node.size >= 24 && node.weight >= 700) ? 3 : 4.5;
				if (ratio < need) flag("low-contrast", node, `${ratio.toFixed(1)}:1, needs ${need}:1.`);
			}
		}
		if (text && node.inkAlpha > 0.1) {
			const parents = above(node);
			const cover = painted.findLast((other) => other.paint > node.paint && (other.image || other.fillAlpha * other.opacity > 0.9) && covers(other.visible, node.visible) &&
				!above(other).includes(node) && parents.some((item, i) => item.tag && above(other).includes(item) && parents.slice(i + 1).some(({ tag }) => tag)));
			if (cover) flag("covered", node, `Hidden behind ${label(cover)}.`);
		}
		if (node.tag === "svg" && text === "◆") flag("unknown-icon", node, "Hula has no icon with this name, so it shows a diamond.");
		if (node.image && missingImages.has(node.image)) flag("image-not-shown", node, `${node.image} could not be loaded here. Check it in Studio.`);
		const clickable = node.active && !node.disabled && (node.tag !== undefined || node.kind.endsWith("Button"));
		const least = Math.min(w, h);
		const inTarget = above(node).some((item) => item.active && Math.min(item.w, item.h) >= (phone ? 40 : 24));
		if (clickable && !inTarget && (least < 24 || (phone && least < 40))) flag("small-target", node, `${tidy(w)} x ${tidy(h)}.`);
		if ((text || clickable) && !inScroll(node) && (visible.w < w - 1 || visible.h < h - 1)) flag("cut-off", node, `Only ${tidy(visible.w)} x ${tidy(visible.h)} of ${tidy(w)} x ${tidy(h)} is visible.`);
		if (text && node.wrapped && h > node.size * 1.9 && w / (node.size * 0.36) > 90) flag("long-lines", node, `Lines run to about ${Math.round(w / (node.size * 0.36))} letters.`);
		const parent = byKey.get(node.parent);
		if (parent && node.radius && parent.radius > 2 && (node.fillAlpha || node.stroke) && (parent.fillAlpha || parent.stroke) && node.w < parent.w) {
			const inset = Math.min(x - parent.x, y - parent.y);
			const ideal = Math.max(parent.radius - inset, 0);
			const corner = Math.abs(x - parent.x - (y - parent.y)) < 2 && inset >= 0 && inset < parent.radius;
			if (corner && node.radius > ideal + 2 && node.radius < Math.min(w, h) / 2 - 0.5) flag("nested-corner", node, `Radius ${tidy(node.radius)} inside a corner of ${tidy(parent.radius)} with ${tidy(inset)} px between. ${tidy(ideal)} keeps the curves parallel.`);
		}
		// An odd leftover cannot be split evenly, so the smaller part sits one pixel off centre.
		if (parent && node.image && w < 40 && parent.w < 80 && Math.abs(x + w / 2 - parent.x - parent.w / 2) < 1) {
			const left = drawnGap(parent.x, x), right = drawnGap(x + w, parent.x + parent.w);
			const top = drawnGap(parent.y, y), bottom = drawnGap(y + h, parent.y + parent.h);
			if (Math.abs(left - right) === 1 || Math.abs(top - bottom) === 1) flag("off-centre", node, `Drawn with ${left}/${right} px beside it and ${top}/${bottom} px above and below.`);
		}
	}

	for (const node of nodes) {
		if (!node.tag || node.tag === "svg" || (node.w >= 1 && node.h >= 1)) continue;
		const lost = nodes.find((other) => other.text && other !== node && above(other).includes(node) && !(other.visible.w && other.visible.h));
		if (lost && !above(node).some(({ tag, w, h }) => tag && (w < 1 || h < 1))) flag("collapsed", node, `${tidy(node.w)} x ${tidy(node.h)}, so ${label(lost)} inside it cannot be seen.`);
	}
	// A closed drawer waits off screen on purpose, but it is placed there. Content in the page's own flow is just too long.
	const lost = nodes.filter((node) => (node.text || node.active) && node.tag && node.w >= 1 && node.h >= 1 && node.opacity > 0.02 &&
		(node.x >= width || node.y >= height) && node.flows && !inScroll(node) && above(node).every(({ flows, w, h }) => flows && w >= 1 && h >= 1));
	if (lost.length) flag("off-screen", lost[0], `${lost.length} element${lost.length > 1 ? "s lie" : " lies"} outside the screen, where nothing scrolls to them.`);

	for (const [parent, group] of groupBy(seen.filter((node) => node.tag && node.flows && draws(node)), container)) {
		const pair = group.flatMap((a, i) => group.slice(i + 1).map((b) => [a, b])).find(([a, b]) => {
			const shared = Math.max(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), 0) * Math.max(Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y), 0);
			return shared > Math.min(a.w * a.h, b.w * b.h) * 0.5;
		});
		if (parent && pair) flag("stacked", parent, `${label(pair[0])} and ${label(pair[1])} lie on top of each other.`);
	}

	for (const group of groupBy(seen.filter(draws), ({ parent }) => parent).values()) {
		if (group.length < 2) continue;
		// Children of one row or column, in reading order.
		for (const [start, size, cross, thick, side] of [["x", "w", "y", "h", "row"], ["y", "h", "x", "w", "column"]]) {
			const line = [...group].sort((a, b) => a[start] - b[start]);
			const apart = line.every((node, i) => !i || node[start] >= line[i - 1][start] + line[i - 1][size] - 0.5);
			const together = line.every((node) => Math.abs(node[cross] + node[thick] / 2 - line[0][cross] - line[0][thick] / 2) < Math.max(node[thick], line[0][thick]) / 2);
			if (!apart || !together) continue;
			const even = !line.some(isArt);
			const gaps = line.slice(1).map((node, i) => node[start] - line[i][start] - line[i][size]);
			const spread = Math.max(...gaps) - Math.min(...gaps);
			if (even && gaps.length > 1 && spread > 0.6 && spread <= 3) flag("uneven-gaps", line[0], `Gaps along this ${side} are ${gaps.slice(0, 6).map(tidy).join(", ")} px.`);
			const drawn = line.map((node) => drawnGap(node[start], node[start] + node[size]));
			const same = line.every((node) => Math.abs(node[size] - line[0][size]) < 0.02);
			if (even && line.length > 1 && same && new Set(drawn).size > 1) flag("uneven-rounding", line[0], `${line.length} items of ${tidy(line[0][size])} px are drawn ${[...new Set(drawn)].join(" and ")} px ${size === "w" ? "wide" : "tall"}.`);
			const boxes = line.filter((node) => node.fillAlpha > 0.02 || node.stroke);
			const talls = boxes.map((node) => node[thick]);
			const off = Math.max(...talls) - Math.min(...talls);
			if (boxes.length > 1 && off > 0.6 && off <= 3) flag("almost-equal", boxes[0], `Boxes in this ${side} are ${[...new Set(talls.map(tidy))].join(", ")} px ${thick === "h" ? "tall" : "wide"}.`);
			const edges = line.map((node) => node[cross]);
			const drift = Math.max(...edges) - Math.min(...edges);
			if (side === "column" && drift > 0.6 && drift <= 3 && off <= 3) flag("almost-aligned", line[0], `Left edges differ by ${tidy(drift)} px in this column.`);
		}
		const words = group.filter(({ text }) => text);
		words.forEach((a, i) => {
			const hit = words.slice(i + 1).find((b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2);
			if (hit) flag("overlap", a, `Covers part of ${label(hit)}.`);
		});
	}

	// A bar that is 37 percent full ends where it ends. The place where a box starts is a choice.
	// With a scale such as 0.67 nearly every edge is between pixels, which only the scale can change.
	const between = seen.filter((node) => draws(node) && !fraction(node.scale) && [node.x, node.y].some(fraction) && !isArt(node));
	if (between.length) {
		const [node] = between;
		issues.push({ rule: "between-pixels", element: label(node), detail: `${between.length} drawn elements start between two pixels. The first is at ${tidy(node.x)}, ${tidy(node.y)} with ${tidy(node.w)} x ${tidy(node.h)}.` });
	}
	if (!seen.some(draws)) issues.push({ rule: "empty", element: "screen", detail: `Nothing is drawn in ${width} x ${height}.` });
	return issues;
}

/** The distinct values in use. A short list means a consistent system. */
export function inventory(nodes) {
	const list = (values) => [...groupBy(values.filter((value) => value !== undefined && value !== 0), (value) => value)].sort((a, b) => b[1].length - a[1].length).map(([value]) => value);
	const text = nodes.filter((node) => node.text);
	return {
		textSizes: list(text.map((node) => tidy(node.size))).sort((a, b) => a - b),
		weights: list(text.map((node) => node.weight)).sort((a, b) => a - b),
		textColors: list(text.map((node) => node.ink)).slice(0, 12),
		surfaces: list(nodes.filter((node) => node.fillAlpha > 0.02).map((node) => node.fill)).slice(0, 12),
		radii: list(nodes.filter((node) => node.fillAlpha || node.stroke).map((node) => tidy(node.radius))).sort((a, b) => a - b),
	};
}
