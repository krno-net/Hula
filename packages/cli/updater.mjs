// GitHub Releases version check and pinned tarball updater for Hula projects.
// Zero third-party dependencies: uses Node 20+ built-ins and strictly pins assets to krno-net/Hula releases.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const HULA_REPO = "krno-net/Hula";
export const RELEASE_DOWNLOAD_BASE = `https://github.com/${HULA_REPO}/releases/download`;
export const RELEASE_API_BASE = `https://api.github.com/repos/${HULA_REPO}/releases`;
export const CORE_TARBALL = "hula-core.tgz";
export const CLI_TARBALL = "hula-cli.tgz";
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 2500;
const MAX_API_BYTES = 128 * 1024;
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** Parses a strict X.Y.Z or vX.Y.Z release string. Returns null for invalid input. */
export function parseSemver(raw) {
	if (typeof raw !== "string") return null;
	const match = SEMVER_RE.exec(raw.trim());
	if (!match) return null;
	const major = Number(match[1]);
	const minor = Number(match[2]);
	const patch = Number(match[3]);
	const version = `${major}.${minor}.${patch}`;
	return { major, minor, patch, version, tag: `v${version}` };
}

/** Compares two semver strings: 1 if a > b, -1 if a < b, 0 if equal or unparseable. */
export function compareSemver(a, b) {
	const pa = parseSemver(a);
	const pb = parseSemver(b);
	if (!pa || !pb) return 0;
	if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
	if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
	if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
	return 0;
}

/** Builds the canonical pinned GitHub Release tarball URL for @hula/core or hula. */
export function releaseTarballUrl(versionOrTag, assetName) {
	const parsed = parseSemver(versionOrTag);
	if (!parsed) throw new Error(`invalid release version "${versionOrTag}" (expected X.Y.Z or vX.Y.Z)`);
	if (assetName !== CORE_TARBALL && assetName !== CLI_TARBALL) {
		throw new Error(`unexpected release asset "${assetName}"`);
	}
	return `${RELEASE_DOWNLOAD_BASE}/${parsed.tag}/${assetName}`;
}

/** Extracts a pinned semver version from a GitHub Release URL or semver dependency spec. */
export function extractPinnedVersion(spec) {
	if (typeof spec !== "string") return null;
	const trimmed = spec.trim();
	const direct = parseSemver(trimmed.replace(/^[~^]/, ""));
	if (direct) return direct.version;
	const prefix = `${RELEASE_DOWNLOAD_BASE}/`;
	if (!trimmed.startsWith(prefix)) return null;
	const rest = trimmed.slice(prefix.length);
	const tag = rest.split("/")[0];
	return parseSemver(tag)?.version ?? null;
}

/** Resolves the per-user update-check cache file path without assuming writable home dirs. */
export function resolveCachePath(env = process.env) {
	const base = env.XDG_CACHE_HOME?.trim() || (homedir() ? join(homedir(), ".cache") : tmpdir());
	return join(base, "hula", "update-check.json");
}

/** Detects the project's package manager from its lockfile. */
export function detectPackageManager(projectDir) {
	if (existsSync(join(projectDir, "pnpm-lock.yaml"))) return "pnpm";
	if (existsSync(join(projectDir, "bun.lock")) || existsSync(join(projectDir, "bun.lockb"))) return "bun";
	if (existsSync(join(projectDir, "package-lock.json"))) return "npm";
	return "pnpm";
}

