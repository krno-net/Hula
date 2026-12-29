// Evaluate a project's compiled modules against the emulated Roblox packages.
import { Enum, Folder, Instance, ReactMock, ReactRobloxMock, ReplicatedStorage, StringValue, game, services } from "../index";
import { EnumItem } from "../src/datatypes";
import { LabPromise, waits } from "./promise";

export interface ProjectSource {
	/** CommonJS code by file, with each import specifier resolved to a file or a known package. */
	modules: Record<string, { code: string; imports: Record<string, string> }>;
	entry: string;
	/** Stylesheets by path below the shared styles folder, without the extension. */
	styles: { path: string; css: string }[];
	/** Where the styles folder sits below ReplicatedStorage. */
	stylesPath: string[];
}

export type Exports = Record<string, unknown>;

/** Services and enum items the emulator does not model still resolve, so unrelated game code can load. */
export function installLenientGlobals(): void {
	const extra = new Map<string, Instance>();
	const known = game.GetService;
	game.GetService = ((name: string) => {
		const service = known(name) ?? extra.get(name) ?? new Instance(name, name);
		if (!known(name)) extra.set(name, service);
		return service;
	}) as typeof known;
	const groups = new Map<string, unknown>();
	const lenientEnum = new Proxy(Enum, {
		get(target, name: string) {
			if (typeof name !== "string") return Reflect.get(target, name);
			if (!groups.has(name)) groups.set(name, lenientGroup((Reflect.get(target, name) ?? {}) as Record<string, unknown>));
			return groups.get(name);
		},
	});
	Object.assign(globalThis, {
		Enum: lenientEnum,
		workspace: game.Workspace,
		script: new Folder("script"),
		typeOf: (value: unknown) => (value === undefined ? "nil" : value instanceof Instance ? "Instance" : typeof value === "object" ? "table" : typeof value),
		classIs: (value: Instance, name: string) => value.ClassName === name,
		tick: () => (globalThis as unknown as { os: { clock(): number } }).os.clock(),
		time: () => (globalThis as unknown as { os: { clock(): number } }).os.clock(),
		$range: (from: number, to: number, step = 1) =>
			Array.from({ length: Math.max(Math.floor((to - from) / step) + 1, 0) }, (_, i) => from + i * step),
	});
}

function lenientGroup(group: Record<string, unknown>) {
	return new Proxy(group, {
		get(target, name) {
			if (typeof name === "string" && !(name in target) && /^[A-Z]/.test(name)) {
				target[name] = new EnumItem(name, Object.keys(target).length + 1000, target);
			}
			return Reflect.get(target, name);
		},
	});
}

function child(parent: Instance, name: string): Folder {
	const found = parent.FindFirstChild(name);
	if (found) return found as Folder;
	const folder = new Folder(name);
	folder.Parent = parent;
	return folder;
}

/** Create the stylesheets, or update them in place so the running interface restyles without losing its state. */
export function mountStyles({ styles, stylesPath }: Pick<ProjectSource, "styles" | "stylesPath">): Folder {
	const root = stylesPath.reduce(child, ReplicatedStorage as Instance) as Folder;
	const stale = new Set(root.GetDescendants().filter((node) => node instanceof StringValue));
	for (const { path, css } of styles) {
		const parts = path.split("/");
		const name = parts.pop()!;
		const parent = parts.reduce(child, root as Instance);
		const existing = parent.Children.find((node): node is StringValue => node instanceof StringValue && node.Name === name);
		if (existing) {
			existing.Value = css;
			stale.delete(existing);
		} else {
			new StringValue(name, css).Parent = parent;
		}
	}
	for (const sheet of stale) sheet.Destroy();
	return root;
}

export function evaluate(source: ProjectSource, core: Exports): (file: string) => Exports {
	const packages: Record<string, unknown> = {
		"@hula/core": core,
		"@rbxts/react": ReactMock,
		"@rbxts/react-roblox": ReactRobloxMock,
		"@rbxts/services": new Proxy(services, { get: (target, name) => (typeof name === "string" ? game.GetService(name) : Reflect.get(target, name)) }),
	};
	const loaded = new Map<string, { exports: Exports }>();
	return function load(file: string): Exports {
		const done = loaded.get(file);
		if (done) return done.exports;
		const compiled = source.modules[file];
		if (!compiled) throw new Error(`Missing module ${file}`);
		const module = { exports: {} as Exports };
		loaded.set(file, module);
		const require = (spec: string) => {
			const target = compiled.imports[spec] ?? spec;
			if (Object.hasOwn(packages, target)) return packages[target];
			if (source.modules[target]) return load(target);
			throw new Error(
				`${file} imports ${spec}. The lab runs your TSX, @hula/core and React, but not other Luau packages. ` +
				"Preview a component that gets this data through props, or add a named preview with sample data.",
			);
		};
		const run = new Function("require", "module", "exports", "Promise", ...Object.keys(waits), `${compiled.code}\n//# sourceURL=${file}`);
		run(require, module, module.exports, LabPromise, ...Object.values(waits));
		return module.exports;
	};
}
