// Forward only bounded compiler error headings to the disposable Studio preview.
import { stripVTControlCharacters } from "node:util";
import { openSignal, signals, updateSignal } from "./session-files.mjs";

export function openDiagnostics(cwd) {
	const file = openSignal(cwd, signals.diagnostics, "");
	const detach = [];
	let errors = [];
	let previous = "";
	let closed = false;
	function publish(text) {
		if (closed || previous === text) return;
		try {
			updateSignal(cwd, signals.diagnostics, () => text);
			previous = text;
		} catch {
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
			if (closed) return;
			let partial = "";
			const onData = chunk => {
				const lines = (partial + chunk).split("\n");
				partial = lines.pop().slice(-4096);
				for (const value of lines) line(value);
			};
			stream.setEncoding("utf8");
			stream.pipe(terminal, { end: false });
			stream.on("data", onData);
			detach.push(() => {
				stream.off("data", onData);
				stream.unpipe(terminal);
			});
		},
		close() {
			closed = true;
			for (const stop of detach.splice(0)) stop();
			file.stop();
		},
	};
}
