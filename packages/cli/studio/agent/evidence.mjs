// Two published layouts and one spare slot. Only replacing the index commits a capture.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createFile, projectCachePath, stat, withFileLock } from "../../dev/session-files.mjs";
import { limits } from "../protocol.mjs";
import { compare, validateLayout } from "./agent-report.mjs";

const slots = ["capture-0", "capture-1", "capture-2"];

export function evidenceDir(cwd) {
	const dir = join(projectCachePath(cwd), "evidence");
	const info = stat(dir);
	if (info && !info.isDirectory()) throw new Error("Expected a local agent cache directory.");
	return dir;
}

export function compareSaved(cwd) {
	const dir = evidenceDir(cwd);
	const { previous, current, revision } = history(dir);
	const before = read(dir, previous, "Take two agent snapshots or screenshots first.");
	const after = read(dir, current);
	if (history(dir).revision !== revision) throw new Error("Capture history changed. Retry compare.");
	return { source: "saved-studio-layouts", before: before.at, after: after.at,
		images: [before.png, after.png], ...compare(before.layout, after.layout) };
}

export function baseline(cwd) {
	const dir = evidenceDir(cwd);
	const { current, revision } = history(dir);
	return { ...read(dir, current), revision };
}

export function save(cwd, layout, { image, before } = {}) {
	const dir = evidenceDir(cwd);
	const at = new Date().toISOString();
	const data = JSON.stringify({ at, image: !!image, layout });
	if (Buffer.byteLength(data) > limits.maxResponseBytes) throw new Error("Studio layout exceeds the inspection budget.");
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const index = join(dir, "history.json");
	return withFileLock(index, "Agent evidence busy. Retry the capture.", publish => {
		const { current, previous, revision } = history(dir);
		if (before && before.revision !== revision) throw new Error("Snapshot baseline changed. Retry verify.");
		const next = slots.find(slot => slot !== current && slot !== previous);
		const snapshot = join(dir, next + ".json");
		const png = join(dir, next + ".png");
		// A stopped writer may have left uncommitted files in the spare slot.
		discard(dir, next);
		createFile(snapshot, data);
		try {
			if (image) createFile(png, image);
			publish(JSON.stringify({ revision: randomUUID(), current: next, previous: current }));
		} catch (error) {
			discard(dir, next);
			throw error;
		}
		// Once the index is visible a cleanup error must not invite a second capture.
		if (previous) {
			try {
				discard(dir, previous);
			} catch {
				console.warn("hula: saved the capture but could not remove the retired evidence files.");
			}
		}
		return { at, snapshot, ...(image && { imageSource: "studio-viewport-mirror", png }),
			...(before && { comparison: { before: before.at, after: at, ...compare(before.layout, layout) } }) };
	});
}

function history(dir) {
	const path = join(dir, "history.json");
	const info = stat(path);
	if (!info) {
		// Older CLIs used fixed names. Keep the last layout through the first rotation.
		const legacy = name => stat(join(dir, name + ".json")) ? name : undefined;
		return { current: legacy("current"), previous: legacy("previous") };
	}
	if (!info.isFile() || info.size > 256) throw new Error("Invalid evidence index.");
	const { current, previous, revision } = JSON.parse(readFileSync(path, "utf8"));
	if (!slots.includes(current) || previous === current || typeof revision !== "string" ||
		(previous !== undefined && previous !== "current" && !slots.includes(previous))) {
		throw new Error("Invalid evidence index.");
	}
	return { current, previous, revision };
}

function read(dir, name, missing = "Take an agent snapshot or screenshot first.") {
	if (!name) throw new Error(missing);
	const path = join(dir, name + ".json");
	const info = stat(path);
	if (!info?.isFile() || info.size > limits.maxResponseBytes) throw new Error(missing);
	const saved = JSON.parse(readFileSync(path, "utf8"));
	if (typeof saved.at !== "string" || saved.at.length > 32 || typeof saved.image !== "boolean") {
		throw new Error("Invalid saved snapshot.");
	}
	const png = join(dir, name + ".png");
	const image = saved.image && stat(png);
	return { layout: validateLayout(saved.layout), at: saved.at,
		png: image && image.isFile() && image.size > 0 && image.size <= limits.maxResponseBytes ? png : undefined };
}

function discard(dir, slot) {
	for (const ext of [".json", ".png"]) {
		const path = join(dir, slot + ext);
		const info = stat(path);
		if (!info) continue;
		if (!info.isFile()) throw new Error("Unexpected evidence file.");
		unlinkSync(path);
	}
}
