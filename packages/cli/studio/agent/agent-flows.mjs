// One opt-in sequence per project. Only store successful agent inputs, never replies or text.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { evidenceDir } from "./evidence.mjs";
import { stat, withFileLock } from "../../dev/session-files.mjs";
import { limits, parseAction, recordable, studioActions } from "../protocol.mjs";

export { devices, recordModes } from "../protocol.mjs";
const recordingPath = cwd => join(evidenceDir(cwd), "recording.json");
const { maxSteps, recordingMs: duration } = limits;

export async function sendInput(cwd, cmd, send) {
	if (!recordable.includes(cmd.action)) return send(cmd);
	const { recording } = read(recordingPath(cwd));
	if (!recording.until) return send(cmd);
	// Keep the on-disk argv format readable by earlier CLI versions.
	const step = [cmd.action, ...studioActions[cmd.action].map(field => String(cmd[field]))];
	const result = await send(cmd);
	const saved = update(cwd, path => {
		// Stop or clear can run in another CLI process while Studio responds.
		const { recording: current } = read(path);
		if (current.until !== recording.until || current.id !== recording.id) return;
		current.steps.push(step);
		if (current.steps.length === maxSteps) current.until = 0;
		return current;
	});
	return saved ? { ...result, recording: saved } : result;
}

export async function replay(cwd, send) {
	const { recording, commands } = read(recordingPath(cwd));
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

export function record(cwd, mode) {
	if (mode === "status") return status(read(recordingPath(cwd)).recording);
	return update(cwd, path => {
		if (mode === "clear") {
			rmSync(path, { force: true });
			return { steps: [] };
		}
		const { recording } = read(path);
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

function read(path) {
	const info = stat(path);
	if (!info) return { recording: { steps: [] }, commands: [] };
	try {
		if (!info.isFile() || info.size > 4096) throw new Error();
		const data = JSON.parse(readFileSync(path, "utf8"));
		if (Object.keys(data).length !== 3 || typeof data.id !== "string" || !/^[a-f0-9-]{36}$/.test(data.id) ||
			!Number.isSafeInteger(data.until) || data.until < 0 || data.until > Date.now() + duration ||
			!Array.isArray(data.steps) || data.steps.length > maxSteps) throw new Error();
		const commands = data.steps.map((args) => {
			if (!Array.isArray(args) || !recordable.includes(args[0])) throw new Error();
			return parseAction(args);
		});
		if (data.until <= Date.now() || commands.length === maxSteps) data.until = 0;
		return { recording: data, commands };
	} catch {
		throw new Error("Invalid agent recording. Use agent record clear to discard it.");
	}
}

// Serialize only the local read-modify-write, never a round trip to Studio.
function update(cwd, change) {
	const path = recordingPath(cwd);
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	return withFileLock(path, "Agent recording busy. Check record status before repeating an action.", publish => {
		const recording = change(path);
		if (!recording) return;
		if (recording.id) publish(JSON.stringify(recording));
		return status(recording);
	});
}
