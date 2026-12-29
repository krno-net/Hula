// Turn sampled frames into a readable account of what moved, how it eased and what looks wrong.
const FRAME_MS = 1000 / 60;

/** Map.groupBy, which needs Node 21. */
export function groupBy(items, keyOf) {
	const groups = new Map();
	for (const item of items) {
		const key = keyOf(item);
		if (groups.has(key)) groups.get(key).push(item);
		else groups.set(key, [item]);
	}
	return groups;
}

const ms = (frames) => Math.round(frames * FRAME_MS);
const tidy = (value) => (typeof value === "number" ? Math.round(value * 100) / 100 : value);
const geometry = new Set(["x", "y", "w", "h"]);

/** Property name to its value in a sampled node. Each one can be animated by CSS. */
const properties = {
	x: (n) => n.x, y: (n) => n.y, w: (n) => n.w, h: (n) => n.h,
	opacity: (n) => n.opacity, rotation: (n) => n.rotation, scale: (n) => n.scale, radius: (n) => n.radius,
	background: (n) => (n.fillAlpha ? n.fill : undefined), "background alpha": (n) => n.fillAlpha,
	color: (n) => n.ink, "text alpha": (n) => n.inkAlpha, border: (n) => n.stroke?.color, "border width": (n) => n.stroke?.width,
	"text size": (n) => n.size, scroll: (n) => n.scrollY,
};

const power = (n) => (t) => t ** n;
const mirror = (curve) => (t) => 1 - curve(1 - t);
const both = (curve) => (t) => (t < 0.5 ? curve(2 * t) / 2 : 1 - curve(2 - 2 * t) / 2);
const quad = power(2), cubic = power(3), quint = power(5);
const curves = {
	linear: (t) => t, "ease-out": mirror(quad), "ease-in": quad, "ease-in-out": both(quad),
	"strong ease-out": mirror(cubic), "strong ease-in": cubic, "strong ease-in-out": both(cubic), "very strong ease-out": mirror(quint),
};

function rgb(value) {
	return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
}

/** How far along its own change a value is: 0 at the start, 1 at the end, above 1 when it overshoots. */
function progress(value, from, to) {
	if (typeof from === "number") return (value - from) / (to - from);
	const [a, b, c] = [from, to, value].map(rgb);
	const length = a.reduce((sum, part, i) => sum + (b[i] - part) ** 2, 0);
	return length ? a.reduce((sum, part, i) => sum + (c[i] - part) * (b[i] - part), 0) / length : 1;
}

function nameCurve(points, tolerance) {
	let best = { name: "custom", error: tolerance };
	for (const [name, curve] of Object.entries(curves)) {
		const error = Math.sqrt(points.reduce((sum, [t, p]) => sum + (p - curve(t)) ** 2, 0) / points.length);
		if (error < best.error) best = { name, error };
	}
	return best.name;
}

export function label(node) {
	const classes = node.classes?.trim().split(/\s+/).slice(0, 2).join(".");
	const base = node.tag ? node.tag + (node.id ? "#" + node.id : "") + (classes ? "." + classes : "") : node.kind;
	return node.text ? `${base} "${node.text.length > 32 ? node.text.slice(0, 31) + "…" : node.text}"` : base;
}

/** True when a parent that moved or resized fully explains this element's place on both axes. */
function followsParent(track, tracks) {
	const { first } = track;
	const parent = tracks.get(first.parent);
	if (!parent) return false;
	const near = (a, b) => Math.abs(a - b) < 0.75;
	const start = parent.at(track.start) ?? parent.first;
	const axis = (place, size) => {
		const checks = [
			(p, n) => near(n[place], p[place] + first[place] - start[place]) && near(n[size], first[size]),
			(p, n) => {
				const k = start[size] ? p[size] / start[size] : 1;
				return near(n[place], p[place] + (first[place] - start[place]) * k) && near(n[size], first[size] * k);
			},
		];
		return checks.some((check) => track.points.every(({ frame, node }) => {
			const p = parent.at(frame);
			return p && check(p, node);
		}));
	};
	return axis("x", "w") && axis("y", "h");
}

const draws = (node) => Boolean(node.text || node.image || node.fillAlpha || node.stroke);

