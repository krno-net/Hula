// Shared security, bounded stores, process runners, and compiler services for @hula/cloud.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportBundle } from "../../cli/bundle.mjs";
import { createProject } from "../../cli/scaffold.mjs";

const __dir = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dir, "../../..");
export const REGISTRY_DIR = path.join(REPO_ROOT, "packages/cli/registry");
export const TEMPLATE_NODE_MODULES = path.join(REPO_ROOT, "examples/starter/node_modules");
export const TEMPLATE_INCLUDE = path.join(REPO_ROOT, "examples/starter/include");
export const RBXTSC_BIN = path.join(TEMPLATE_NODE_MODULES, ".bin/rbxtsc");
export const SNAPSHOT_RUNNER = path.join(__dir, "snapshot-runner.ts");
export const RESVG_BIN = process.env.RESVG_BIN ?? "/usr/bin/resvg";
export const RSVG_BIN = process.env.RSVG_BIN ?? "/usr/bin/rsvg-convert";

export const RBXTSC_TIMEOUT_MS = 30_000;
export const SNAPSHOT_TIMEOUT_MS = 25_000;
export const RASTER_TIMEOUT_MS = 10_000;
export const ICONIFY_TIMEOUT_MS = 8_000;
export const MAX_PROCESS_OUTPUT_BYTES = 64 * 1024;
export const MAX_FILE_PUT_BYTES = 512 * 1024;
export const MAX_SNAPSHOT_BODY_BYTES = 256 * 1024;
export const MAX_CUSTOM_SVG_BYTES = 128 * 1024;
export const MAX_JSON_BODY_BYTES = 64 * 1024;
export const MAX_LIVE_SNAPSHOTS = 128;
export const MAX_PRESENCE_PROJECTS = 128;
export const MAX_AGENTS_PER_PROJECT = 32;
export const MAX_VERSIONS_CACHE = 256;

const PROJECT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const LOOPBACK_ORIGIN_RE = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/;
const BLOCKED_SEGMENTS = new Set(["", ".", "..", "node_modules", "include", ".git"]);

export class CloudApiError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string) {
		super(code);
		this.status = status;
		this.code = code;
	}
}

export interface CloudServerOptions {
	port?: number;
	hostname?: string;
	dataDir?: string;
	authToken?: string;
	insecureLocal?: boolean;
	allowedOrigins?: string[];
}

export interface CompileResult {
	ok: boolean;
	version?: string;
	bytes?: number;
	moduleCount?: number;
	cssCount?: number;
	elapsedMs: number;
	diagnostics?: string;
}

export interface CloudAgentPresence {
	agentId: string;
	name: string;
	color?: string;
	state?: "looking" | "editing" | "loading" | "done" | "idle";
	status?: string;
	target?: string;
	x?: number;
	y?: number;
	cursor?: boolean;
}

interface StoredPresence extends CloudAgentPresence {
	expiresAt: number;
}

export function sanitizeProjectId(raw: string): string {
	const cleaned = raw.trim().toLowerCase();
	if (!PROJECT_ID_RE.test(cleaned)) {
		throw new CloudApiError(400, "ERR_INVALID_PROJECT_ID");
	}
	return cleaned;
}

function parseSafeSegments(relPath: string, requireSrcPrefix: boolean): string[] {
	if (!relPath || relPath.includes("\0")) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
	if (!normalized || normalized.endsWith("/")) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	const segments = normalized.split("/");
	for (const seg of segments) {
		if (BLOCKED_SEGMENTS.has(seg)) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
	}
	if (requireSrcPrefix && (segments[0] !== "src" || segments.length < 2)) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	return segments;
}

function isInsideRoot(target: string, root: string): boolean {
	return target === root || target.startsWith(root + path.sep);
}

/**
 * Resolves a project-relative file path synchronously, verifying realpath on existing ancestors,
 * blocking symlinks, node_modules, include, and restricting writes strictly to src/**.
 */
