// Project scaffolder for `hula init [dir] [--module] [--local]` (alias: `hula create`).
// Supports standard Roblox apps AND Rayfield-style single-folder module libraries exportable to a single-file loadstring bundle.

import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { CLI_TARBALL, CORE_TARBALL, releaseTarballUrl } from "../distribution/updater.mjs";

function writeFile(dest, content) {
	mkdirSync(dirname(dest), { recursive: true });
	writeFileSync(dest, content, { encoding: "utf8", flag: "wx" });
}

export const starterStyles = ["theme.css", "components/button.css", "components/card.css", "components/switch.css"];

// Both initializers and existing projects use the same public, mode-specific guide.
export function projectGuide(mode) {
	if (mode !== "app" && mode !== "module") throw new Error('Expected mode "app" or "module" in hula.json.');
	return readFileSync(new URL(`./guide-${mode}.md`, import.meta.url), "utf8");
}

export function installGuide(dir, guide) {
	try {
		writeFile(join(dir, "AGENTS.md"), guide);
		return "Created AGENTS.md with Hula development instructions.";
	} catch (error) {
		if (error.code !== "EEXIST") throw error;
		return "Kept existing AGENTS.md. Run hula agent setup --print to review the Hula instructions.";
	}
}

const MODULE_INDEX_TSX = `// Rayfield-style Hula UI Library entrypoint.
// Export any functions/classes you want callers to use after \`local Lib = loadstring(game:HttpGet("..."))()\`.
import React, { useEffect, useState } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players, ReplicatedStorage } from "@rbxts/services";
import { Hula, HulaProvider } from "@hula/core";

export interface WindowOptions {
	Title: string;
	Subtitle?: string;
	Dark?: boolean;
}

interface ButtonItem {
	kind: "button";
	id: number;
	label: string;
	callback: () => void;
}

interface ToggleItem {
	kind: "toggle";
	id: number;
	label: string;
	value: boolean;
	callback: (value: boolean) => void;
}

type ControlItem = ButtonItem | ToggleItem;

export interface WindowHandle {
	AddButton: (label: string, callback: () => void) => void;
	AddToggle: (label: string, defaultValue: boolean, callback: (value: boolean) => void) => void;
	SetVisible: (visible: boolean) => void;
	Destroy: () => void;
}

/** Creates a floating Hula window with imperative Rayfield-style builder methods. */
export function CreateWindow(options: WindowOptions): WindowHandle {
	const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui");
	const styles = ReplicatedStorage.WaitForChild("TS").WaitForChild("styles");

	let nextId = 1;
	let items: ControlItem[] = [];
	let visible = true;
	let notify: (() => void) | undefined;

	const WindowView = () => {
		const [, setTick] = useState(0);
		useEffect(() => {
			notify = () => setTick((n) => n + 1);
			return () => {
				notify = undefined;
			};
		}, []);

		if (!visible) return <></>;
		return (
			<div style="position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none">
				<div class="card" style="width: 24rem; pointer-events: auto">
					<div class="card-header">
						<h3 class="card-title">{options.Title}</h3>
						{options.Subtitle !== undefined ? <p class="card-description">{options.Subtitle}</p> : undefined}
					</div>
					<div class="card-content" style="display: flex; flex-direction: column; gap: 0.5rem">
						{items.map((item) =>
							item.kind === "button" ? (
								<button key={\`b-\${item.id}\`} class="btn" style="width: 100%" onClick={() => item.callback()}>
									{item.label}
								</button>
							) : (
								<div key={\`t-\${item.id}\`} style="display: flex; align-items: center; justify-content: space-between">
									<span>{item.label}</span>
									<input
										class="switch"
										type="checkbox"
										checked={item.value}
										onChange={(e) => {
											item.value = e.target.checked;
											notify?.();
											item.callback(e.target.checked);
										}}
									/>
								</div>
							),
						)}
					</div>
				</div>
			</div>
		);
	};

	const root = createRoot(new Instance("Folder"));
	root.render(
		createPortal(
			<screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling}>
				<HulaProvider styles={styles} className={options.Dark !== false ? "dark" : ""}>
					<WindowView />
				</HulaProvider>
			</screengui>,
			playerGui,
		),
	);

	return {
		AddButton: (label, callback) => {
			items = [...items, { kind: "button", id: nextId++, label, callback }];
			notify?.();
		},
		AddToggle: (label, defaultValue, callback) => {
			items = [...items, { kind: "toggle", id: nextId++, label, value: defaultValue, callback }];
			notify?.();
		},
		SetVisible: (v) => {
			visible = v;
			notify?.();
		},
		Destroy: () => {
			root.unmount();
		},
	};
}
`;

const APP_COMPONENT_TSX = `import { Hula } from "@hula/core";

export function App() {
	return (
		<div style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%">
			<div id="welcome" class="card" style="width: 24rem">
				<div class="card-header">
					<h3 class="card-title">Hello Hula</h3>
					<p class="card-description">Edit src/client/App.tsx to get started.</p>
				</div>
				<div class="card-content">
					<button id="action" class="btn" onClick={() => print("Clicked!")}>
						Click me
					</button>
				</div>
			</div>
		</div>
	);
}
`;

const APP_MAIN_TSX = `import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players, ReplicatedStorage } from "@rbxts/services";
import { Hula, HulaProvider } from "@hula/core";
import { App } from "./App";

const playerGui = Players.LocalPlayer.WaitForChild("PlayerGui");
const styles = ReplicatedStorage.WaitForChild("TS").WaitForChild("styles");
const root = createRoot(new Instance("Folder"));
root.render(
	createPortal(
		<screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling}>
			<HulaProvider styles={styles} className="dark">
				<App />
			</HulaProvider>
		</screengui>,
		playerGui,
	),
);
`;

