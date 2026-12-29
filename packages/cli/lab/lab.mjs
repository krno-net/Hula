// One open preview: compile, run, look, act, film and review. The command line and the MCP server share it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { Browser } from "./browser.mjs";
import { ignoredCss } from "./css.mjs";
import { fontCss, loadFonts } from "./fonts.mjs";
import { Images } from "./images.mjs";
import { analyse, issueText, label, motionText, pickFrames } from "./motion.mjs";
import { Project, findEntry, lastChange, readSettings } from "./project.mjs";
import { inventory, review } from "./review.mjs";
import { around, boxesOf, filmSheet, focus, screenPage, sizesSheet } from "./sheet.mjs";
import { parseSize, parseSteps } from "./steps.mjs";

const callTimeout = 60000;
const maxText = 14000;
const checkZoom = (zoom) => {
	if (zoom !== undefined && !(zoom >= 1 && zoom <= 8)) throw new Error("Zoom must be between 1 and 8.");
};
const tidy = (value) => Math.round(value * 100) / 100;

/** The emulated client in its own thread, so a project that hangs can be stopped. */
class Client {
	#worker;
	#pending;
	#sequence = 0;
	/** True once the worker has ended, for whatever reason. */
	stopped = false;

	constructor() {
		this.#worker = new Worker(new URL("./out/runtime.mjs", import.meta.url), { env: {}, stdout: true, stderr: true });
		this.#worker.on("message", ({ id, result, ...failure }) => {
			if (this.#pending?.id !== id) return;
			const { resolve, reject } = this.#pending;
			if (result) resolve(result);
			else reject(new Error([failure.error, failure.line, ...(failure.output ?? [])].filter(Boolean).join("\n")));
		});
		this.#worker.on("error", (error) => this.#pending?.reject(error));
		this.#worker.once("exit", () => {
			this.stopped = true;
			this.#pending?.reject(new Error("The preview stopped by itself. It may have run out of memory. The next call opens it again."));
		});
	}

	async call(method, params) {
		const id = ++this.#sequence;
		let timer;
		try {
			return await new Promise((resolve, reject) => {
				timer = setTimeout(() => {
					reject(new Error("The preview did not answer for a minute and was stopped. Look for an endless loop. The next call opens it again."));
					void this.close();
				}, callTimeout);
				this.#pending = { id, resolve, reject };
				this.#worker.postMessage({ id, method, params });
			});
		} finally {
			clearTimeout(timer);
			this.#pending = undefined;
		}
	}

	close() {
		return this.#worker.terminate();
	}
}

export class Lab {
	#cwd;
	#project;
	#client;
	#browser;
	#images;
	#fonts;
	#options;
	#changed;
	#state;
	#browserProblem;
	#supported;
	#ignored = [];

	constructor(cwd) {
		this.#cwd = resolve(cwd);
		this.#images = new Images(this.#cwd);
	}

	async open({ entry, preview, size = "desktop", scale = 1, theme = "dark", reducedMotion = false, picture = true } = {}) {
		if (scale !== "auto" && !(scale >= 0.5 && scale <= 3)) throw new Error("Scale is auto or a number from 0.5 to 3.");
		this.#options = { entry, preview, size, scale, theme, reducedMotion };
		await this.#start();
		return this.#show(this.#summary(), { picture, issues: true });
	}

	/** Open from the first state. After a failure there is no preview, so an old screen is never shown for new code. */
	async #start() {
		await this.#client?.close();
		this.#client = undefined;
		const { entry, preview, size, scale, theme, reducedMotion } = this.#options ?? {};
		const [width, height] = parseSize(size ?? "desktop");
		const settings = readSettings(this.#cwd);
		this.#project ??= new Project(this.#cwd);
		this.#changed = lastChange(this.#cwd);
		const { file, mode } = findEntry(this.#cwd, entry ?? settings.entry);
		const compiled = this.#project.compile(file);
		const sheets = this.#project.styles(settings.styles);
		this.#fonts = loadFonts(JSON.stringify([sheets.styles, Object.values(compiled.modules).map(({ code }) => code)]));
		this.#images.restart();
		const client = this.#client = new Client();
		try {
			const opened = await client.call("open", {
				project: { ...compiled, ...sheets }, fonts: this.#fonts.faces.map(({ file: _, ...face }) => face),
				mode, preview, className: theme === "light" ? "" : theme, scale, width, height, reducedMotion,
			});
			this.#supported = opened.supported;
			this.#ignored = ignoredCss(sheets.styles, this.#supported);
			await this.#update(opened);
		} catch (error) {
			await client.close();
			this.#client = undefined;
			throw error;
		}
	}

	async #update(state) {
		const found = await this.#images.resolve(state.nodes);
		this.#state = found ? { ...state, ...(await this.#client.call("images", found)), output: state.output, moving: state.moving } : state;
		return this.#state;
	}

