// Fetch previews of public Roblox images. Only asset IDs leave the machine, and only to Roblox.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const maxImages = 60;
const maxBytes = 4e6;

/** PNG width and height from its header. */
function pngSize(data) {
	if (data.length < 24 || data.readUInt32BE(0) !== 0x89504e47) return;
	return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

async function download(ids) {
	const query = new URLSearchParams({ assetIds: ids.join(","), size: "420x420", format: "Png" });
	const reply = await fetch(`https://thumbnails.roblox.com/v1/assets?${query}`, { signal: AbortSignal.timeout(5000), redirect: "error" });
	if (!reply.ok) return [];
	const { data } = await reply.json();
	const files = await Promise.allSettled(data.filter(({ state, imageUrl }) => state === "Completed" && /^https:\/\/[\w-]+\.rbxcdn\.com\//.test(imageUrl)).map(async ({ targetId, imageUrl }) => {
		const file = await fetch(imageUrl, { signal: AbortSignal.timeout(5000), redirect: "error" });
		if (!file.ok || Number(file.headers.get("content-length")) > maxBytes) return;
		const body = Buffer.from(await file.arrayBuffer());
		return body.length <= maxBytes && pngSize(body) ? [String(targetId), body] : undefined;
	}));
	return files.map(({ value }) => value).filter(Boolean);
}

export class Images {
	#dir;
	#sent = new Set();
	missing = new Set();
	/** PNG data by the short name that stands for it in the markup. */
	pictures = new Map();

	constructor(cwd) {
		this.#dir = join(cwd, "node_modules/.cache/hula/lab/images");
	}

	/** A new preview knows no pictures yet, and ones that were not ready may be by now. */
	restart() {
		this.#sent.clear();
		this.missing.clear();
	}

	/** Name and size of each picture the interface uses and has not been told about, by source. */
	async resolve(nodes) {
		const wanted = [...new Set(nodes.map(({ image }) => image).filter((image) => image && image !== "drawn icon"))].filter((source) => !this.#sent.has(source) && !this.missing.has(source)).slice(0, maxImages);
		if (!wanted.length) return;
		const ids = new Map(wanted.map((source) => [source, /^(?:rbxassetid:\/\/|https?:\/\/www\.roblox\.com\/asset\/\?id=)(\d{1,20})$/.exec(source)?.[1]]));
		const cached = (id) => join(this.#dir, id + ".png");
		const needed = [...new Set([...ids.values()].filter((id) => id && !existsSync(cached(id))))];
		if (needed.length && process.env.HULA_LAB_OFFLINE !== "1") {
			try {
				mkdirSync(this.#dir, { recursive: true });
				for (const [id, body] of await download(needed)) writeFileSync(cached(id), body);
			} catch {} // Offline work continues, and the review names each picture that is not shown.
		}
		const found = {};
		for (const [source, id] of ids) {
			const body = id && existsSync(cached(id)) ? readFileSync(cached(id)) : undefined;
			const size = body && pngSize(body);
			if (!size) {
				this.missing.add(source);
				continue;
			}
			// shortcut: a sprite sheet is taken to be 1024 px, the size Hula packs. Read the true size if other sheets appear.
			const sheet = nodes.some((node) => node.image === source && node.sprite);
			const url = `hula-picture:${id}:`;
			this.pictures.set(url, body);
			found[source] = { url, ...(sheet ? { width: 1024, height: 1024 } : size) };
			this.#sent.add(source);
		}
		return Object.keys(found).length ? found : undefined;
	}
}
