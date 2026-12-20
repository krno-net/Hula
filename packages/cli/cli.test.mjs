import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createProject } from "./scaffold.mjs";
import { startDev } from "./dev.mjs";
import {
	applyReleaseToPackageJson,
	checkForUpdateNotice,
	CLI_TARBALL,
	compareSemver,
	CORE_TARBALL,
	detectPackageManager,
	extractPinnedVersion,
	parseSemver,
	RELEASE_DOWNLOAD_BASE,
	releaseTarballUrl,
	updateProject,
} from "./updater.mjs";

const cliDir = dirname(fileURLToPath(import.meta.url));
const hulaBin = join(cliDir, "hula.mjs");
const registryDir = join(cliDir, "registry");
const initializer = join(cliDir, "create-hula.mjs");

test("dev waits for the first build, skips it on restart and stops on a compiler failure", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-dev-"));
	const calls = [];
	const record = async (command, args) => {
		calls.push([command, ...args].join(" "));
	};
	try {
		await assert.rejects(startDev(async (command, args) => {
			await record(command, args);
			if (command === "rbxtsc") throw new Error("compile failed");
		}, dir), /compile failed/);
		assert.deepEqual(calls.splice(0), ["rojo --version", "rbxtsc"]);
		await startDev(record, dir);
		assert.deepEqual(calls.splice(0), ["rojo --version", "rbxtsc", "rbxtsc -w", "rojo serve"]);
		for (const path of ["include", "out/shared", "out/client"]) mkdirSync(join(dir, path), { recursive: true });
		await startDev(record, dir);
		assert.deepEqual(calls, ["rojo --version", "rbxtsc -w", "rojo serve"]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("Bun initializer validates input and preserves existing projects", () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-bun-"));
	const invoke = (...args) => spawnSync("bun", [initializer, ...args], { cwd: dir, encoding: "utf8", timeout: 5000 });
	try {
		assert.equal(invoke("--help").status, 0);
		for (const args of [[], ["--unknown"], ["one", "two"], ["--module"]]) {
			const result = invoke(...args);
			assert.equal(result.status, 1, result.stderr);
			assert.match(result.stderr, /Usage:/);
		}
		writeFileSync(join(dir, "package.json"), "keep me");
		assert.equal(invoke(".").status, 1);
		assert.equal(readFileSync(join(dir, "package.json"), "utf8"), "keep me");
		const module = invoke("my library", "--module");
		assert.equal(module.status, 0, module.stderr);
		assert.match(module.stdout, /cd 'my library'\nbun install\nbun run export/);
		assert.ok(existsSync(join(dir, "my library/src/shared/index.tsx")));
		assert.equal(invoke("my library").status, 1);
		writeFileSync(join(dir, "bun.lock"), "");
		assert.equal(detectPackageManager(dir), "bun");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function makeReleaseResponse(tag, { includeAssets = true, status = 200 } = {}) {
	if (status !== 200) {
		return new Response(JSON.stringify({ message: "error" }), { status });
	}
	const assets = includeAssets
		? [
				{ browser_download_url: `${RELEASE_DOWNLOAD_BASE}/${tag}/${CORE_TARBALL}` },
				{ browser_download_url: `${RELEASE_DOWNLOAD_BASE}/${tag}/${CLI_TARBALL}` },
			]
		: [];
	return new Response(
		JSON.stringify({
			tag_name: tag,
			html_url: `https://github.com/krno-net/Hula/releases/tag/${tag}`,
			assets,
		}),
		{ status: 200, headers: { "content-type": "application/json" } },
	);
}

test("semver parsing, comparison, and pinned release tarball URLs", () => {
	assert.deepEqual(parseSemver("v1.2.3"), { major: 1, minor: 2, patch: 3, version: "1.2.3", tag: "v1.2.3" });
	assert.equal(parseSemver("1.2"), null);
	assert.equal(parseSemver("v1.2.3-evil/../../x"), null);
	assert.equal(compareSemver("0.2.0", "0.1.9"), 1);
	assert.equal(compareSemver("0.1.0", "0.1.0"), 0);
	assert.equal(compareSemver("0.1.0", "0.2.0"), -1);

	const coreUrl = releaseTarballUrl("0.3.1", CORE_TARBALL);
	assert.equal(coreUrl, `${RELEASE_DOWNLOAD_BASE}/v0.3.1/${CORE_TARBALL}`);
	assert.equal(extractPinnedVersion(coreUrl), "0.3.1");
	assert.equal(extractPinnedVersion("link:../Hula/packages/core"), null);
	assert.throws(() => releaseTarballUrl("0.3.1", "evil.tgz"), /unexpected release asset/);
});

test("createProject pins GitHub Release tarballs by default and supports --local links", () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-scaffold-"));
	try {
		const appDir = join(dir, "my-app");
		createProject(appDir, { isModule: false, registryDir, hulaVersion: "0.4.0" });
		const pkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
		assert.equal(pkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v0.4.0/${CORE_TARBALL}`);
		assert.equal(pkg.devDependencies.hula, `${RELEASE_DOWNLOAD_BASE}/v0.4.0/${CLI_TARBALL}`);
		assert.equal(pkg.scripts["update:hula"], "hula update");
		assert.equal(existsSync(join(appDir, "hula.json")), true);
		assert.equal(existsSync(join(appDir, "src/client/main.client.tsx")), true);

		const localDir = join(dir, "local-mod");
		createProject(localDir, { isModule: true, registryDir, local: true, cliDir });
		const localPkg = JSON.parse(readFileSync(join(localDir, "package.json"), "utf8"));
		assert.match(localPkg.dependencies["@hula/core"], /^link:.*\/packages\/core$/);
		assert.match(localPkg.devDependencies.hula, /^link:.*\/packages\/cli$/);
		assert.equal(existsSync(join(localDir, "src/shared/index.tsx")), true);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("hula --version and hula init work end-to-end via CLI", () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-bin-"));
	try {
		const ver = spawnSync(process.execPath, [hulaBin, "--version"], {
			env: { ...process.env, HULA_NO_UPDATE_CHECK: "1" },
			encoding: "utf8",
		});
		assert.equal(ver.status, 0, ver.stderr);
		assert.match(ver.stdout.trim(), /^hula v\d+\.\d+\.\d+$/);

		const init = spawnSync(process.execPath, [hulaBin, "init", "demo-game", "--tag", "v0.2.5"], {
			cwd: dir,
			env: { ...process.env, HULA_NO_UPDATE_CHECK: "1" },
			encoding: "utf8",
		});
		assert.equal(init.status, 0, init.stderr);
		assert.match(init.stdout, /created app project "demo-game"/);
		const pkg = JSON.parse(readFileSync(join(dir, "demo-game/package.json"), "utf8"));
		assert.equal(pkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v0.2.5/${CORE_TARBALL}`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("checkForUpdateNotice caches results for 24h, warns when outdated, and stays silent offline or when disabled", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-cache-"));
	const cachePath = join(dir, "update-check.json");
	try {
		let calls = 0;
		const mockFetch = async () => {
			calls += 1;
			return makeReleaseResponse("v0.2.0");
		};

		// First call fetches and caches
		const notice1 = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath,
			nowMs: 1_000_000,
			env: {},
			fetchImpl: mockFetch,
		});
		assert.match(notice1 ?? "", /0\.1\.0 -> 0\.2\.0/);
		assert.equal(calls, 1);

		// Second call within 24h hits cache without network
		const notice2 = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath,
			nowMs: 1_000_000 + 60_000,
			env: {},
			fetchImpl: mockFetch,
		});
		assert.match(notice2 ?? "", /0\.1\.0 -> 0\.2\.0/);
		assert.equal(calls, 1);

		// Up-to-date stays silent
		const none = await checkForUpdateNotice({
			currentVersion: "0.2.0",
			cachePath,
			nowMs: 1_000_000 + 60_000,
			env: {},
			fetchImpl: mockFetch,
		});
		assert.equal(none, null);

		// Disabled via env stays silent without fetching
		const disabled = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath: join(dir, "unused.json"),
			nowMs: 1_000_000,
			env: { HULA_NO_UPDATE_CHECK: "1" },
			fetchImpl: mockFetch,
		});
		assert.equal(disabled, null);
		assert.equal(calls, 1);

		// Network error fails silently
		const offline = await checkForUpdateNotice({
			currentVersion: "0.1.0",
			cachePath: join(dir, "offline.json"),
			nowMs: 1_000_000,
			env: {},
			fetchImpl: async () => {
				throw new Error("offline");
			},
		});
		assert.equal(offline, null);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("updateProject upgrades only @hula/core and hula pins, preserves user files, and supports --check", async () => {
	const dir = mkdtempSync(join(tmpdir(), "hula-cli-update-"));
	try {
		const appDir = join(dir, "game");
		createProject(appDir, { isModule: false, registryDir, hulaVersion: "0.1.0" });
		const userFile = join(appDir, "src/client/main.client.tsx");
		writeFileSync(userFile, "// user custom code\n", "utf8");

		const checkRes = await updateProject({
			cwd: appDir,
			currentVersion: "0.1.0",
			checkOnly: true,
			fetchImpl: async () => makeReleaseResponse("v0.3.0"),
		});
		assert.equal(checkRes.mode, "project");
		assert.equal(checkRes.changed, true);
		assert.equal(checkRes.installedVersion, "0.1.0");
		assert.equal(checkRes.targetVersion, "0.3.0");
		// --check must not touch package.json
		assert.equal(
			JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")).dependencies["@hula/core"],
			`${RELEASE_DOWNLOAD_BASE}/v0.1.0/${CORE_TARBALL}`,
		);

		const installs = [];
		const applied = await updateProject({
			cwd: appDir,
			currentVersion: "0.1.0",
			fetchImpl: async () => makeReleaseResponse("v0.3.0"),
			runInstall: async (pm, pmArgs, cwd) => {
				installs.push({ pm, pmArgs, cwd });
			},
		});
		assert.equal(applied.changed, true);
		assert.equal(applied.installed, true);
		assert.deepEqual(installs, [{ pm: "pnpm", pmArgs: ["install"], cwd: appDir }]);

		const updatedPkg = JSON.parse(readFileSync(join(appDir, "package.json"), "utf8"));
		assert.equal(updatedPkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v0.3.0/${CORE_TARBALL}`);
		assert.equal(updatedPkg.devDependencies.hula, `${RELEASE_DOWNLOAD_BASE}/v0.3.0/${CLI_TARBALL}`);
		assert.equal(updatedPkg.dependencies["@rbxts/react"], "17.3.13-ts.1");
		// User code untouched
		assert.equal(readFileSync(userFile, "utf8"), "// user custom code\n");

		// Rejects release missing tarball assets
		await assert.rejects(
			() =>
				updateProject({
					cwd: appDir,
					currentVersion: "0.3.0",
					fetchImpl: async () => makeReleaseResponse("v0.4.0", { includeAssets: false }),
				}),
			/missing hula-core\.tgz or hula-cli\.tgz/,
		);

		// Outside a project returns global update guidance
		const emptyDir = join(dir, "empty");
		const globalRes = await updateProject({
			cwd: emptyDir,
			currentVersion: "0.1.0",
			fetchImpl: async () => makeReleaseResponse("v0.3.0"),
		});
		assert.equal(globalRes.mode, "global");
		assert.equal(globalRes.isNewer, true);
		assert.equal(globalRes.cliUrl, `${RELEASE_DOWNLOAD_BASE}/v0.3.0/${CLI_TARBALL}`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("applyReleaseToPackageJson preserves unrelated dependencies", () => {
	const pkg = {
		name: "demo",
		dependencies: { "@hula/core": "link:../core", "@rbxts/react": "17.3.13-ts.1" },
		devDependencies: { hula: "link:../cli", typescript: "5.5.3" },
	};
	const res = applyReleaseToPackageJson(pkg, "v1.0.0");
	assert.equal(res.changed, true);
	assert.equal(res.nextPkg.dependencies["@rbxts/react"], "17.3.13-ts.1");
	assert.equal(res.nextPkg.devDependencies.typescript, "5.5.3");
	assert.equal(res.nextPkg.dependencies["@hula/core"], `${RELEASE_DOWNLOAD_BASE}/v1.0.0/${CORE_TARBALL}`);
	assert.equal(res.nextPkg.devDependencies.hula, `${RELEASE_DOWNLOAD_BASE}/v1.0.0/${CLI_TARBALL}`);
});
