// Check sheet layout, outside-data filtering and the upload flow against a stand-in for Roblox.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { isRestricted, isSensitive, isSensitiveSet, keyTransport, layout, layoutSet, readIcons, registryModules, robloxClient, studioTransport, uploadSet } from "./icon-library.mjs";

const body = '<path d="M0 0h24v24"/>';
const info = { name: "Demo", author: { name: "Ann\nLee", url: "https://example.com" }, license: { title: "MIT", spdx: "MIT", url: "https://example.com/mit" } };

test("reads aliases and leaves out unsafe, disallowed and animated icons", () => {
	const { icons, aliases, skipped } = readIcons({
		prefix: "demo",
		icons: {
			box: { body },
			file: { body: '<image href="file:///etc/hostname"/>' },
			use: { body: '<use xlink:href="/tmp/a.svg#x"/>' },
			fill: { body: '<path fill="url(http://example.com/a#b)"/>' },
			style: { body: "<style>path{fill:red}</style>" },
			spin: { body: '<path d="M0 0"><animate attributeName="d"/></path>' },
			old: { body, hidden: true },
			"beer-off": { body },
			beerus: { body },
		},
		aliases: {
			crate: { parent: "box" },
			"crate-old": { parent: "crate" },
			"box-left": { parent: "box", rotate: 3 },
			"box-back": { parent: "box-left", rotate: 1, hFlip: true },
			lost: { parent: "missing" },
			drink: { parent: "beer-off" },
			loop: { parent: "loop" },
		},
	});
	assert.deepEqual([...icons.keys()], ["beerus", "box", "box-back", "box-left", "old"]);
	assert.deepEqual([icons.get("box-back").rotate, icons.get("box-back").hFlip], [0, true]);
	assert.deepEqual(aliases, [["crate", "box"], ["crate-old", "box"]]);
	assert.deepEqual(skipped, ["beer-off", "drink", "file", "fill", "loop", "lost", "spin", "style", "use"]);
	assert.deepEqual(["MIT", "CC-BY-4.0", "CC-BY-NC-4.0", "GPL-3.0-or-later"].map((spdx) => isRestricted({ spdx })), [false, false, true, true]);
});

test("leaves out religion, culture, nationality, gender and politics", () => {
	const blocked = ["food-halal", "church", "om", "star-of-david", "star-david", "gender-male", "gender-non-binary", "transgender-line", "flag-us", "flag-for-france", "germany", "saudi-arabia", "language-japanese-kana", "vote-outline", "christmas-tree", "person-with-turban", "wave-tone3", "female2x", "bibleproject", "hands-folded", "moon-star", "fish-symbol", "zodiac-leo"];
	assert.deepEqual(blocked.filter((name) => !isSensitive(name)), []);
	const allowed = ["house", "flag", "flag-off", "flag-triangle-left", "cross", "x", "room", "zoom-in", "bottom", "chrome", "user", "settings", "malert", "trace", "brace", "race-flag", "comet", "indent", "hand", "peace"];
	assert.deepEqual(allowed.filter(isSensitive), []);
	assert.deepEqual([{ category: "Flags / Maps" }, { category: "Emoji" }, { name: "Fluent Emoji" }, { name: "Lucide", category: "UI 24px" }].map(isSensitiveSet), [true, true, true, false]);
});

test("starts a second sheet when the first is full and keeps gradient ids apart", () => {
	const count = layout.columns ** 2 + 1;
	const gradient = '<linearGradient id="a"/><path fill="url(#a)"/><use href="#a"/>';
	const icons = Object.fromEntries(Array.from({ length: count }, (_, i) => [`icon-${String(i).padStart(4, "0")}`, { body: gradient }]));
	const { sheets, names } = layoutSet({ prefix: "demo", icons, width: 24, height: 24 });
	assert.equal(sheets.length, 2);
	assert.equal(names.length, count);
	assert.match(sheets[0], /<svg x="54" y="2" width="48" height="48" viewBox="0 0 24 24"><linearGradient id="i1-a"\/><path fill="url\(#i1-a\)"\/><use href="#i1-a"\/>/);
	assert.match(sheets[1], /<svg x="2" y="2"[^>]*><linearGradient id="i361-a"/);
});

