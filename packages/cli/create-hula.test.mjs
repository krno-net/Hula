// Exercise the real Bun resolver with only the locally packed initializer available.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const pack = fileURLToPath(new URL("./pack-create.mjs", import.meta.url));

test("bun create hula@latest resolves the packed initializer and pins both Hula assets", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-create-test-"));
	const registry = createServer();
	try {
		await run("bun", [pack, dir], { cwd: dir, timeout: 10000 });
		const archive = readFileSync(join(dir, "create-hula.tgz"));
		const { stdout: metadata } = await run("tar", ["-xOzf", "create-hula.tgz", "package/package.json"], { cwd: dir, timeout: 5000 });
		const manifest = JSON.parse(metadata);
		assert.equal(manifest.name, "create-hula");
		assert.equal(manifest.version, version);
		assert.equal(manifest.private, undefined);
		assert.equal(manifest.bin["create-hula"], "./create-hula.mjs");
		const integrity = "sha512-" + createHash("sha512").update(archive).digest("base64");
		registry.listen(0, "127.0.0.1");
		await once(registry, "listening");
		const url = `http://127.0.0.1:${registry.address().port}`;
		let served = false;
		registry.on("request", (req, res) => {
			if (req.url === "/create-hula.tgz") {
				served = true;
				return res.end(archive);
			}
			if (req.url !== "/create-hula") return res.writeHead(404).end();
			const name = "create-hula";
			const dist = { tarball: url + "/create-hula.tgz", integrity };
			res.setHeader("Content-Type", "application/json");
			res.end(JSON.stringify({ name, "dist-tags": { latest: version }, versions: { [version]: { ...manifest, dist } } }));
		});
		const { stdout } = await run("bun", ["create", "hula@latest", "game"], {
			cwd: dir,
			timeout: 15000,
			env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, BUN_CONFIG_REGISTRY: url, BUN_INSTALL_CACHE_DIR: join(dir, "cache") },
		});
		assert.ok(served, "Bun must use this test's archive");
		assert.match(stdout, /bun install\nbun dev/);
		assert.match(stdout, /AGENTS\.md/);
		const guide = readFileSync(join(dir, "game/AGENTS.md"), "utf8");
		assert.match(guide, /studioPreview/);
		assert.match(guide, /bun run hula agent inspect/);
		assert.match(guide, /Rojo/);
		const pkg = JSON.parse(readFileSync(join(dir, "game/package.json"), "utf8"));
		const release = `https://github.com/krno-net/Hula/releases/download/v${version}`;
		assert.equal(pkg.dependencies["@hula/core"], release + "/hula-core.tgz");
		assert.equal(pkg.devDependencies.hula, release + "/hula-cli.tgz");
		assert.match(readFileSync(join(dir, "game/src/client/main.client.tsx"), "utf8"), /import \{ App \} from "\.\/App"/);
		assert.match(readFileSync(join(dir, "game/src/client/App.tsx"), "utf8"), /Hello Hula/);
		assert.ok(readFileSync(join(dir, "game/src/shared/styles/components/button.css")).length);
	} finally {
		registry.close();
		rmSync(dir, { recursive: true, force: true });
	}
});