	/** Open on first use, restyle after CSS edits and reopen after code edits. */
	async #ready() {
		if (!this.#client || this.#client.stopped) {
			this.#options ??= {};
			await this.#start();
			return "Opened the preview.";
		}
		const now = lastChange(this.#cwd);
		const before = this.#changed;
		if (now.code !== before.code) {
			await this.#start();
			return "Your code changed, so the preview was reopened from its first state.";
		}
		if (now.css === before.css) return;
		const sheets = this.#project.styles(readSettings(this.#cwd).styles);
		await this.#update(await this.#client.call("restyle", sheets));
		this.#changed = now;
		this.#ignored = ignoredCss(sheets.styles, this.#supported);
		return "Your CSS changed and was applied without losing state.";
	}

	/** After the steps, the picture shows the whole screen or one element. */
	async act({ steps, target, zoom, picture = true }) {
		checkZoom(zoom);
		const note = await this.#ready();
		const parsed = parseSteps(steps);
		if (!parsed.length) throw new Error("Give at least one step, such as \"click Save\".");
		const before = this.#state.nodes;
		const { done, failed } = await this.#update(await this.#client.call("act", { steps: parsed }));
		const problem = failed && `Step ${done.length + 1} failed and the rest were skipped: ${failed}`;
		let view, lost;
		try {
			if (picture) view = await this.#view(target, zoom);
		} catch (error) {
			// The steps are done, so their report still counts.
			lost = `The picture shows the whole screen. ${error.message}`;
		}
		const shown = await this.#show([note, ...done.map((line) => "Did: " + line), problem, ...difference(before, this.#state.nodes), this.#summary(), lost], { picture, view, issues: true });
		return { ...shown, problem };
	}

