// Forward only bounded compiler error headings to the disposable Studio preview.
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { previewConflict } from "./dev-session.mjs";

export function openDiagnostics(cwd) {
	const cache = join(cwd, "node_modules/.cache/hula");
	const path = join(cache, "diagnostics.txt");
	mkdirSync(cache, { recursive: true });
	try {
		writeFileSync(path, "", { flag: "wx" });
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		throw previewConflict("Compiler diagnostics");
	}

	let errors = [];
	let previous = "";
	let closed = false;
	function publish(text) {
		if (closed || previous === text) return;
		const staging = path + "." + randomUUID();
		try {
			writeFileSync(staging, text, { flag: "wx" });
			renameSync(staging, path);
			previous = text;
		} catch {
			rmSync(staging, { force: true });
			console.warn("hula: cannot update preview diagnostics.");
		}
	}

	function line(raw) {
		const text = stripVTControlCharacters(raw).trim();
		const result = /Found (\d+) errors?\. Watching for file changes\./.exec(text);
		if (result) {
			publish(result[1] === "0" ? "" : errors.join("\n") || "Compilation failed. Check the dev terminal.");
			errors = [];
		} else if (errors.length < 8 && /(?:^| - )error (?:TS\d+|roblox-ts):/i.test(text)) {
			errors.push(text.replaceAll(cwd + "/", "").replaceAll(cwd + "\\", "").slice(0, 400));
			publish(errors.join("\n"));
		}
	}

	return {
		attach(stream, terminal) {
			let partial = "";
			stream.setEncoding("utf8");
			stream.pipe(terminal, { end: false });
			stream.on("data", chunk => {
				const lines = (partial + chunk).split("\n");
				partial = lines.pop().slice(-4096);
				for (const value of lines) line(value);
			});
		},
		close() {
			closed = true;
			rmSync(path, { force: true });
		},
	};
}