/** True when a visible container appeared or left in the same frame, so naming the container is enough. */
function cameWithParent(track, tracks) {
	for (let at = tracks.get(track.first.parent); at; at = tracks.get(at.first.parent)) {
		if (at.start !== track.start || at.gone !== track.gone) return false;
		if (draws(at.first)) return true;
	}
	return false;
}

function readTracks(samples) {
	const tracks = new Map();
	const last = samples.at(-1);
	for (const { frame, nodes } of samples) {
		for (const node of nodes) {
			let track = tracks.get(node.key);
			if (!track) {
				track = {
					first: node, start: frame, points: [], end: undefined,
					at(when) {
						return this.points.findLast((point) => point.frame <= when)?.node;
					},
				};
				tracks.set(node.key, track);
			}
			track.points.push({ frame, node });
			track.seen = frame;
		}
	}
	for (const track of tracks.values()) if (track.seen !== last?.frame) track.gone = samples[samples.findIndex(({ frame }) => frame === track.seen) + 1].frame;
	return tracks;
}

function countTurns(values, least) {
	let turns = 0, direction = 0, extreme = values[0];
	for (const value of values) {
		const step = value - extreme;
		if (step * direction > 0) extreme = value;
		else if (Math.abs(step) > least) {
			if (direction) turns++;
			direction = Math.sign(step);
			extreme = value;
		}
	}
	return turns;
}

const stillFrames = 8;
const hiddenBelow = 0.02;

/** The changes of one property. A pause between two moves makes them two changes, not one slow one. */
function readChanges(track, property, frames, endless) {
	const read = properties[property];
	const values = track.points.map(({ frame, node }) => ({ frame, value: read(node), shown: node.opacity > hiddenBelow })).filter(({ value }) => value !== undefined);
	const moves = values.map((item, i) => ({ ...item, i })).filter(({ value, i }) => i && value !== values[i - 1].value);
	if (!moves.length) return [];
	const first = values[0].value;
	const distance = (a, b) => (typeof a === "number" ? Math.abs(a - b) : Math.hypot(...rgb(a).map((part, i) => part - rgb(b)[i])));
	const plain = values.map(({ value }) => (typeof value === "number" ? value : distance(value, first)));
	const range = Math.max(...plain) - Math.min(...plain);
	// Whole-pixel steps on top of a scale wobble by less than a pixel. That is not a change of direction.
	const least = geometry.has(property) ? 1 : range * 0.02;
	if (typeof first === "number" && range < (geometry.has(property) ? 0.5 : 0.004) && !countTurns(plain, least)) return [];

	// Small steps with gaps are one slow move that shows as stepping.
	const parts = [];
	for (const move of moves) {
		const last = parts.at(-1)?.at(-1);
		if (last && (move.frame - last.frame <= stillFrames || distance(move.value, values[move.i - 1].value) <= least)) parts.at(-1).push(move);
		else parts.push([move]);
	}
	const changes = parts.map((part) => {
		const begin = part[0].i - 1, finish = part.at(-1).i;
		const slice = values.slice(begin, finish + 1);
		if (property !== "opacity" && !slice.some(({ shown }) => shown)) return;
		const start = part[0].frame - 1, end = part.at(-1).frame, span = end - start;
		const from = slice[0].value, to = slice.at(-1).value;
		const change = { property, from: tidy(from), to: tidy(to), startMs: ms(start), durationMs: ms(span), running: end >= frames - 1 };
		if (part.length === 1) return { ...change, instant: true, series: [] };
		const line = plain.slice(begin, finish + 1);
		const turns = countTurns(line, least);
		const far = slice.reduce((best, { value }) => (distance(value, from) > distance(best, from) ? value : best), from);
		const back = distance(from, to) <= (turns ? least : 0);
		if (turns > 1 || (change.running && (endless || back))) return { ...change, ...reach(slice, from, far), repeats: true, series: [] };
		if (back) return { ...change, back: tidy(far), series: [] };
		const at = (frame) => slice.findLast((item) => item.frame <= frame)?.value ?? from;
		const series = Array.from({ length: span + 1 }, (_, i) => [i / span, progress(at(start + i), from, to)]);
		const peak = Math.max(...series.map(([, p]) => p));
		const low = Math.min(...series.map(([, p]) => p));
		if (peak > 1.01) change.overshoot = Math.round((peak - 1) * 100) + "%";
		else if (low < -0.01) change.windup = Math.round(-low * 100) + "%";
		else change.easing = nameCurve(series, geometry.has(property) ? 0.06 + 0.5 / Math.max(...line.map((value) => Math.abs(value - line[0]))) : 0.06);
		return { ...change, series };
	}).filter(Boolean);
	// The same move again after a rest is a loop with a pause.
	const again = changes.some((change, i) => changes.slice(0, i).some(({ from, to }) => from === change.from && to === change.to));
	if (!again) return changes;
	const { startMs } = changes[0], last = changes.at(-1);
	const far = values.reduce((best, { value }) => (distance(value, first) > distance(best, first) ? value : best), first);
	return [{ property, from: tidy(first), to: last.to, startMs, durationMs: last.startMs + last.durationMs - startMs, running: last.running, ...reach(values, first, far), repeats: true, series: [] }];
}

