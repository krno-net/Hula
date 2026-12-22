// Normalize the bounded dock tree before auditing it or saving it as evidence.
import { isDeepStrictEqual } from "node:util";
import { limits } from "../protocol.mjs";

const number = (v, min = -1e6, max = 1e6) => Number.isFinite(v) && v >= min && v <= max;
const color = (v) => typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
const text = (v) => typeof v === "string" && v.length <= 640;
const checks = {
	parent: Number.isInteger, kind: text, target: text, x: number, y: number, w: number, h: number,
	background: color, opacity: (n) => number(n, 0, 1), z: number, clip: isBoolean,
	text, fits: isBoolean, size: number, font: text, weight: text, color, align: text, active: isBoolean, scrollY: number,
	details: validDetails,
};

function validDetails(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const entries = Object.entries(value);
	return entries.length <= 32 && entries.every(([key, field]) =>
		key.length > 0 && Buffer.byteLength(key) <= 180 && typeof field === "string" && Buffer.byteLength(field) <= 180);
}

function isBoolean(value) {
	return typeof value === "boolean";
}

export function validateLayout(data) {
	if (!data || !Number.isInteger(data.width) || !Number.isInteger(data.height) ||
		!number(data.width, 1, limits.maxDimension) || !number(data.height, 1, limits.maxDimension) || !isBoolean(data.truncated) ||
		!Array.isArray(data.nodes) || data.nodes.length > limits.maxNodes ||
		Object.keys(data).some((key) => !["width", "height", "truncated", "nodes", "rgba"].includes(key))) {
		throw new Error("Invalid Studio layout.");
	}
	const { width, height, truncated, nodes } = data;
	for (const [i, node] of nodes.entries()) {
		if (!node || !number(node.parent, 0, i) || !text(node.kind) || !number(node.x) || !number(node.y) ||
			!number(node.w, 0) || !number(node.h, 0) || !color(node.background) || !number(node.opacity, 0, 1) ||
			Object.entries(node).some(([k, v]) => !Object.hasOwn(checks, k) || !checks[k](v))) {
			throw new Error("Invalid Studio node.");
		}
	}
	return { width, height, truncated, nodes };
}

function luminance(hex) {
	const [r, g, b] = hex.slice(1).match(/../g).map((part) => {
		const value = parseInt(part, 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

export function audit({ width, height, truncated, nodes }) {
	const issues = [];
	const bounds = [{ left: 0, top: 0, right: width, bottom: height, scroll: false }];
	const siblings = new Map();
	if (truncated) issues.push({ issue: "incomplete-tree" });
	if (!nodes.length) issues.push({ issue: "empty-preview" });
	for (const [index, node] of nodes.entries()) {
		const { x, y, w, h, parent } = node;
		const outer = bounds[parent];
		const visible = {
			left: Math.max(x, outer.left), top: Math.max(y, outer.top),
			right: Math.min(x + w, outer.right), bottom: Math.min(y + h, outer.bottom),
			scroll: outer.scroll || node.kind === "ScrollingFrame",
		};
		bounds.push(node.clip || node.kind === "ScrollingFrame" ? visible : outer);
		const identify = node.target || node.text || node.kind;
		const flag = (issue, detail) => issues.push({ issue, index: index + 1, element: identify, detail });
		if (node.text && node.fits === false) flag("text-does-not-fit");
		if (!outer.scroll && (node.text || node.active || node.target) &&
			(visible.right - visible.left < w - 1 || visible.bottom - visible.top < h - 1)) flag("possible-clipping");
		if (node.text && node.size && node.size < 12) flag("small-text", node.size);
		if (node.text && node.color && node.opacity === 1) {
			const a = luminance(node.color), b = luminance(node.background);
			const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
			if (ratio < (node.size >= 24 ? 3 : 4.5)) flag("possible-low-contrast", +ratio.toFixed(2));
		}
		if ((!node.active && !node.text) || !w || !h) continue;
		const group = siblings.get(parent) ?? [];
		const overlap = group.find((other) =>
			Math.min(x + w, other.x + other.w) - Math.max(x, other.x) > 2 &&
			Math.min(y + h, other.y + other.h) - Math.max(y, other.y) > 2);
		if (overlap) flag("possible-overlap", overlap.target || overlap.text || overlap.kind);
		group.push(node);
		siblings.set(parent, group);
	}
	return { issueCount: issues.length, issues: issues.slice(0, 100) };
}

export function compare(before, after) {
	const index = (tree) => new Map(tree.nodes.map((node, i) => [node.target ? "#" + node.target : node.kind + ":" + i, node]));
	const old = index(before), next = index(after);
	const changed = [];
	for (const [key, node] of next) {
		const prior = old.get(key);
		if (!prior) continue;
		const fields = [...new Set([...Object.keys(node), ...Object.keys(prior)])].filter((k) => !isDeepStrictEqual(node[k], prior[k]));
		if (fields.length) changed.push({ key, fields });
	}
	return {
		viewport: [[before.width, before.height], [after.width, after.height]],
		incomplete: before.truncated || after.truncated,
		issueCounts: [audit(before).issueCount, audit(after).issueCount],
		added: [...next.keys()].filter((key) => !old.has(key)),
		removed: [...old.keys()].filter((key) => !next.has(key)),
		changed,
	};
}
