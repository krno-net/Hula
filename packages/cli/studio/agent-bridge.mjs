// Rojo wakes the plugin. A one-shot loopback server exchanges one command with one dock.
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { lstatSync, mkdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const maxResponse = 14 * 1024 * 1024;
const requestFile = (cwd) => join(cwd, "node_modules", ".cache", "hula", "agent-request.txt");

export function openAgent(cwd) {
	const path = requestFile(cwd);
	mkdirSync(join(cwd, "node_modules", ".cache", "hula"), { recursive: true });
	try {
		writeFileSync(path, "{}", { flag: "wx", mode: 0o600 });
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		throw new Error("Agent preview already active. After a crash remove node_modules/.cache/hula/agent-request.txt.");
	}
	let closed = false;
	return { path, stop() {
		if (!closed) rmSync(path, { force: true });
		closed = true;
	} };
}

export async function exchange(cwd, command, timeout = 20000) {
	const path = requestFile(cwd);
	const id = randomUUID();
	const ticket = randomUUID();
	const route = "/hula/" + id + "/";
	let claimed = false;
	let receiving = false;
	let timer;
	const lock = path + ".lock";
	if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
		throw new Error("Start hula dev with studioPreview.agent set to true first.");
	}
	try {
		mkdirSync(lock);
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		throw new Error("Another agent is using this preview. After a crash remove the empty agent-request.txt.lock directory.");
	}
	const server = createServer({ headersTimeout: 3000, requestTimeout: 10000 });
	server.maxConnections = 4;
	server.setTimeout(10000, (socket) => socket.destroy());
	const unlock = () => {
		rmSync(join(lock, "request"), { force: true });
		rmdirSync(lock);
	};
	process.once("exit", unlock);
	try {
		server.listen(0, "127.0.0.1");
		await once(server, "listening");
		const port = server.address().port;
		return await new Promise((resolve, reject) => {
			timer = setTimeout(() => reject(new Error("Studio did not respond. Check Rojo, open Preview, enable Agent and allow localhost HTTP.")), timeout);
			server.on("error", reject);
			server.on("request", async (req, res) => {
				const deny = () => res.writeHead(400, { Connection: "close" }).end();
				if (req.method !== "POST" || req.headers.origin || req.headers.host !== "127.0.0.1:" + port ||
					!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) return deny();
				if (req.url === route + "claim" && !claimed) {
					const length = Number(req.headers["content-length"]);
					if (!Number.isInteger(length) || length < 1 || length > 128) return deny();
					req.resume();
					claimed = true;
					res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
					return res.end(JSON.stringify({ ...command, ticket }));
				}
				if (!claimed || req.url !== route + ticket || receiving) return deny();
				receiving = true;
				try {
					let size = 0;
					const chunks = [];
					for await (const chunk of req) {
						size += chunk.length;
						if (size > maxResponse) throw new Error();
						chunks.push(chunk);
					}
					const reply = JSON.parse(Buffer.concat(chunks).toString("utf8"));
					res.writeHead(200, { Connection: "close" }).end("{}", () => resolve(reply));
				} catch {
					deny();
					reject(new Error("Invalid or oversized Studio response."));
				}
			});
			const staging = join(lock, "request");
			writeFileSync(staging, JSON.stringify({ id, port, expires: Date.now() + timeout }), { flag: "wx", mode: 0o600 });
			if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error("Preview closed.");
			renameSync(staging, path);
		});
	} finally {
		clearTimeout(timer);
		server.close();
		server.closeAllConnections();
		process.off("exit", unlock);
		unlock();
	}
}
