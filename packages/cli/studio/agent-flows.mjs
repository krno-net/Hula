// One opt-in sequence per project. Only store successful agent inputs, never replies or text.
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const recordModes = ["start", "stop", "status", "clear"];
export const devices = ["fit", "mobile", "tablet", "desktop"];
const inputs = ["hover", "click", "scroll", "drag", "key"];
const maxSteps = 32;
const duration = 10 * 60 * 1000;

export async function runFlow(dir, args, parse, send) {
	const cmd = parse(args);
	const path = join(dir, "recording.json");
	if (cmd.action === "record") return control(path, cmd.mode, parse);
	if (cmd.action === "replay") return replay(read(path, parse), send);
	if (!inputs.includes(cmd.action)) return send(cmd);

	const { recording } = read(path, parse);
	if (!recording.until) return send(cmd);
	const step = [...args];
	const result = await send(cmd);
	const saved = update(path, () => {
		// Stop or clear can run in another CLI process while Studio responds.
		const { recording: current } = read(path, parse);
		if (current.until !== recording.until || current.id !== recording.id) return;
		current.steps.push(step);
		if (current.steps.length === maxSteps) current.until = 0;
		return current;
	});
	return saved ? { ...result, recording: saved } : result;
}

async function replay({ recording, commands }, send) {
	if (recording.until) throw new Error("Stop recording before replay.");
	if (!commands.length) throw new Error("No recorded actions to replay.");
	let result;
	for (const [index, command] of commands.entries()) {
		try {
			result = await send(command);
		} catch (error) {
			throw new Error(`Replay stopped at step ${index + 1} of ${commands.length}. ${error.message}`);
		}
	}
	return { ...result, replayed: commands.length };
}

function control(path, mode, parse) {
	if (mode === "status") return status(read(path, parse).recording);
	return update(path, () => {
		if (mode === "clear") {
			rmSync(path, { force: true });
			return { steps: [] };
		}
		const { recording } = read(path, parse);
		if (mode === "start") {
			if (recording.until) throw new Error("Already recording. Stop or clear the recording first.");
			return { id: randomUUID(), until: Date.now() + duration, steps: [] };
		}
		return { ...recording, until: 0 };
	});
}

function status(recording) {
	return { active: !!recording.until, count: recording.steps.length, limit: maxSteps, expires: recording.until || null };
}

function read(path, parse) {
	const info = lstatSync(path, { throwIfNoEntry: false });
	if (!info) return { recording: { steps: [] }, commands: [] };
	try {
		if (!info.isFile() || info.size > 4096) throw new Error();
		const data = JSON.parse(readFileSync(path, "utf8"));
		if (Object.keys(data).length !== 3 || typeof data.id !== "string" || !/^[a-f0-9-]{36}$/.test(data.id) ||
			!Number.isSafeInteger(data.until) || data.until < 0 || data.until > Date.now() + duration ||
			!Array.isArray(data.steps) || data.steps.length > maxSteps) throw new Error();
		const commands = data.steps.map((args) => {
			if (!Array.isArray(args) || !inputs.includes(args[0])) throw new Error();
			return parse(args);
		});
		if (data.until <= Date.now() || commands.length === maxSteps) data.until = 0;
		return { recording: data, commands };
	} catch {
		throw new Error("Invalid agent recording. Use agent record clear to discard it.");
	}
}

// Serialize only the local read-modify-write, never a round trip to Studio.
function update(path, change) {
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	const lock = path + ".lock";
	try {
		mkdirSync(lock, { mode: 0o700 });
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		throw new Error("Agent recording busy. Check record status before repeating an action.");
	}
	const next = join(lock, "next");
	try {
		const recording = change();
		if (!recording) return;
		if (recording.id) {
			writeFileSync(next, JSON.stringify(recording), { flag: "wx", mode: 0o600 });
			renameSync(next, path);
		}
		return status(recording);
	} finally {
		rmSync(next, { force: true });
		rmdirSync(lock);
	}
}