/** The two ends of a loop. */
function reach(items, from, far) {
	if (typeof from !== "number") return { low: from, high: far };
	const numbers = items.map(({ value }) => value);
	return { low: tidy(Math.min(...numbers)), high: tidy(Math.max(...numbers)) };
}

/** True when a new element is drawn in the place of one that left, in the same frame. */
function isReplaced(track, tracks) {
	const { visible: old } = track.points.at(-1).node;
	return [...tracks.values()].some(({ start, first }) => start === track.gone && draws(first) &&
		Math.max(Math.min(old.x + old.w, first.visible.x + first.visible.w) - Math.max(old.x, first.visible.x), 0) *
		Math.max(Math.min(old.y + old.h, first.visible.y + first.visible.h) - Math.max(old.y, first.visible.y), 0) > old.w * old.h * 0.5);
}

/** `wanted` names the elements to report even when a parent carries them. With `calm`, instant changes are right. */
export function analyse({ samples: all, frames, marks = [], moving: tweens = [] }, { wanted, calm = false } = {}) {
	// A remount replaces every element. The film is about the new ones.
	const fresh = marks.findLast(({ step }) => step === "remount")?.frame ?? -1;
	const samples = all.filter(({ frame }) => frame > fresh);
	const tracks = readTracks(samples);
	const elements = [];
	const issues = [];
	let followers = 0;
	const flag = (rule, node, detail) => issues.push({ rule, element: label(node), detail });
	const first = samples[0]?.frame ?? 0;
	const loops = new Set(tweens.filter(({ endless }) => endless).map(({ key }) => key));
	for (const [key, track] of tracks) {
		const appears = track.start > first ? ms(track.start) : undefined;
		const leaves = track.gone ? ms(track.gone) : undefined;
		const all = Object.keys(properties).flatMap((property) => readChanges(track, property, frames, loops.has(key)));
		if (wanted && (!wanted.has(key) || (!track.first.tag && !draws(track.first)))) continue;
		const inherited = !wanted && all.some(({ property }) => geometry.has(property) || property === "scale" || property === "text size") && followsParent(track, tracks);
		const parent = tracks.get(track.first.parent);
		const changes = all.filter(({ property, from, to }) => {
			if (inherited && (geometry.has(property) || property === "scale" || property === "text size" || property === "radius")) return false;
			// Group opacity applies to everything inside.
			return !(property === "opacity" && parent && readChanges(parent, "opacity", frames).some((above) => above.from === from && above.to === to));
		});
		if (inherited && !changes.length) followers++;
		if (!changes.length && ((appears === undefined && leaves === undefined) || cameWithParent(track, tracks))) continue;
		elements.push({
			key, node: track.points.at(-1).node, appears, leaves, changes,
			drawn: draws(track.first) && track.points.some(({ node }) => node.opacity > hiddenBelow), replaced: leaves !== undefined && isReplaced(track, tracks),
		});
	}

	const animated = elements.filter(({ changes }) => changes.some(({ instant }) => !instant));
	for (const { node, changes, appears, leaves, drawn, replaced } of elements) {
		// aria-hidden marks decoration, which may drift slowly on purpose.
		if (node.hidden || !(node.visible.w > 0 && node.visible.h > 0)) continue;
		const moving = changes.filter(({ instant }) => !instant);
		const own = (name) => moving.find(({ property }) => property === name);
		for (const change of moving) {
			const { property, from, to, durationMs, repeats, back, running, easing } = change;
			if (repeats || back !== undefined) continue;
			if (running) flag("unfinished", node, `${property} still changes when the film ends. Record longer, or check for an animation that never settles.`);
			// A spinner that is taken away before its second turn is still a spinner.
			else if (durationMs > 500 && property !== "scroll" && !(property === "rotation" && leaves !== undefined)) flag("slow", node, `${property} takes ${durationMs} ms.`);
			const travel = geometry.has(property) ? Math.abs(to - from) : 0;
			const steps = durationMs / FRAME_MS;
			if (travel >= 2 && durationMs > 250 && travel / steps < 0.4) {
				flag("stepping", node, `${property} moves ${tidy(travel)} px in ${durationMs} ms. It shows as a jump every ${Math.round(durationMs / travel)} ms.`);
			}
			if (easing?.endsWith("ease-in") && !easing.includes("out") && (appears !== undefined || own("opacity")?.to > own("opacity")?.from)) {
				flag("slow-start", node, `${property} enters with ${easing}.`);
			}
			if (geometry.has(property) && !running && leaves === undefined && Math.abs(to - Math.round(to)) > 0.05) {
				flag("ends-between-pixels", node, `${property} ends at ${to}.`);
			}
		}
		const size = own("text size");
		if (size && !size.repeats && size.back === undefined) flag("text-resizes", node, `Text is drawn at a new size on most frames (${size.from} to ${size.to}).`);
		const scale = own("scale");
		if (scale && !scale.repeats && Math.min(scale.from, scale.to) / Math.max(scale.from, scale.to) < 0.8 && node.w > 48) flag("large-scale", node, `Scales from ${scale.from} to ${scale.to}.`);
		if (calm) continue;
		if (!moving.length && animated.length) {
			// A line that says something longer starts further left when it is centered.
			const reworded = node.text && changes.some(({ property }) => property === "w");
			const jump = changes.find(({ property, from, to }) => ((property === "x" && !reworded) || property === "y") && Math.abs(to - from) > 8);
			if (jump && appears === undefined) flag("jumps", node, `${jump.property} goes from ${jump.from} to ${jump.to} in one frame while other parts animate.`);
		}
		if (leaves !== undefined && drawn && !replaced && node.opacity > hiddenBelow && !moving.length && node.w * node.h > 2000) flag("vanishes", node, "Disappears in one frame.");
	}
	const resized = animated.filter(({ node, changes }) => !node.hidden && changes.some(({ property, repeats }) => !repeats && (property === "w" || property === "h")));
	const pushed = animated.filter(({ changes }) => changes.every(({ property }) => geometry.has(property))).length;
	if (resized.length && pushed > 6) issues.push({ rule: "reflow", element: label(resized[0].node), detail: `Animating its size moves ${pushed} elements on every frame.` });

	const changed = elements.flatMap(({ changes, appears, leaves }) => [...changes.map(({ startMs }) => startMs), ...[appears, leaves].filter((value) => value !== undefined)]);
	const ended = elements.flatMap(({ changes, appears, leaves }) => [...changes.filter(({ repeats }) => !repeats).map(({ startMs, durationMs }) => startMs + durationMs), ...[appears, leaves].filter((value) => value !== undefined)]);
	return {
		lengthMs: ms(frames), steps: marks.map(({ frame, step }) => ({ atMs: ms(frame), step })),
		firstChangeMs: changed.length ? Math.min(...changed) : undefined, lastChangeMs: ended.length ? Math.max(...ended) : undefined,
		elements, followers, issues,
	};
}