/** Updates only @hula/core and hula dependency entries to pinned GitHub Release URLs. */
export function applyReleaseToPackageJson(pkg, versionOrTag) {
	const parsed = parseSemver(versionOrTag);
	if (!parsed) throw new Error(`invalid release version "${versionOrTag}"`);
	const coreUrl = releaseTarballUrl(parsed.tag, CORE_TARBALL);
	const cliUrl = releaseTarballUrl(parsed.tag, CLI_TARBALL);
	const nextPkg = structuredClone(pkg);
	nextPkg.dependencies = { ...(nextPkg.dependencies ?? {}) };
	nextPkg.devDependencies = { ...(nextPkg.devDependencies ?? {}) };

	const previousCore = nextPkg.dependencies["@hula/core"] ?? nextPkg.devDependencies["@hula/core"] ?? null;
	const previousCli = nextPkg.devDependencies.hula ?? nextPkg.dependencies.hula ?? null;

	if ("@hula/core" in nextPkg.devDependencies && !("@hula/core" in nextPkg.dependencies)) {
		nextPkg.devDependencies["@hula/core"] = coreUrl;
	} else {
		nextPkg.dependencies["@hula/core"] = coreUrl;
	}

	if ("hula" in nextPkg.dependencies && !("hula" in nextPkg.devDependencies)) {
		nextPkg.dependencies.hula = cliUrl;
	} else {
		nextPkg.devDependencies.hula = cliUrl;
	}

	const changed = previousCore !== coreUrl || previousCli !== cliUrl;
	return { changed, nextPkg, tag: parsed.tag, version: parsed.version, coreUrl, cliUrl, previousCore, previousCli };
}

