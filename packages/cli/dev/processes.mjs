// Child processes and signals share one shutdown path for every CLI command.
import { spawn } from "node:child_process";

const children = new Set();
let shutdownCode;

export function run(cmd, cmdArgs, cwd = process.cwd(), { diagnostics, env, watch } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, cmdArgs, { cwd, env, stdio: diagnostics ? ["inherit", "pipe", "pipe"] : "inherit" });
		if (diagnostics) {
			diagnostics.attach(child.stdout, process.stdout);
			diagnostics.attach(child.stderr, process.stderr);
		}
		children.add(child);
		child.on("error", (e) => reject(e.code === "ENOENT" ? new Error(`${cmd} is not installed or not on PATH`) : e));
		child.on("close", (code) => {
			children.delete(child);
			if (shutdownCode !== undefined) {
				if (!children.size) process.exit(shutdownCode);
				return;
			}
			if (watch && code === 0) reject(new Error(`${cmd} stopped unexpectedly.`));
			else if (code === 0) resolve();
			else reject(new Error(`${cmd} exited with code ${code}`));
		});
	});
}

// When one dev process dies (or we are stopped), stop the rest so nothing is left running alone.
export function shutdown(code) {
	if (shutdownCode !== undefined) return;
	shutdownCode = code;
	if (!children.size) process.exit(code);
	for (const child of children) child.kill();
	setTimeout(() => {
		for (const child of children) child.kill("SIGKILL");
	}, 2000).unref();
}
process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));
process.on("SIGHUP", () => shutdown(129));
