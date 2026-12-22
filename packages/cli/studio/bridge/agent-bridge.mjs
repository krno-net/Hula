// Rojo wakes the plugin. A one-shot loopback server exchanges one command with one dock.
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { openSignal, signals, signalWriter } from "../../dev/session-files.mjs";
import { limits } from "../protocol.mjs";

export function openAgent(cwd) {
	return openSignal(cwd, signals.agent, "{}");
}

export async function exchange(cwd, command, timeout = 20000) {
	const id = randomUUID();
	const ticket = randomUUID();
	const route = "/hula/" + id + "/";
	let claimed = false;
	let receiving = false;
	let timer;
	const server = createServer({ headersTimeout: 3000, requestTimeout: 10000 });
	server.maxConnections = 4;
	server.setTimeout(10000, (socket) => socket.destroy());
	const writer = signalWriter(cwd, signals.agent);
	process.once("exit", writer.release);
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
						if (size > limits.maxResponseBytes) throw new Error();
						chunks.push(chunk);
					}
					const reply = JSON.parse(Buffer.concat(chunks).toString("utf8"));
					res.writeHead(200, { Connection: "close" }).end("{}", () => resolve(reply));
				} catch {
					deny();
					reject(new Error("Invalid or oversized Studio response."));
				}
			});
			writer.publish(JSON.stringify({ id, port, expires: Date.now() + timeout }));
		});
	} finally {
		clearTimeout(timer);
		server.close();
		server.closeAllConnections();
		process.off("exit", writer.release);
		writer.release();
	}
}
