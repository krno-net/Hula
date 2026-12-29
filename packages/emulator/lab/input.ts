// Turn steps such as "click Save" into the events Roblox sends for a real pointer and keyboard.
import { Enum, GuiObject, Instance, ScrollingFrame, TextBox, TextButton, UserInputService, Vector2, services } from "../index";
import { ImageButton, type InputObject } from "../src/instances";
import { Vector3 } from "../src/datatypes";

type Point = { x: number; y: number };
type Button = TextButton | ImageButton;

const isButton = (node: Instance): node is Button => node instanceof TextButton || node instanceof ImageButton;

function contains(node: GuiObject, { x, y }: Point): boolean {
	const { AbsolutePosition: p, AbsoluteSize: s } = node;
	return x >= p.X && y >= p.Y && x < p.X + s.X && y < p.Y + s.Y;
}

/** Every visible object at the point, front to back, with clipped areas left out. */
export function stackAt(root: Instance, point: Point): GuiObject[] {
	const painted: GuiObject[] = [];
	const visit = (node: Instance) => {
		const children = node.Children.map((child, index) => ({ child, index, z: child instanceof GuiObject ? child.ZIndex : 1 }))
			.sort((a, b) => a.z - b.z || a.index - b.index);
		for (const { child } of children) {
			if (child instanceof GuiObject) {
				if (!child.Visible) continue;
				const inside = contains(child, point);
				if (inside) painted.push(child);
				if (!inside && (child.ClipsDescendants || child.ClassName === "CanvasGroup")) continue;
			}
			visit(child);
		}
	};
	visit(root);
	return painted.reverse();
}

export class Pointer {
	private position: Point = { x: -1, y: -1 };
	private hovered = new Set<GuiObject>();
	private pressed: { stack: GuiObject[]; button?: Button } | undefined;

	constructor(private readonly root: Instance) {}

	get at(): Point {
		return this.position;
	}

	private event(type: keyof typeof Enum.UserInputType, state: keyof typeof Enum.UserInputState, delta = Vector3.zero): InputObject {
		return {
			UserInputType: Enum.UserInputType[type] as InputObject["UserInputType"], KeyCode: Enum.KeyCode.Unknown,
			Position: new Vector3(this.position.x, this.position.y, 0), Delta: delta,
			UserInputState: Enum.UserInputState[state] as InputObject["UserInputState"],
		};
	}

	/** Objects that receive the pointer: down to the first one that sinks input, plus its ancestors. */
	private receivers(point: Point): GuiObject[] {
		const stack = stackAt(this.root, point);
		const sink = stack.findIndex((node) => node.Active || isButton(node) || node instanceof TextBox);
		if (sink < 0) return stack;
		return stack.filter((node, index) => index <= sink || stack[sink].IsDescendantOf(node));
	}

	/** The object that takes input here first, if it keeps the pointer from reaching `target`. */
	blocker(target?: GuiObject): GuiObject | undefined {
		const stack = this.receivers(this.position);
		if (target && stack.includes(target)) return undefined;
		return stack.find((node) => node.Active || isButton(node) || node instanceof TextBox);
	}

	/** Refresh hover after a move or after the UI changed under a still pointer. */
	move(point: Point = this.position): void {
		const delta = new Vector3(point.x - this.position.x, point.y - this.position.y, 0);
		this.position = point;
		UserInputService.setMouseLocation(point.x, point.y);
		const now = new Set(this.receivers(point));
		for (const node of this.hovered) if (!now.has(node)) node.MouseLeave.Fire(point.x, point.y);
		for (const node of now) if (!this.hovered.has(node)) node.MouseEnter.Fire(point.x, point.y);
		this.hovered = now;
		if (delta.X === 0 && delta.Y === 0) return;
		const event = this.event("MouseMovement", "Change", delta);
		for (const node of new Set([...now, ...(this.pressed?.stack ?? [])])) {
			node.MouseMoved.Fire(point.x, point.y);
			node.InputChanged.Fire(event);
		}
		UserInputService.InputChanged.Fire(event, false);
	}

	down(kind: "MouseButton1" | "MouseButton2" = "MouseButton1"): void {
		const stack = this.receivers(this.position);
		const button = stack.find((node) => isButton(node) || node instanceof TextBox || node.Active);
		this.pressed = { stack, button: button && isButton(button) ? button : undefined };
		const event = this.event(kind, "Begin");
		UserInputService.InputBegan.Fire(event, button !== undefined);
		const { focused } = TextBox;
		if (focused && !stack.includes(focused)) focused.ReleaseFocus();
		for (const node of stack) node.InputBegan.Fire(event);
		if (kind !== "MouseButton1") return;
		if (this.pressed.button instanceof TextButton) this.pressed.button.MouseButton1Down.Fire(this.position.x, this.position.y);
		if (button instanceof TextBox && button.TextEditable) button.CaptureFocus();
	}

	up(kind: "MouseButton1" | "MouseButton2" = "MouseButton1"): void {
		const { pressed } = this;
		this.pressed = undefined;
		const event = this.event(kind, "End");
		for (const node of pressed?.stack ?? []) node.InputEnded.Fire(event);
		UserInputService.InputEnded.Fire(event, pressed?.button !== undefined);
		const button = pressed?.button;
		if (!button || !this.receivers(this.position).includes(button)) return;
		if (kind === "MouseButton2") {
			if (button instanceof TextButton) button.MouseButton2Click.Fire();
			return;
		}
		if (button instanceof TextButton) button.MouseButton1Up.Fire(this.position.x, this.position.y);
		button.MouseButton1Click.Fire();
		button.Activated.Fire(event, 1);
	}

	/** Positive pixels scroll down, as in a browser. Returns the list that moved. */
	wheel(pixels: number): ScrollingFrame | undefined {
		const stack = this.receivers(this.position);
		UserInputService.fireWheel(pixels > 0 ? -1 : 1);
		const list = stack.find((node): node is ScrollingFrame =>
			node instanceof ScrollingFrame && node.ScrollingEnabled && node.AbsoluteCanvasSize.Y > node.AbsoluteWindowSize.Y + 1);
		if (!list) return undefined;
		const limit = list.AbsoluteCanvasSize.Y - list.AbsoluteWindowSize.Y;
		list.CanvasPosition = new Vector2(list.CanvasPosition.X, Math.min(Math.max(list.CanvasPosition.Y + pixels, 0), limit));
		return list;
	}
}

export function pressKey(name: string): void {
	const KeyCode = (Enum.KeyCode as unknown as Record<string, InputObject["KeyCode"]>)[name];
	const { focused } = TextBox;
	UserInputService.fireInputBegan({ KeyCode }, focused !== undefined);
	const selected = services.GuiService.SelectedObject;
	if (name === "Return" && !focused && selected && isButton(selected)) selected.Activated.Fire({ KeyCode } as InputObject, 1);
	if (focused && name === "Backspace") focused.Text = [...focused.Text].slice(0, -1).join("");
	if (focused && (name === "Return" || name === "Escape")) focused.ReleaseFocus(name === "Return");
	UserInputService.fireInputEnded({ KeyCode }, focused !== undefined);
}

export function typeText(text: string): void {
	const { focused } = TextBox;
	if (!focused) throw new Error("No text box has focus. Click one first.");
	focused.Text += text;
	focused.CursorPosition = focused.Text.length + 1;
}