export function safeProjectFile(projectDir: string, relPath: string, opts: { write?: boolean } = {}): string {
	const write = opts.write === true;
	const segments = parseSafeSegments(relPath, write);

	let realRoot: string;
	try {
		realRoot = fs.realpathSync(projectDir);
	} catch {
		throw new CloudApiError(404, "ERR_PROJECT_NOT_FOUND");
	}

	const candidate = path.resolve(realRoot, ...segments);
	const expectedBase = write ? path.join(realRoot, "src") : realRoot;
	if (!candidate.startsWith(expectedBase + path.sep)) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}

	let cur = realRoot;
	let deepestExistingDir = realRoot;
	for (let i = 0; i < segments.length; i++) {
		cur = path.join(cur, segments[i]);
		let st: fs.Stats | undefined;
		try {
			st = fs.lstatSync(cur);
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === "ENOENT") break;
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		if (st.isSymbolicLink()) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		const isLast = i === segments.length - 1;
		if (!isLast && !st.isDirectory()) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		if (isLast && st.isDirectory()) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		if (!isLast) {
			deepestExistingDir = cur;
		}
	}

	let realParent: string;
	try {
		realParent = fs.realpathSync(deepestExistingDir);
	} catch {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	if (!isInsideRoot(realParent, realRoot)) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	if (write && deepestExistingDir !== realRoot && !isInsideRoot(realParent, path.join(realRoot, "src"))) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	return candidate;
}

/** Async variant of safeProjectFile using fs.promises for non-blocking request handlers. */
export async function safeProjectFileAsync(
	projectDir: string,
	relPath: string,
	opts: { write?: boolean } = {},
): Promise<string> {
	const write = opts.write === true;
	const segments = parseSafeSegments(relPath, write);

	let realRoot: string;
	try {
		realRoot = await fsp.realpath(projectDir);
	} catch {
		throw new CloudApiError(404, "ERR_PROJECT_NOT_FOUND");
	}

	const candidate = path.resolve(realRoot, ...segments);
	const expectedBase = write ? path.join(realRoot, "src") : realRoot;
	if (!candidate.startsWith(expectedBase + path.sep)) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}

	let cur = realRoot;
	let deepestExistingDir = realRoot;
	for (let i = 0; i < segments.length; i++) {
		cur = path.join(cur, segments[i]);
		let st: fs.Stats | undefined;
		try {
			st = await fsp.lstat(cur);
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === "ENOENT") break;
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		if (st.isSymbolicLink()) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		const isLast = i === segments.length - 1;
		if (!isLast && !st.isDirectory()) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		if (isLast && st.isDirectory()) {
			throw new CloudApiError(400, "ERR_INVALID_PATH");
		}
		if (!isLast) {
			deepestExistingDir = cur;
		}
	}

	let realParent: string;
	try {
		realParent = await fsp.realpath(deepestExistingDir);
	} catch {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	if (!isInsideRoot(realParent, realRoot)) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	if (write && deepestExistingDir !== realRoot && !isInsideRoot(realParent, path.join(realRoot, "src"))) {
		throw new CloudApiError(400, "ERR_INVALID_PATH");
	}
	return candidate;
}

export async function pathExists(target: string): Promise<boolean> {
	try {
		await fsp.access(target);
		return true;
	} catch {
		return false;
	}
}

export async function listProjectFilesAsync(projectDir: string): Promise<string[]> {
	const srcDir = path.join(projectDir, "src");
	if (!(await pathExists(srcDir))) return [];
	const out: string[] = [];
	const walk = async (dir: string, prefix: string) => {
		const entries = (await fsp.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) {
			if (entry.isSymbolicLink() || BLOCKED_SEGMENTS.has(entry.name)) continue;
			const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
			if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel);
			else if (entry.isFile()) out.push(`src/${rel}`);
		}
	};
	await walk(srcDir, "");
	return out;
}