/** Evenly spread frames that always include the state just before the change and the final one. */
export function pickFrames({ firstChangeMs, lastChangeMs, lengthMs, elements }, count) {
	const loops = elements.some(({ changes }) => changes.some(({ repeats, running }) => repeats || running));
	const from = firstChangeMs ?? 0;
	const to = loops || lastChangeMs === undefined ? lengthMs : lastChangeMs;
	const start = Math.round(from / FRAME_MS), end = Math.max(Math.round(to / FRAME_MS), start + 1);
	return [...new Set(Array.from({ length: count }, (_, i) => Math.round(start + ((end - start) * i) / (count - 1))))];
}

function describe({ property, from, to, startMs, durationMs, easing, overshoot, windup, instant, repeats, back, low, high, running }) {
	if (instant) return `${property} ${from} -> ${to} at once at ${startMs} ms`;
	if (repeats) return `${property} repeats between ${low ?? from} and ${high ?? to}`;
	if (back !== undefined) return `${property} ${from} -> ${back} and back, ${startMs} to ${startMs + durationMs} ms`;
	const shape = overshoot ? `overshoots ${overshoot}` : windup ? `pulls back ${windup} first` : easing;
	return `${property} ${from} -> ${to}, ${startMs} to ${startMs + durationMs} ms (${durationMs} ms, ${shape})${running ? ", still running" : ""}`;
}

