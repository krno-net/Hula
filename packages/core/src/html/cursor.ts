// Translates CSS `cursor` into Roblox's UserInputService.MouseIcon using a hover stack,
// so nested elements (e.g. a button inside a card) cleanly restore the parent cursor on leave/unmount.
import { UserInputService } from "@rbxts/services";

const CURSOR_ASSETS: Record<string, string> = {
	pointer: "rbxasset://SystemCursors/PointingHand",
	text: "rbxasset://SystemCursors/IBeam",
	"not-allowed": "rbxasset://SystemCursors/Forbidden",
	"no-drop": "rbxasset://SystemCursors/Forbidden",
	grab: "rbxasset://SystemCursors/OpenHand",
	grabbing: "rbxasset://SystemCursors/ClosedHand",
	move: "rbxasset://SystemCursors/SizeAll",
	"all-scroll": "rbxasset://SystemCursors/SizeAll",
	"ew-resize": "rbxasset://SystemCursors/SizeEW",
	"col-resize": "rbxasset://SystemCursors/SizeEW",
	"ns-resize": "rbxasset://SystemCursors/SizeNS",
	"row-resize": "rbxasset://SystemCursors/SizeNS",
	"nwse-resize": "rbxasset://SystemCursors/SizeNWSE",
	"nesw-resize": "rbxasset://SystemCursors/SizeNESW",
	crosshair: "rbxasset://SystemCursors/Cross",
	wait: "rbxasset://SystemCursors/Wait",
	progress: "rbxasset://SystemCursors/Wait",
	default: "rbxasset://SystemCursors/Arrow",
	auto: "",
};

interface CursorEntry {
	id: number;
	cursor: string;
}

export class CursorManager {
	private readonly stack: CursorEntry[] = [];
	private activeIcon = "";
	private seq = 0;

	/** Allocates a unique handle ID for a mounted element. */
	allocate(): number {
		return ++this.seq;
	}

	/** Pushes or updates an element's cursor when the pointer enters it. */
	enter(id: number, cursor: string) {
		for (let i = 0; i < this.stack.size(); i++) {
			if (this.stack[i].id === id) {
				this.stack.remove(i);
				break;
			}
		}
		this.stack.push({ id, cursor });
		this.sync();
	}

	/** Updates an already-hovered element's cursor when its computed style changes (e.g. disabled). */
	update(id: number, cursor: string) {
		for (let i = 0; i < this.stack.size(); i++) {
			if (this.stack[i].id === id) {
				if (this.stack[i].cursor === cursor) return;
				this.stack[i].cursor = cursor;
				this.sync();
				return;
			}
		}
	}

	/** Removes an element from the hover stack on MouseLeave or unmount. */
	leave(id: number) {
		for (let i = this.stack.size() - 1; i >= 0; i--) {
			if (this.stack[i].id === id) {
				this.stack.remove(i);
				this.sync();
				return;
			}
		}
	}

	/** Resets the cursor when the HulaProvider unmounts. */
	dispose() {
		this.stack.clear();
		this.apply("");
	}

	private sync() {
		let wanted = "";
		for (let i = this.stack.size() - 1; i >= 0; i--) {
			const c = this.stack[i].cursor.lower();
			if (c !== "" && c !== "auto") {
				wanted = (CURSOR_ASSETS[c] as string | undefined) ?? "";
				break;
			}
		}
		this.apply(wanted);
	}

	private apply(icon: string) {
		if (this.activeIcon === icon) return;
		this.activeIcon = icon;
		UserInputService.MouseIcon = icon;
	}
}
