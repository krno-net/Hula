// The same process can run successive isolated hosts with ordinary JavaScript between them.
import { expect, test } from "bun:test";
import {
	Folder, ScreenGui, ReactMock, createRoot, advanceTasks, game, services, startEmulatorSession,
} from "./index";
import { task } from "./src/scheduler";

test("one host owns the globals, roots, connections and delayed tasks until disposal", () => {
	const size = Object.getOwnPropertyDescriptor(Map.prototype, "size");
	const match = String.prototype.match;
	const previousGame = Object.getOwnPropertyDescriptor(globalThis, "game");
	expect(typeof new Map().size).toBe("number");
	const session = startEmulatorSession();
	const parent = new Folder();
	let cleaned = false;
	let fired = false;
	const connection = services.RunService.Heartbeat.Connect(() => { fired = true; });
	const handle = task.delay(1, () => { fired = true; });
	try {
		expect(() => startEmulatorSession()).toThrow(/already active/);
		function Child() {
			ReactMock.useEffect(() => () => { cleaned = true; }, []);
			return ReactMock.createElement("frame");
		}
		createRoot(parent).render(ReactMock.createElement(Child));
		expect(parent.Children.length).toBe(1);
	} finally {
		session.dispose();
	}
	expect(cleaned).toBe(true);
	expect(parent.Children.length).toBe(0);
	expect(connection.Connected).toBe(false);
	expect(handle.cancelled).toBe(true);
	expect(Object.getOwnPropertyDescriptor(Map.prototype, "size")).toEqual(size);
	expect(String.prototype.match).toBe(match);
	expect(Object.getOwnPropertyDescriptor(globalThis, "game")).toEqual(previousGame);
	const next = startEmulatorSession();
	try {
		session.dispose();
		expect(typeof new Map().size).toBe("function");
		services.RunService.Heartbeat.Fire(1);
		advanceTasks(2);
		expect(fired).toBe(false);
	} finally {
		next.dispose();
	}
});

test("global and injected services share one tree and dispose its children", () => {
	const session = startEmulatorSession();
	const globals = globalThis as unknown as { Instance: new (name: string) => ScreenGui; game: typeof game };
	const screen = new globals.Instance("ScreenGui");
	screen.Name = "Preview";
	try {
		for (const [name, service] of Object.entries(services)) {
			expect(game.GetService(name)).toBe(service);
		}
		expect(screen).toBeInstanceOf(ScreenGui);
		screen.Parent = globals.game.GetService("StarterGui");
		expect(services.StarterGui.FindFirstChild("Preview")).toBe(screen);
	} finally {
		session.dispose();
	}
	expect(screen.Parent).toBeUndefined();
	expect(services.StarterGui.GetChildren().length).toBe(0);
});

test("failed effect cleanup leaves no active roots or globals behind", () => {
	const session = startEmulatorSession();
	const parent = new Folder();
	let cleaned = false;
	function Broken() {
		ReactMock.useEffect(() => () => { throw new Error("unmount failed"); }, []);
		ReactMock.useEffect(() => () => { cleaned = true; }, []);
		return ReactMock.createElement("frame");
	}
	createRoot(parent).render(ReactMock.createElement(Broken));
	createRoot(parent).render(ReactMock.createElement("frame"));
	expect(session.dispose).toThrow("unmount failed");
	expect(cleaned).toBe(true);
	expect(parent.Children).toHaveLength(0);
	expect(typeof new Map().size).toBe("number");
	startEmulatorSession().dispose();
});