	async look({ target, zoom, marks = false } = {}) {
		checkZoom(zoom);
		const note = await this.#ready();
		const { nodes, width, height } = this.#state;
		const { clip, scale } = await this.#view(target, zoom);
		const issues = marks ? review(this.#state, this.#images.missing) : [];
		const marked = issues.map(({ element }) => nodes.find((node) => label(node) === element)).filter(Boolean).slice(0, 20);
		return {
			text: [note, `Screen ${width} x ${height}${target ? `, showing ${Math.round(clip.x)},${Math.round(clip.y)} ${Math.round(clip.width)} x ${Math.round(clip.height)}` : ""} at ${tidy(scale)}x.`,
				...issues.filter(({ element }) => marked.some((node) => label(node) === element)).map(({ rule, element, detail }, i) => `${i + 1}. [${rule}] ${element}: ${detail}`)].filter(Boolean).join("\n"),
			image: await this.#picture(screenPage(this.#state.html, this.#state, marked), width, height, { clip, scale }),
		};
	}

	/** The part of the screen to draw, and how large. */
	async #view(target, zoom = 1) {
		const { width, height } = this.#state;
		let clip = { x: 0, y: 0, width, height };
		if (target) {
			const node = await this.#find(target);
			clip = around([node], this.#state, 12);
			if (!clip) throw new Error(`${label(node)} is outside the screen. Scroll to it first.`);
		}
		return { clip, scale: Math.min(zoom, 1568 / clip.width, 1568 / clip.height) };
	}

	async film({ steps, before, ms = 600, frames = 8, target, zoom }) {
		checkZoom(zoom);
		const note = await this.#ready();
		if (!Number.isInteger(ms) || ms < 50 || ms > 5000) throw new Error("A film lasts 50 to 5000 ms.");
		if (!Number.isInteger(frames) || frames < 2 || frames > 24) throw new Error("Show between 2 and 24 frames.");
		let film;
		try {
			film = await this.#client.call("film", { before: parseSteps(before), steps: parseSteps(steps), ms });
		} catch (error) {
			// Earlier steps may have changed the screen.
			if (!this.#client.stopped) await this.#update(await this.#client.call("report"));
			throw error;
		}
		await this.#update(film);
		// It can be gone when the film ends, so look through every frame.
		const node = target && await this.#find(target, film.samples);
		const wanted = node && family(film.samples, node);
		const report = analyse(film, { wanted, calm: this.#options.reducedMotion });
		const { width, height } = this.#state;
		const viewport = { width, height };
		const area = (node && (around(boxesOf(film.samples, new Set([node.key])), viewport, 12) ?? around(boxesOf(film.samples, wanted), viewport, 12))) || (zoom ? { x: 0, y: 0, ...viewport } : focus(report.elements, film.samples, viewport));
		const sheet = filmSheet({ painted: film.painted, picked: pickFrames(report, frames), area, viewport, report, zoom });
		const image = await this.#picture(sheet.html, sheet.width, sheet.height, zoom ? { scale: 1 } : {});
		return { text: this.#limit([note, motionText(report), this.#notes()]), image, issueCount: report.issues.length };
	}

	async inspect({ target, all = false } = {}) {
		const note = await this.#ready();
		const { nodes, width, height } = this.#state;
		const root = target ? await this.#find(target) : undefined;
		return { text: this.#limit([note, `Screen ${width} x ${height}. Position and size are in pixels, with fractions kept.`, ...tree(nodes, root, all)]) };
	}

	/** Review the current entry at several sizes, from a fresh start at each one. */
	async check({ sizes = ["mobile", "tablet", "desktop"], steps } = {}) {
		if (!Array.isArray(sizes) || !sizes.length || sizes.length > 6) throw new Error("Check one to six sizes.");
		const parsed = parseSteps(steps);
		sizes.forEach(parseSize);
		this.#options ??= {};
		const original = this.#options;
		const lines = [], screens = [];
		let count = 0;
		try {
			for (const size of sizes) {
				this.#options = { ...original, size };
				await this.#start();
				if (parsed.length) {
					const { failed } = await this.#update(await this.#client.call("act", { steps: parsed }));
					if (failed) lines.push(`${size}: a step failed. ${failed}`);
				}
				const issues = review(this.#state, this.#images.missing);
				count += issues.length;
				const { width, height, html, output } = this.#state;
				lines.push(...issueText(issues, `${size} (${width} x ${height})`), ...(output?.length ? ["Output:", ...output.map((line) => "  " + line)] : []), "");
				screens.push({ name: `${size} ${width} x ${height}`, width, height, html });
			}
		} finally {
			this.#options = original;
		}
		const sheet = sizesSheet(screens);
		const image = await this.#picture(sheet.html, sheet.width, sheet.height);
		const { textSizes, weights, textColors, surfaces, radii } = inventory(this.#state.nodes);
		lines.push(`In use: text sizes ${textSizes.join(", ")}; weights ${weights.join(", ")}; radii ${radii.join(", ") || "none"}; text colours ${textColors.join(" ")}; surfaces ${surfaces.join(" ")}.`);
		await this.#start();
		this.#state.output = [];
		return { text: this.#limit([...lines, "These checks find measurable defects. Judge hierarchy, balance and tone in the picture yourself.", this.#notes()]), image, issueCount: count };
	}

	/** The worker matches targets, so a step and a look always mean the same element. */
	async #find(target, samples) {
		const { key } = await this.#client.call("find", { target, inFilm: Boolean(samples) });
		const isIt = (node) => node.key === key;
		return this.#state.nodes.find(isIt) ?? samples.findLast(({ nodes }) => nodes.some(isIt)).nodes.find(isIt);
	}

	#summary() {
		const { width, height, nodes, settled, moving } = this.#state;
		const loops = moving.map(({ key }) => nodes.find((node) => node.key === key)).filter(Boolean).map(label);
		const motion = settled === false ? `Something is still moving${loops.length ? ": " + [...new Set(loops)].slice(0, 4).join(", ") : ""}.` : undefined;
		return [`Screen ${width} x ${height}, ${nodes.length} objects.`, motion].filter(Boolean).join(" ");
	}

	#notes() {
		const { output, stalled } = this.#state;
		const lines = this.#ignored.length ? ["CSS that Hula ignores:", ...this.#ignored.slice(0, 12)] : [];
		// Said once per edit, not with every picture.
		this.#ignored = [];
		if (output?.length) lines.push("Output:", ...output.map((line) => "  " + line));
		if (stalled) lines.push(`${stalled} callbacks stopped at a wait the lab cannot resume. A wait works in functions and arrow functions, also through props and pcall. It cannot be resumed in a component body, a method or a default export.`);
		if (this.#fonts.source !== "Studio fonts") lines.push(`Text uses ${this.#fonts.source}. Line breaks can differ in Roblox.`);
		return lines.join("\n");
	}

	async #show(text, { picture, view, issues }) {
		const { width, height, html } = this.#state;
		const found = issues ? review(this.#state, this.#images.missing) : [];
		const image = picture ? await this.#picture(screenPage(html, this.#state), width, height, view) : undefined;
		return { text: this.#limit([text, ...issueText(found, "Findings"), this.#notes()].flat()), image, issueCount: found.length };
	}

	#limit(lines) {
		const text = [...lines.filter(Boolean), this.#browserProblem].filter(Boolean).join("\n");
		return text.length > maxText ? text.slice(0, maxText) + "\nCut here. Ask for one target to see the rest." : text;
	}

	async #picture(html, width, height, options = {}) {
		const scale = options.scale ?? Math.min(1, 1568 / Math.max(width, height));
		try {
			this.#browser ??= await Browser.open();
			await this.#browser.prepare("*{box-sizing:border-box}html,body{margin:0;background:#17181b}.cg-badge{display:none}" + fontCss(this.#fonts.faces));
			const image = await this.#browser.picture(html, width, height, { ...options, scale, pictures: this.#images.pictures });
			this.#browserProblem = undefined;
			return image;
		} catch (error) {
			await this.#browser?.close();
			this.#browser = undefined;
			this.#browserProblem = `No picture: ${error.message}`;
		}
	}

	async close() {
		await this.#browser?.close();
		this.#browser = undefined;
		await this.#client?.close();
		this.#client = undefined;
	}
}

/** An element, everything inside it and the wrappers Hula adds around it. */
function family(samples, node) {
	const keys = new Set([node.key]);
	for (const { nodes } of samples) {
		const byKey = new Map(nodes.map((item) => [item.key, item]));
		for (let at = byKey.get(byKey.get(node.key)?.parent); at && !at.tag; at = byKey.get(at.parent)) keys.add(at.key);
		// Parents are listed before their children.
		for (const item of nodes) if (keys.has(item.parent) && item.key !== node.key && within(item, byKey.get(node.key), byKey)) keys.add(item.key);
	}
	return keys;
}

function difference(before, after) {
	const old = new Map(before.map((node) => [node.key, node]));
	const now = new Set(after.map(({ key }) => key));
	const named = (list) => [...new Set(list.filter(({ tag, text, w, h }) => (tag || text) && w > 0 && h > 0).map(label))];
	const appeared = named(after.filter(({ key }) => !old.has(key)));
	const left = named(before.filter(({ key }) => !now.has(key)));
	// React can rebuild an element that looks the same. That is not a change on screen.
	const only = (list, other) => list.filter((name) => !other.includes(name)).slice(0, 12).join(", ");
	const added = only(appeared, left), removed = only(left, appeared);
	const words = after.filter((node) => old.has(node.key) && node.text !== old.get(node.key).text).slice(0, 8).map((node) => `"${old.get(node.key).text ?? ""}" to "${node.text ?? ""}"`).join(", ");
	const lines = [added && `Appeared: ${added}`, removed && `Went away: ${removed}`, words && `Text changed: ${words}`].filter(Boolean);
	return lines.length ? lines : ["No element appeared, went away or changed its text."];
}

function tree(nodes, root, all) {
	const byKey = new Map(nodes.map((node) => [node.key, node]));
	const listed = nodes.filter((node) => (all || node.tag || node.text || node.image) && (!root || within(node, root, byKey)));
	const depth = (node) => {
		let count = 0;
		for (let at = byKey.get(node.parent); at; at = byKey.get(at.parent)) if (listed.includes(at)) count++;
		return count;
	};
	return listed.map((node) => {
		const facts = [`${tidy(node.x)},${tidy(node.y)} ${tidy(node.w)}x${tidy(node.h)}`];
		if (node.fillAlpha > 0.02) facts.push(`fill ${node.fill}${node.fillAlpha < 1 ? " " + tidy(node.fillAlpha) : ""}`);
		if (node.stroke) facts.push(`border ${node.stroke.width} ${node.stroke.color}`);
		if (node.radius) facts.push(`radius ${tidy(node.radius)}`);
		if (node.text) facts.push(`text ${node.size}/${node.weight} ${node.ink} ${node.align?.toLowerCase()}`);
		if (node.image) facts.push(node.image);
		if (node.opacity < 1) facts.push(`opacity ${tidy(node.opacity)}`);
		if (node.rotation) facts.push(`rotated ${tidy(node.rotation)}`);
		if (node.scrollMax) facts.push(`scrolled ${tidy(node.scrollY)} of ${tidy(node.scrollMax)}`);
		if (node.disabled) facts.push("disabled");
		return `${"  ".repeat(Math.min(depth(node), 12))}${label(node)}  ${facts.join(", ")}`;
	});
}

function within(node, root, byKey) {
	for (let at = node; at; at = byKey.get(at.parent)) if (at === root) return true;
	return false;
}

export const topics = ["design", "pixels", "motion", "css"];
export function guide(topic) {
	if (!topics.includes(topic)) throw new Error(`Choose ${topics.join(", ")}.`);
	return { text: readFileSync(new URL(`./guide/${topic}.md`, import.meta.url), "utf8") };
}