/** Streams a Request or Response body via getReader(), aborting immediately once maxBytes is exceeded. */
export async function readBoundedText(msg: Request | Response, maxBytes: number): Promise<string> {
	const contentLength = msg.headers.get("content-length");
	if (contentLength !== null) {
		const declared = Number.parseInt(contentLength, 10);
		if (Number.isFinite(declared) && declared > maxBytes) {
			await msg.body?.cancel().catch(() => {});
			throw new CloudApiError(413, "ERR_PAYLOAD_TOO_LARGE");
		}
	}
	const stream = msg.body;
	if (stream === null) {
		return "";
	}
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value === undefined || value.byteLength === 0) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => {});
				throw new CloudApiError(413, "ERR_PAYLOAD_TOO_LARGE");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const combined = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		combined.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(combined);
}

export async function readBoundedJson<T>(req: Request, maxBytes: number): Promise<T> {
	const text = await readBoundedText(req, maxBytes);
	if (text.trim().length === 0) {
		return {} as T;
	}
	try {
		return JSON.parse(text) as T;
	} catch {
		throw new CloudApiError(400, "ERR_INVALID_BODY");
	}
}

export function runBoundedProcess(
	command: string,
	args: readonly string[],
	opts: { cwd?: string; timeoutMs: number; maxOutputBytes?: number },
): Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean }> {
	const cap = opts.maxOutputBytes ?? MAX_PROCESS_OUTPUT_BYTES;
	return new Promise((resolve) => {
		const proc = spawn(command, [...args], { cwd: opts.cwd, stdio: ["ignore", "pipe", "pipe"] });
		let stdout = "";
		let stderr = "";
		let settled = false;

		const timer = setTimeout(() => {
			if (!settled) {
				settled = true;
				proc.kill("SIGKILL");
				resolve({ code: 124, stdout, stderr, timedOut: true });
			}
		}, opts.timeoutMs);

		proc.stdout.on("data", (chunk) => {
			if (stdout.length < cap) stdout += String(chunk).slice(0, cap - stdout.length);
		});
		proc.stderr.on("data", (chunk) => {
			if (stderr.length < cap) stderr += String(chunk).slice(0, cap - stderr.length);
		});
		proc.on("error", () => {
			if (!settled) {
				settled = true;
				clearTimeout(timer);
				resolve({ code: 1, stdout, stderr, timedOut: false });
			}
		});
		proc.on("exit", (code) => {
			if (!settled) {
				settled = true;
				clearTimeout(timer);
				resolve({ code: code ?? 1, stdout, stderr, timedOut: false });
			}
		});
	});
}

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number) {
	if (map.has(key)) {
		map.delete(key);
	} else if (map.size >= limit) {
		const oldest = map.keys().next().value;
		if (oldest !== undefined) map.delete(oldest);
	}
	map.set(key, value);
}

export class PresenceStore {
	private readonly buckets = new Map<string, { rev: number; agents: Map<string, StoredPresence> }>();

	private getBucket(id: string) {
		let bucket = this.buckets.get(id);
		if (!bucket) {
			if (this.buckets.size >= MAX_PRESENCE_PROJECTS) {
				const oldest = this.buckets.keys().next().value;
				if (oldest !== undefined) this.buckets.delete(oldest);
			}
			bucket = { rev: 0, agents: new Map() };
			this.buckets.set(id, bucket);
		}
		return bucket;
	}

	pruneAndSnapshot(id: string): { rev: number; agents: CloudAgentPresence[] } {
		const bucket = this.getBucket(id);
		const now = Date.now();
		let removed = false;
		for (const [aid, entry] of bucket.agents) {
			if (entry.expiresAt <= now) {
				bucket.agents.delete(aid);
				removed = true;
			}
		}
		if (removed) bucket.rev++;
		const agents: CloudAgentPresence[] = [];
		for (const entry of bucket.agents.values()) {
			const { expiresAt: _exp, ...pub } = entry;
			agents.push(pub);
		}
		return { rev: bucket.rev, agents };
	}

	upsert(id: string, input: CloudAgentPresence & { ttlMs?: number }) {
		const bucket = this.getBucket(id);
		const ttl = Math.max(1000, Math.min(input.ttlMs ?? 20_000, 120_000));
		setBounded(
			bucket.agents,
			input.agentId,
			{
				agentId: input.agentId,
				name: input.name || input.agentId,
				color: input.color,
				state: input.state ?? "looking",
				status: input.status,
				target: input.target,
				x: input.x,
				y: input.y,
				cursor: input.cursor,
				expiresAt: Date.now() + ttl,
			},
			MAX_AGENTS_PER_PROJECT,
		);
		bucket.rev++;
		return this.pruneAndSnapshot(id);
	}

