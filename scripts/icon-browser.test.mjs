// Check icon search and the browser's local routes.
import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createBrowser, findIcons, readCells } from "./icon-browser.mjs";

const demo = { prefix: "demo", info: { name: "Demo" }, palette: false, sheets: ["sheet-1.png"], count: 4, icons: readCells(["arrow-left", "house", "house-plus", "warehouse", "home=house"]) };

test("ranks exact names first, finds aliases once and hides them while browsing", () => {
	const names = (query) => findIcons([demo], query).map(([, name, cell]) => `${name}@${cell}`);
	assert.deepEqual(names(""), ["arrow-left@0", "house@1", "house-plus@2", "warehouse@3"]);
	assert.deepEqual(names("house"), ["house@1", "house-plus@2", "warehouse@3"]);
	assert.deepEqual(names("Home"), ["home@1"]);
	assert.deepEqual(names("plus house"), ["house-plus@2"]);
	assert.deepEqual(names("nothing"), []);
});

test("serves the page and icons but no other files", async (t) => {
	const server = createBrowser([demo]).listen(0, "127.0.0.1");
	t.after(() => server.close());
	await once(server, "listening");
	const get = (path) => fetch(`http://127.0.0.1:${server.address().port}${path}`);
	assert.match(await (await get("/")).text(), /<title>Hula icons/);
	assert.deepEqual(await (await get("/api/icons?set=demo&q=home")).json(), { total: 1, icons: [["demo", "home", 1]] });
	assert.deepEqual(await (await get("/api/icons?set=")).json(), { total: 0, icons: [] });
	for (const path of ["/sheets/demo/2.png", "/sheets/other/1.png", "/sheets/..%2f..%2fpackage/1.png", "/icon-library.mjs"]) assert.equal((await get(path)).status, 404);
});