function toPosixLink(fromDir, targetDir) {
	const rel = relative(fromDir, targetDir).replaceAll("\\", "/");
	const normalized = rel.startsWith(".") ? rel : `./${rel}`;
	return `link:${normalized}`;
}

export function createProject(targetDir, { isModule, registryDir, hulaVersion = "0.1.0", local = false, cliDir } = {}) {
	const dir = resolve(targetDir);
	const name = basename(dir).toLowerCase().replace(/[^a-z0-9-_]/g, "-") || "hula-project";
	const entries = isModule
		? { "src/shared/index.tsx": MODULE_INDEX_TSX }
		: { "src/client/App.tsx": APP_COMPONENT_TSX, "src/client/main.client.tsx": APP_MAIN_TSX };
	const outputs = [
		"hula.json", "package.json", "tsconfig.json", "default.project.json",
		...Object.keys(entries), ...starterStyles.map((file) => "src/shared/styles/" + file),
	];
	for (const file of outputs) {
		if (lstatSync(join(dir, file), { throwIfNoEntry: false })) {
			throw new Error(`${targetDir} already contains ${file}. Choose a new or empty project directory.`);
		}
	}

	let coreSpec;
	let cliSpec;
	if (local) {
		const packagesRoot = resolve(cliDir ?? dirname(registryDir), "..");
		const coreDir = join(packagesRoot, "core");
		const localCliDir = join(packagesRoot, "cli");
		if (!existsSync(join(coreDir, "package.json"))) {
			throw new Error("--local requires running hula from a local Hula repository checkout");
		}
		coreSpec = toPosixLink(dir, coreDir);
		cliSpec = toPosixLink(dir, localCliDir);
	} else {
		coreSpec = releaseTarballUrl(hulaVersion, CORE_TARBALL);
		cliSpec = releaseTarballUrl(hulaVersion, CLI_TARBALL);
	}

	const pkg = {
		name,
		private: true,
		version: "0.1.0",
		scripts: {
			dev: "hula dev",
			stop: "hula stop",
			restart: "hula restart",
			status: "hula status",
			doctor: "hula doctor",
			build: "hula build",
			export: "hula export",
			add: "hula add",
			"update:hula": "hula update",
		},
		dependencies: {
			"@hula/core": coreSpec,
			"@rbxts/react": "17.3.13-ts.1",
			"@rbxts/react-roblox": "17.3.13-ts.1",
			"@rbxts/services": "1.6.0",
		},
		devDependencies: {
			"@rbxts/compiler-types": "3.0.0-types.0",
			"@rbxts/types": "1.0.963",
			hula: cliSpec,
			"roblox-ts": "3.0.0",
			typescript: "5.5.3",
		},
	};

	const tsconfig = {
		compilerOptions: {
			allowSyntheticDefaultImports: true,
			downlevelIteration: true,
			experimentalDecorators: true,
			forceConsistentCasingInFileNames: true,
			jsx: "react",
			jsxFactory: "Hula.createElement",
			jsxFragmentFactory: "Hula.Fragment",
			module: "commonjs",
			moduleDetection: "force",
			moduleResolution: "Node",
			noLib: true,
			resolveJsonModule: true,
			strict: true,
			target: "ESNext",
			typeRoots: ["node_modules/@rbxts", "node_modules/@hula"],
			rootDir: "src",
			outDir: "out",
			baseUrl: "src",
			// A linked core brings its own copy of React's types, which roblox-ts would resolve outside this project.
			...(local && { paths: { "@rbxts/react": ["../node_modules/@rbxts/react"] } }),
		},
	};

	const rojoTree = {
		$className: "DataModel",
		ReplicatedStorage: {
			$className: "ReplicatedStorage",
			rbxts_include: {
				$path: "include",
				node_modules: {
					$className: "Folder",
					"@rbxts": { $path: "node_modules/@rbxts" },
					"@rbxts-js": { $path: "node_modules/@rbxts-js" },
					"@hula": {
						$className: "Folder",
						core: { $className: "Folder", out: { $path: "node_modules/@hula/core/out" } },
					},
				},
			},
			TS: { $path: "out/shared" },
		},
	};
	if (!isModule) {
		rojoTree.StarterPlayer = {
			$className: "StarterPlayer",
			StarterPlayerScripts: { $className: "StarterPlayerScripts", TS: { $path: "out/client" } },
		};
	}

	const defaultProject = {
		name,
		globIgnorePaths: ["**/package.json", "**/tsconfig.json"],
		syncRules: [{ pattern: "*.css", use: "text" }],
		tree: rojoTree,
	};

	const hulaJson = isModule
		? { mode: "module", entry: "ReplicatedStorage/TS", styles: "shared/styles" }
		: { mode: "app", styles: "shared/styles", studioPreview: false };

	const guide = projectGuide(hulaJson.mode);
	writeFile(join(dir, "package.json"), JSON.stringify(pkg, null, "\t") + "\n");
	writeFile(join(dir, "tsconfig.json"), JSON.stringify(tsconfig, null, "\t") + "\n");
	writeFile(join(dir, "default.project.json"), JSON.stringify(defaultProject, null, "\t") + "\n");
	writeFile(join(dir, "hula.json"), JSON.stringify(hulaJson, null, "\t") + "\n");

	// Starter styles from registry
	for (const style of starterStyles) {
		const dest = join(dir, "src/shared/styles", style);
		mkdirSync(dirname(dest), { recursive: true });
		copyFileSync(join(registryDir, style), dest, constants.COPYFILE_EXCL);
	}

	for (const [file, contents] of Object.entries(entries)) writeFile(join(dir, file), contents);

	return { dir, name, isModule, guideMessage: installGuide(dir, guide) };
}