test("splits long name lists and credits the author on one line", () => {
	const names = Array.from({ length: 20_000 }, (_, i) => `long-icon-name-${i}`);
	const files = registryModules({ prefix: "my-set", info, palette: true, names }, ["12"]);
	const chunks = Object.keys(files).filter((file) => file !== "index.ts");
	assert.equal(chunks.length, 3);
	assert.equal(chunks.map((file) => files[file].match(/"(.*)"/)[1]).join(" "), names.join(" "));
	assert.match(files["index.ts"], /^\/\/ Demo by Ann Lee .* MIT license/m);
	assert.match(files["index.ts"], /export const mySetIcons: IconSet = \{[^]*palette: true,[^]*"rbxassetid:\/\/12"/);
});

function fakeRoblox({ states = {}, grant, limitAt = Infinity, isPublished = false } = {}) {
	const calls = { created: [], shared: [] };
	const reply = (data, status = 200, headers) => new Response(JSON.stringify(data), { status, headers });
	const send = async (url, options) => {
		assert.equal(options.headers["x-api-key"], "key");
		const { pathname } = new URL(url);
		if (pathname === "/assets/v1/assets") {
			if (calls.created.length === limitAt) return reply({ message: "quota" }, 429, { "retry-after": "86400" });
			calls.created.push(JSON.parse(options.body.get("request")));
			return reply({ path: `operations/op-${calls.created.length}` });
		}
		if (pathname.includes("/operations/")) return reply({ done: true, response: { assetId: `10${pathname.at(-1)}` } });
		if (pathname.startsWith("/assets/v1/assets/")) {
			const id = pathname.split("/").at(-1);
			return reply({ moderationResult: { moderationState: states[id] ?? "Approved" }, isPublished });
		}
		assert.equal(pathname, "/asset-permissions-api/v1/assets/permissions");
		const request = JSON.parse(options.body);
		calls.shared.push(request);
		const ids = request.requests.map((r) => r.assetId);
		return reply(grant ? grant(ids) : { successAssetIds: ids, errors: [] });
	};
	return { calls, client: robloxClient(keyTransport("key", send), async () => {}) };
}

const set = { prefix: "demo", info, sheets: [{ file: "sheet-1.png", hash: "a" }, { file: "sheet-2.png", hash: "b" }] };
const run = (client, uploads) => uploadSet(set, () => fileURLToPath(import.meta.url), client, { userId: "7" }, uploads, () => {});

test("uploads drafts and lets everyone use them once they are approved", async () => {
	const { calls, client } = fakeRoblox();
	assert.deepEqual(await run(client, {}), ["101", "102"]);
	assert.deepEqual(calls.created[0].creationContext, { creator: { userId: "7" }, expectedPrice: 0 });
	assert.equal(calls.created[0].published, false);
	assert.deepEqual(calls.shared, [{ subjectType: "All", subjectId: "", action: "Use", requests: [{ assetId: 101 }, { assetId: 102 }] }]);
});

test("accepts images that are already public and refuses ones that stay private", async () => {
	const errors = (code) => ({ grant: ([first, second]) => ({ successAssetIds: [first], errors: [{ assetId: second, code }] }) });
	assert.deepEqual(await run(fakeRoblox(errors("PublicAssetCannotBeGrantedTo")).client, {}), ["101", "102"]);
	await assert.rejects(run(fakeRoblox(errors("CannotManageAsset")).client, {}), /did not make these images public: 102/);
	await assert.rejects(run(fakeRoblox({ grant: () => ({}) }).client, {}), /public: 101, 102/);
});

test("continues after the upload limit without uploading a sheet twice", async () => {
	const uploads = {};
	await assert.rejects(run(fakeRoblox({ limitAt: 1 }).client, uploads), /429.*continue/);
	assert.equal(uploads.a.assetId, "101");
	const { calls, client } = fakeRoblox();
	await run(client, uploads);
	assert.equal(calls.created.length, 1);
	await run(client, uploads);
	assert.equal(calls.created.length, 1);
});

test("waits for review and stops on a rejected image", async () => {
	const waiting = fakeRoblox({ states: { 102: "Reviewing" } });
	assert.equal(await run(waiting.client, {}), undefined);
	assert.equal(waiting.calls.shared.length, 0);
	const held = fakeRoblox({ states: { 101: "Reviewing" } });
	assert.equal(await run(held.client, {}), undefined);
	assert.equal(held.calls.created.length, 1);
	await assert.rejects(run(fakeRoblox({ states: { 102: "Rejected" } }).client, {}), /moderation rejected image 102/);
});

test("stops after one image when Roblox publishes it instead of keeping a draft", async () => {
	const { calls, client } = fakeRoblox({ isPublished: true });
	const uploads = {};
	await assert.rejects(run(client, uploads), /published image 101 instead of keeping a draft/);
	assert.equal(calls.created.length, 1);
	assert.equal(calls.shared.length, 0);
	assert.deepEqual(await run(fakeRoblox().client, uploads), ["101", "101"]);
});

test("goes through Studio without a key and reports a missing permission", async () => {
	const calls = [];
	const send = studioTransport(async (name, args) => {
		calls.push([name, args]);
		if (args.endpoint.startsWith("/asset-permissions-api")) return "Could not acquire an Open Cloud access token: Scope 'asset-permissions:write' has not been granted.";
		if (args.method === "POST") return 'POST https://apis.roblox.com/assets/v1/assets -> 200 OK\n\n{"path":"operations/op-1"}';
		return "GET https://apis.roblox.com/x -> 403 Forbidden\nThe token lacks permission.";
	}, "studio-1");
	const client = robloxClient(send, async () => {});
	assert.equal(await client.create({ groupId: "5" }, "Icons", "Credit", "/icons/sheet-1.png"), "operations/op-1");
	const [name, args] = calls[0];
	assert.deepEqual([name, args.studio_id, args.scopes], ["open_cloud_invoke", "studio-1", ["asset:write"]]);
	assert.deepEqual(args.files, [{ name: "fileContent", path: "/icons/sheet-1.png", contentType: "image/png" }]);
	assert.equal(JSON.parse(args.body).request.published, false);
	await assert.rejects(client.asset("1"), /403.*lacks permission/);
	await assert.rejects(client.share(["1"]), /asset-permissions:write' has not been granted/);
});
