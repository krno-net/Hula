// Own a project's dev lifecycle across startup, restart and cooperative shutdown.
import { existsSync, readFileSync } from "node:fs";
import { doctor, printStatus, startDev } from "../dev/server.mjs";
import { ownDev, stopDev } from "../dev/session.mjs";
import { run, shutdown } from "../dev/processes.mjs";

export async function manageDev(command, args, readConfig, printUpdateNotice) {
	if (command !== "dev" && !existsSync("hula.json") && !existsSync("default.project.json")) {
		throw new Error(`Run hula ${command} from the project root.`);
	}
	if (command === "stop") {
		if (args.length > 1 || (args.length && args[0] !== "--stale")) throw new Error("usage: hula stop [--stale]");
		console.log(await stopDev(process.cwd(), args[0] === "--stale"));
		return;
	}
	if (command !== "dev" && args.length) throw new Error(`usage: hula ${command}`);
	if (command === "status") {
		printStatus(process.cwd());
		return;
	}
	const config = existsSync("hula.json") ? readConfig() : {};
	if (command === "doctor") {
		await doctor(process.cwd(), config);
		return;
	}
	if (command === "restart") {
		if (process.env.HULA_RESTART_PROJECT === process.cwd()) throw new Error("The dev script must not call hula restart.");
		const pkg = existsSync("package.json") && JSON.parse(readFileSync("package.json", "utf8"));
		const script = pkg?.scripts?.dev?.trim();
		console.log(await stopDev(process.cwd(), false));
		if (script && script !== "hula dev") {
			await run("bun", ["run", "dev"], process.cwd(), {
				env: { ...process.env, HULA_RESTART_PROJECT: process.cwd() },
			});
			return;
		}
	}
	const release = ownDev(process.cwd(), () => shutdown(0), config?.dev?.recoverStaleSessions !== false);
	process.once("exit", release);
	await printUpdateNotice();
	if (existsSync("hula.json") && !existsSync("AGENTS.md")) {
		console.log("For project instructions, run hula agent setup or preview them with hula agent setup --print.");
	}
	await startDev(run, process.cwd(), config, release.setPort);
	shutdown(0);
}