	remove(id: string, agentId?: string) {
		const bucket = this.getBucket(id);
		if (agentId) bucket.agents.delete(agentId);
		else bucket.agents.clear();
		bucket.rev++;
		return this.pruneAndSnapshot(id);
	}
}

export class CloudContext {
	readonly dataDir: string;
	readonly iconsDir: string;
	readonly authToken: string | undefined;
	readonly insecureLocal: boolean;
	readonly allowedOrigins: ReadonlySet<string>;
	readonly presence = new PresenceStore();

	private readonly versions = new Map<string, string>();
	private readonly liveSnapshots = new Map<string, { receivedAt: number; payload: unknown }>();
	private readonly compileLocks = new Map<string, Promise<CompileResult>>();

	constructor(opts: {
		dataDir: string;
		iconsDir: string;
		authToken: string | undefined;
		insecureLocal: boolean;
		allowedOrigins: ReadonlySet<string>;
	}) {
		this.dataDir = opts.dataDir;
		this.iconsDir = opts.iconsDir;
		this.authToken = opts.authToken;
		this.insecureLocal = opts.insecureLocal;
		this.allowedOrigins = opts.allowedOrigins;
	}

	projectPath(id: string): string {
		return path.join(this.dataDir, sanitizeProjectId(id));
	}

	isOriginAllowed(origin: string | null): boolean {
		if (!origin) return true;
		return LOOPBACK_ORIGIN_RE.test(origin) || this.allowedOrigins.has(origin);
	}

	corsHeaders(req: Request): Record<string, string> {
		const origin = req.headers.get("origin");
		const headers: Record<string, string> = { Vary: "Origin" };
		if (origin && this.isOriginAllowed(origin)) {
			headers["Access-Control-Allow-Origin"] = origin;
			headers["Access-Control-Allow-Methods"] = "GET,POST,PUT,DELETE,OPTIONS";
			headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
		}
		return headers;
	}

	checkAuth(req: Request): boolean {
		if (this.insecureLocal && !this.authToken) return true;
		if (!this.authToken) return false;
		const header = req.headers.get("authorization");
		if (!header || !header.startsWith("Bearer ")) return false;
		const provided = header.slice("Bearer ".length);
		const a = Buffer.from(provided, "utf8");
		const b = Buffer.from(this.authToken, "utf8");
		if (a.length !== b.length) return false;
		return crypto.timingSafeEqual(a, b);
	}

	async ensureLinkedDeps(dir: string): Promise<void> {
		const nm = path.join(dir, "node_modules");
		const inc = path.join(dir, "include");
		if (!(await pathExists(nm)) && (await pathExists(TEMPLATE_NODE_MODULES))) {
			await fsp.symlink(TEMPLATE_NODE_MODULES, nm, "dir");
		}
		if (!(await pathExists(inc)) && (await pathExists(TEMPLATE_INCLUDE))) {
			await fsp.symlink(TEMPLATE_INCLUDE, inc, "dir");
		}
	}

	async ensureProjectScaffold(id: string, isModule: boolean): Promise<string> {
		const dir = this.projectPath(id);
		if (!(await pathExists(path.join(dir, "hula.json")))) {
			createProject(dir, { isModule, registryDir: REGISTRY_DIR });
		}
		await this.ensureLinkedDeps(dir);
		return dir;
	}

	async getVersion(id: string): Promise<string> {
		const verFile = path.join(this.projectPath(id), "dist/version.txt");
		try {
			const v = (await fsp.readFile(verFile, "utf8")).trim();
			if (v) {
				setBounded(this.versions, id, v, MAX_VERSIONS_CACHE);
				return v;
			}
		} catch {
			// Fall back to in-memory cache
		}
		return this.versions.get(id) ?? "none";
	}

