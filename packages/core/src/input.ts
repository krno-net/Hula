// Single UserInputService gateway for @hula/core and registry UI components.
// Centralizes Ctrl modifier checks, input subscriptions, pointer location, focus checks, and cursor icons.
import { UserInputService } from "@rbxts/services";

/** Whether `keyCode` is LeftControl or RightControl. */
export function isCtrlKey(keyCode: Enum.KeyCode): boolean {
	return keyCode === Enum.KeyCode.LeftControl || keyCode === Enum.KeyCode.RightControl;
}

/** Whether either Control key is currently held down. */
export function isCtrlDown(): boolean {
	return UserInputService.IsKeyDown(Enum.KeyCode.LeftControl) || UserInputService.IsKeyDown(Enum.KeyCode.RightControl);
}

/** Current mouse pointer position in screen pixels. */
export function getMouseLocation(): Vector2 {
	return UserInputService.GetMouseLocation();
}

/** Currently focused TextBox, or undefined when unavailable. */
export function getFocusedTextBox(): TextBox | undefined {
	const [ok, focused] = pcall(() => UserInputService.GetFocusedTextBox());
	return ok ? focused : undefined;
}

/** Sets Roblox's active MouseIcon asset string. */
export function setMouseIcon(icon: string): void {
	UserInputService.MouseIcon = icon;
}

/** Subscribes to UserInputService.InputBegan. */
export function onInputBegan(callback: (input: InputObject, gameProcessed: boolean) => void): RBXScriptConnection {
	return UserInputService.InputBegan.Connect(callback);
}

/** Subscribes to UserInputService.InputChanged. */
export function onInputChanged(callback: (input: InputObject, gameProcessed: boolean) => void): RBXScriptConnection {
	return UserInputService.InputChanged.Connect(callback);
}

/** Subscribes to UserInputService.InputEnded. */
export function onInputEnded(callback: (input: InputObject, gameProcessed: boolean) => void): RBXScriptConnection {
	return UserInputService.InputEnded.Connect(callback);
}