export function motionText(report, limit = 24) {
	const lines = [`Film: ${report.lengthMs} ms at 60 frames per second.`];
	for (const { atMs, step } of report.steps) lines.push(`  ${atMs} ms: ${step}`);
	if (!report.elements.length) return [...lines, "Nothing changed. Check that the step reached the right element and that its CSS has a transition or animation."].join("\n");
	const shown = report.elements.filter(({ changes, drawn, appears, leaves }) => changes.some(({ instant }) => !instant) || (drawn && (changes.length || appears !== undefined || leaves !== undefined)));
	const order = (element) => (element.changes.some(({ instant }) => !instant) ? 0 : 1);
	shown.sort((a, b) => order(a) - order(b));
	for (const { node, appears, leaves, changes } of shown.slice(0, limit)) {
		const life = [appears !== undefined && `appears at ${appears} ms`, leaves !== undefined && `gone at ${leaves} ms`].filter(Boolean);
		lines.push(`${label(node)}${life.length ? ` (${life.join(", ")})` : ""}`, ...changes.slice(0, 8).map((change) => "  " + describe(change)));
	}
	if (shown.length > limit) lines.push(`${shown.length - limit} more elements changed.`);
	if (report.followers) lines.push(`${report.followers} elements moved along with a parent.`);
	lines.push(...issueText(report.issues, "Motion findings"));
	return lines.join("\n");
}

// Said once per rule, after the places it applies to.
const fixes = {
	"small-text": "Use at least 12, and 14 or more for text people must read. Roblox counts the whole line height, so 14 looks like 11 px on the web.",
	"small-target": "Pointer targets need 24 x 24 or more. On phones, fingers need about 44 x 44.",
	"text-cut": "Let it wrap, shorten it or widen the box.",
	"long-lines": "Limit the width to 60 to 75 letters.",
	"off-centre": "Make both sizes even or both odd.",
	"uneven-rounding": "Pick a container size that divides evenly.",
	"between-pixels": "Roblox snaps each edge, so equal parts can differ by a pixel. Fix the first parent that has a fraction.",
	slow: "Most interface motion reads best between 120 and 300 ms.",
	stepping: "Roblox draws whole pixels. Shorten it, move further or fade instead.",
	"slow-start": "Use ease-out so it responds at once.",
	"ends-between-pixels": "A drawn edge can sit a pixel off from its neighbours.",
	"unknown-icon": "Use a name from the css guide, or register your own image.",
	collapsed: "Give the grid columns that Hula supports, or give the box a size.",
	"off-screen": "Let the list scroll with overflow-y: auto and a limited height, or lay it out for this size.",
	stacked: "Check the container's display and columns, or place them with position: absolute if this is intended.",
	covered: "Give the content a higher z-index, or place the cover behind it.",
	"text-resizes": "Text jitters while its size changes. Scale a small amount, or fade it instead.",
	"large-scale": "Starting near 0.95 looks steadier.",
	vanishes: "Give it a short exit, or confirm that this is intended.",
	reflow: "Moving or fading one layer costs less on phones.",
};

export function issueText(issues, title) {
	if (!issues.length) return [`${title}: none.`];
	const groups = groupBy(issues, ({ rule }) => rule);
	const lines = [`${title}: ${issues.length}.`];
	for (const [rule, group] of groups) {
		lines.push(...group.slice(0, 4).map(({ element, detail }) => `- [${rule}] ${element}: ${detail}`));
		if (group.length > 4) lines.push(`- [${rule}] ${group.length - 4} more of the same kind.`);
		if (fixes[rule]) lines.push(`  ${fixes[rule]}`);
	}
	return lines;
}