	setLiveSnapshot(id: string, payload: unknown): void {
		setBounded(this.liveSnapshots, id, { receivedAt: Date.now(), payload }, MAX_LIVE_SNAPSHOTS);
	}

	getLiveSnapshot(id: string): { receivedAt: number; payload: unknown } | undefined {
		return this.liveSnapshots.get(id);
	}

	compileProject(id: string): Promise<CompileResult> {
		const prev = this.compileLocks.get(id) ?? Promise.resolve<CompileResult>({ ok: true, elapsedMs: 0 });
		const nextRun = prev.catch(() => ({ ok: true, elapsedMs: 0 })).then(() => this.compileProjectDirect(id));
		this.compileLocks.set(id, nextRun);
		nextRun.finally(() => {
			if (this.compileLocks.get(id) === nextRun) this.compileLocks.delete(id);
		});
		return nextRun;
	}

	private async compileProjectDirect(id: string): Promise<CompileResult> {
		const t0 = performance.now();
		const dir = this.projectPath(id);
		const hulaJsonPath = path.join(dir, "hula.json");
		if (!(await pathExists(hulaJsonPath))) {
			return { ok: false, elapsedMs: 0, diagnostics: "ERR_PROJECT_NOT_FOUND" };
		}
		await this.ensureLinkedDeps(dir);

		const tsc = await runBoundedProcess(RBXTSC_BIN, [], { cwd: dir, timeoutMs: RBXTSC_TIMEOUT_MS });
		if (tsc.timedOut) {
			return { ok: false, elapsedMs: Math.round(performance.now() - t0), diagnostics: "ERR_COMPILE_TIMEOUT" };
		}
		if (tsc.code !== 0) {
			const combined = `${tsc.stdout}\n${tsc.stderr}`.trim().replaceAll(dir, ".");
			return {
				ok: false,
				elapsedMs: Math.round(performance.now() - t0),
				diagnostics: combined || "ERR_COMPILE_FAILED",
			};
		}

		try {
			const hulaConfig = JSON.parse(await fsp.readFile(hulaJsonPath, "utf8")) as Record<string, unknown>;
			const outFile = path.join(dir, "dist/latest.luau");
			const bundled = exportBundle({
				projectJson: path.join(dir, "default.project.json"),
				hulaConfig,
				out: outFile,
			});
			const bundleText = await fsp.readFile(outFile, "utf8");
			const hash = crypto.createHash("sha256").update(bundleText).digest("hex").slice(0, 10);
			const version = `${hash}-${Date.now().toString(36)}`;
			await fsp.writeFile(path.join(dir, "dist/version.txt"), version, "utf8");
			setBounded(this.versions, id, version, MAX_VERSIONS_CACHE);
			return {
				ok: true,
				version,
				bytes: bundled.bytes,
				moduleCount: bundled.moduleCount,
				cssCount: bundled.cssCount,
				elapsedMs: Math.round(performance.now() - t0),
			};
		} catch {
			return {
				ok: false,
				elapsedMs: Math.round(performance.now() - t0),
				diagnostics: "ERR_BUNDLE_FAILED",
			};
		}
	}

	async runSnapshot(projectDir: string, outPng: string, width: number, height: number): Promise<Record<string, unknown>> {
		const res = await runBoundedProcess("bun", [SNAPSHOT_RUNNER, projectDir, outPng, String(width), String(height)], {
			timeoutMs: SNAPSHOT_TIMEOUT_MS,
		});
		if (res.timedOut) {
			return { ok: false, code: "ERR_SNAPSHOT_TIMEOUT", error: "ERR_SNAPSHOT_TIMEOUT" };
		}
		const lines = res.stdout.trim().split("\n");
		const last = lines[lines.length - 1] ?? "";
		try {
			const parsed = JSON.parse(last) as Record<string, unknown>;
			if (parsed.ok !== true) {
				return { ok: false, code: "ERR_SNAPSHOT_FAILED", error: "ERR_SNAPSHOT_FAILED" };
			}
			return parsed;
		} catch {
			return { ok: false, code: "ERR_SNAPSHOT_FAILED", error: "ERR_SNAPSHOT_FAILED" };
		}
	}
}