/** Reads a bounded JSON response body so a malformed upstream cannot exhaust memory. */
async function readBoundedJson(response, maxBytes = MAX_API_BYTES) {
	if (!response.body) return JSON.parse(await response.text());
	const reader = response.body.getReader();
	const chunks = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new Error("release metadata exceeded size limit");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** Fetches latest or specific GitHub Release metadata for krno-net/Hula with strict asset validation. */
export async function fetchReleaseInfo({ targetTag, fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
	let url = `${RELEASE_API_BASE}/latest`;
	if (targetTag) {
		const parsed = parseSemver(targetTag);
		if (!parsed) throw new Error(`invalid version "${targetTag}" (expected X.Y.Z or vX.Y.Z)`);
		url = `${RELEASE_API_BASE}/tags/${parsed.tag}`;
	}
	const response = await fetchImpl(url, {
		headers: {
			Accept: "application/vnd.github+json",
			"User-Agent": "hula-cli",
		},
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`GitHub Releases API returned HTTP ${response.status}`);

	const payload = await readBoundedJson(response);
	const parsed = parseSemver(payload?.tag_name);
	if (!parsed) throw new Error(`unexpected release tag "${String(payload?.tag_name ?? "")}"`);

	const expectedCore = releaseTarballUrl(parsed.tag, CORE_TARBALL);
	const expectedCli = releaseTarballUrl(parsed.tag, CLI_TARBALL);
	const assets = Array.isArray(payload.assets) ? payload.assets : [];
	const urls = new Set(
		assets
			.map((asset) => (typeof asset?.browser_download_url === "string" ? asset.browser_download_url : ""))
			.filter(Boolean),
	);
	const hasAssets = urls.has(expectedCore) && urls.has(expectedCli);
	return {
		tag: parsed.tag,
		version: parsed.version,
		coreUrl: expectedCore,
		cliUrl: expectedCli,
		hasAssets,
		htmlUrl: typeof payload.html_url === "string" ? payload.html_url : `https://github.com/${HULA_REPO}/releases/tag/${parsed.tag}`,
	};
}

function readCache(cachePath) {
	try {
		if (!existsSync(cachePath)) return null;
		const parsed = JSON.parse(readFileSync(cachePath, "utf8"));
		if (typeof parsed?.checkedAt !== "number" || typeof parsed?.latestVersion !== "string") return null;
		return parsed;
	} catch {
		return null;
	}
}

function writeCacheAtomic(cachePath, data) {
	try {
		mkdirSync(dirname(cachePath), { recursive: true });
		const tmp = `${cachePath}.${process.pid}.tmp`;
		writeFileSync(tmp, JSON.stringify(data), "utf8");
		renameSync(tmp, cachePath);
	} catch {
		// Cache writes are strictly best-effort.
	}
}

/**
 * Checks once every 24h whether a newer Hula release exists on GitHub.
 * Never throws or blocks offline workflows. Returns a 1-line notice or null.
 */
export async function checkForUpdateNotice({
	currentVersion,
	cachePath = resolveCachePath(),
	nowMs = Date.now(),
	env = process.env,
	fetchImpl = fetch,
	timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
	if (env.HULA_NO_UPDATE_CHECK === "1" || env.CI === "1" || env.CI === "true") return null;
	if (!parseSemver(currentVersion)) return null;

	const cached = readCache(cachePath);
	let latestVersion = null;
	if (cached && nowMs - cached.checkedAt >= 0 && nowMs - cached.checkedAt < UPDATE_CHECK_INTERVAL_MS) {
		latestVersion = cached.latestVersion;
	} else {
		try {
			const release = await fetchReleaseInfo({ fetchImpl, timeoutMs });
			latestVersion = release?.hasAssets ? release.version : "";
			writeCacheAtomic(cachePath, { checkedAt: nowMs, latestVersion });
		} catch {
			return null;
		}
	}

	if (!latestVersion || compareSemver(latestVersion, currentVersion) <= 0) return null;
	return `hula: update available ${currentVersion} -> ${latestVersion}. Run "hula update" to upgrade.`;
}

/**
 * Upgrades a Hula project's @hula/core and hula pins to a published GitHub Release tarball.
 * Leaves all user files and registry copies in src/ untouched.
 */
export async function updateProject({
	cwd = process.cwd(),
	currentVersion,
	targetTag,
	checkOnly = false,
	noInstall = false,
	fetchImpl = fetch,
	runInstall,
} = {}) {
	const release = await fetchReleaseInfo({ targetTag, fetchImpl });
	if (!release) {
		throw new Error(
			targetTag
				? `release ${targetTag} was not found on github.com/${HULA_REPO}`
				: `no GitHub Releases published yet on github.com/${HULA_REPO}. Push a vX.Y.Z tag to publish release tarballs.`,
		);
	}
	if (!release.hasAssets) {
		throw new Error(
			`release ${release.tag} is missing ${CORE_TARBALL} or ${CLI_TARBALL}. Wait for the Release workflow to finish.`,
		);
	}

	const hulaJsonPath = join(cwd, "hula.json");
	const pkgPath = join(cwd, "package.json");
	if (!existsSync(hulaJsonPath) || !existsSync(pkgPath)) {
		const isNewer = compareSemver(release.version, currentVersion) > 0;
		return {
			mode: "global",
			currentVersion,
			targetVersion: release.version,
			targetTag: release.tag,
			isNewer,
			cliUrl: release.cliUrl,
			coreUrl: release.coreUrl,
		};
	}

	const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
	const currentCoreSpec = pkg.dependencies?.["@hula/core"] ?? pkg.devDependencies?.["@hula/core"] ?? null;
	const installedVersion = extractPinnedVersion(currentCoreSpec) ?? currentVersion;
	const applied = applyReleaseToPackageJson(pkg, release.tag);

	if (checkOnly || !applied.changed) {
		return {
			mode: "project",
			changed: applied.changed,
			installedVersion,
			targetVersion: release.version,
			targetTag: release.tag,
			checkOnly,
			packageManager: detectPackageManager(cwd),
		};
	}

	const tmpPkg = `${pkgPath}.${process.pid}.tmp`;
	writeFileSync(tmpPkg, JSON.stringify(applied.nextPkg, null, "\t") + "\n", "utf8");
	renameSync(tmpPkg, pkgPath);

	const packageManager = detectPackageManager(cwd);
	if (!noInstall && typeof runInstall === "function") {
		try {
			await runInstall(packageManager, ["install"], cwd);
		} catch (error) {
			throw new Error(`package.json now pins ${release.tag}, but installation failed. Retry with "${packageManager} install".`, { cause: error });
		}
	}

	return {
		mode: "project",
		changed: true,
		installedVersion,
		targetVersion: release.version,
		targetTag: release.tag,
		checkOnly: false,
		installed: !noInstall && typeof runInstall === "function",
		packageManager,
	};
}
