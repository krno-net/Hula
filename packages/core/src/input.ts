// Single UserInputService gateway for @hula/core and registry UI components.
// Centralizes Ctrl modifier checks, input subscriptions, pointer location, focus checks, and cursor icons.
import { UserInputService } from "@rbxts/services";

type PreviewInput = {
	began: UserInputService["InputBegan"];
	changed: UserInputService["InputChanged"];
	ended: UserInputService["InputEnded"];
	held: (key: Enum.KeyCode) => boolean;
	mouse: () => Vector2;
	focused: () => TextBox | undefined;
};

let preview: PreviewInput | undefined;

/** Installed by the Studio plugin before loading a preview component. */
export function bindPreviewInput(source: PreviewInput) {
	if (preview !== undefined) error("A preview is already using this Hula runtime");
	preview = source;
	return () => {
		if (preview === source) preview = undefined;
	};
}

export function isKeyDown(key: Enum.KeyCode): boolean {
	return preview !== undefined ? preview.held(key) : UserInputService.IsKeyDown(key);
}

/** Whether `keyCode` is LeftControl or RightControl. */
export function isCtrlKey(keyCode: Enum.KeyCode): boolean {
	return keyCode === Enum.KeyCode.LeftControl || keyCode === Enum.KeyCode.RightControl;
}

/** Whether either Control key is currently held down. */
export function isCtrlDown(): boolean {
	return isKeyDown(Enum.KeyCode.LeftControl) || isKeyDown(Enum.KeyCode.RightControl);
}

/** Current mouse pointer position in screen pixels. */
export function getMouseLocation(): Vector2 {
	return preview !== undefined ? preview.mouse() : UserInputService.GetMouseLocation();
}

/** Currently focused TextBox, or undefined when unavailable. */
export function getFocusedTextBox(): TextBox | undefined {
	if (preview !== undefined) return preview.focused();
	const [ok, focused] = pcall(() => UserInputService.GetFocusedTextBox());
	return ok ? focused : undefined;
}

/** Sets Roblox's active MouseIcon asset string. */
export function setMouseIcon(icon: string): void {
	if (preview === undefined) UserInputService.MouseIcon = icon;
}

/** Subscribes to UserInputService.InputBegan. */
export function onInputBegan(callback: (input: InputObject, gameProcessed: boolean) => void): RBXScriptConnection {
	return (preview?.began ?? UserInputService.InputBegan).Connect(callback);
}

/** Subscribes to UserInputService.InputChanged. */
export function onInputChanged(callback: (input: InputObject, gameProcessed: boolean) => void): RBXScriptConnection {
	return (preview?.changed ?? UserInputService.InputChanged).Connect(callback);
}

/** Subscribes to UserInputService.InputEnded. */
export function onInputEnded(callback: (input: InputObject, gameProcessed: boolean) => void): RBXScriptConnection {
	return (preview?.ended ?? UserInputService.InputEnded).Connect(callback);
}
