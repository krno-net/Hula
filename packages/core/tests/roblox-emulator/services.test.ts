// Service signals and settings must be isolated across emulator runs.
import { expect, test } from "bun:test";
import { Enum, Instance, Vector2, resetRobloxRuntime, services } from "../../../emulator/index";
import { useEmulatorSession } from "./host-setup";

const { GuiService, Players, RunService, TweenService, UserInputService, Workspace } = services;

useEmulatorSession();

test("Roblox services inherit Instance and expose GetPropertyChangedSignal", () => {
	let cameraChanges = 0;
	const conn = Workspace.GetPropertyChangedSignal("CurrentCamera").Connect(() => {
		cameraChanges += 1;
	});
	const prevCam = Workspace.CurrentCamera;
	Workspace.CurrentCamera = Object.assign(new Instance("Camera", "Camera2"), {
		ViewportSize: new Vector2(1280, 720),
	}) as unknown as typeof Workspace.CurrentCamera;
	expect(cameraChanges).toBe(1);
	conn.Disconnect();
	Workspace.CurrentCamera = prevCam;

	expect(typeof Players.GetPropertyChangedSignal).toBe("function");
	expect(typeof UserInputService.GetPropertyChangedSignal).toBe("function");
	expect(typeof RunService.GetPropertyChangedSignal).toBe("function");
	expect(typeof GuiService.GetPropertyChangedSignal).toBe("function");
	expect(typeof TweenService.GetPropertyChangedSignal).toBe("function");
	const ugs = getUserGameSettings();
	expect(typeof ugs.GetPropertyChangedSignal).toBe("function");
});

test("reset restores UserGameSettings defaults and disconnects previous listeners", () => {
	const settings = getUserGameSettings();
	settings.MouseSensitivity = 2;
	settings.RotationType = Enum.RotationType.CameraRelative;
	const connection = settings.GetPropertyChangedSignal("MouseSensitivity").Connect(() => {});
	try {
		expect(connection.Connected).toBe(true);
		resetRobloxRuntime();
		const restored = getUserGameSettings();
		expect(restored).toBe(settings);
		expect(restored.MouseSensitivity).toBe(1);
		expect(restored.RotationType).toBe(Enum.RotationType.MovementRelative);
		expect(connection.Connected).toBe(false);
	} finally {
		connection.Disconnect();
	}
});

function getUserGameSettings() {
	type Settings = Instance & { MouseSensitivity: number; RotationType: typeof Enum.RotationType.MovementRelative };
	return (globalThis as unknown as { UserSettings(): { GetService(n: string): Settings } })
		.UserSettings()
		.GetService("UserGameSettings");
}
