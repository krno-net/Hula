// Scroll isolation manager: ensures only the deepest ScrollingFrame under the cursor scrolls,
// and disables scrolling while Ctrl is held so Ctrl+Scroll zooms cleanly without nudging scrollbars.
import { UserInputService } from "@rbxts/services";

export class ScrollManager {
	private readonly frames = new Set<ScrollingFrame>();
	private readonly hovered: ScrollingFrame[] = [];
	private ctrlHeld = false;
	private readonly connections: RBXScriptConnection[] = [];

	constructor() {
		const syncCtrl = () => {
			const held =
				UserInputService.IsKeyDown(Enum.KeyCode.LeftControl) || UserInputService.IsKeyDown(Enum.KeyCode.RightControl);
			if (held === this.ctrlHeld) return;
			this.ctrlHeld = held;
			this.sync();
		};
		this.connections.push(
			UserInputService.InputBegan.Connect((input) => {
				if (input.KeyCode === Enum.KeyCode.LeftControl || input.KeyCode === Enum.KeyCode.RightControl) syncCtrl();
			}),
			UserInputService.InputEnded.Connect((input) => {
				if (input.KeyCode === Enum.KeyCode.LeftControl || input.KeyCode === Enum.KeyCode.RightControl) syncCtrl();
			}),
		);
	}

	register(frame: ScrollingFrame) {
		this.frames.add(frame);
		this.sync();
	}

	unregister(frame: ScrollingFrame) {
		this.frames.delete(frame);
		this.removeHover(frame);
		this.sync();
	}

	enter(frame: ScrollingFrame) {
		this.removeHover(frame);
		this.hovered.push(frame);
		this.sync();
	}

	leave(frame: ScrollingFrame) {
		this.removeHover(frame);
		this.sync();
	}

	dispose() {
		for (const conn of this.connections) conn.Disconnect();
		this.connections.clear();
		this.hovered.clear();
		for (const frame of this.frames) frame.ScrollingEnabled = true;
		this.frames.clear();
	}

	private removeHover(frame: ScrollingFrame) {
		for (let i = this.hovered.size() - 1; i >= 0; i--) {
			if (this.hovered[i] === frame) this.hovered.remove(i);
		}
	}

	private sync() {
		if (this.ctrlHeld) {
			for (const frame of this.frames) frame.ScrollingEnabled = false;
			return;
		}
		const active = this.hovered[this.hovered.size() - 1];
		if (active === undefined) {
			for (const frame of this.frames) frame.ScrollingEnabled = true;
			return;
		}
		for (const frame of this.frames) frame.ScrollingEnabled = frame === active;
	}
}
