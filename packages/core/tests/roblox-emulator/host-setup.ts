// Shared test fixture. Register hooks in each caller so suites also run in isolation.
import { afterAll, afterEach, beforeAll } from "bun:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	Instance, TextButton, TextLabel, registerEmulatorModules, resetRobloxRuntime, startEmulatorSession,
} from "../../../emulator/index";

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

export let coreModule: typeof import("../../src/index");

registerEmulatorModules(path.join(ROOT_DIR, "packages/core/src/index.ts"), () => coreModule);

export function useEmulatorSession() {
	let session: ReturnType<typeof startEmulatorSession>;
	beforeAll(() => {
		session = startEmulatorSession();
	});
	afterEach(resetRobloxRuntime);
	afterAll(() => session.dispose());
}

export function useCore() {
	useEmulatorSession();
	beforeAll(async () => {
		coreModule = await import("../../src/index");
	});
}

export function collectInstances<T extends Instance>(root: Instance, pred: (inst: Instance) => inst is T): T[] {
	const out: T[] = [];
	const walk = (node: Instance) => {
		if (pred(node)) out.push(node);
		for (const ch of node.Children) walk(ch);
	};
	walk(root);
	return out;
}

export function findAllText(node: Instance): string {
	const parts: string[] = [];
	const walk = (n: Instance) => {
		if (n instanceof TextLabel && n.Text) parts.push(n.Text);
		for (const ch of n.Children) walk(ch);
	};
	walk(node);
	return parts.join(" ").trim();
}

export function findButtonByText(root: Instance, exactText: string): TextButton | undefined {
	const buttons = collectInstances(root, (n): n is TextButton => n instanceof TextButton);
	return buttons.find((b) => b.Text.trim() === exactText || findAllText(b) === exactText);
}

export function findGuiByTextSubstring(root: Instance, substr: string): TextLabel | undefined {
	const labels = collectInstances(root, (n): n is TextLabel => n instanceof TextLabel);
	return labels.find((l) => l.Text.includes(substr));
}
