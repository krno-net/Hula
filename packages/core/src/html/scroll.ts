// Scroll isolation manager: ensures only the deepest ScrollingFrame under the cursor scrolls,
// and disables scrolling while Ctrl is held so Ctrl+Scroll zooms cleanly without nudging scrollbars.
import { isCtrlDown, isCtrlKey, onInputBegan, onInputEnded } from "../input";

function overlaps(a: GuiObject, b: GuiObject): boolean {
	const [p, q] = [a.AbsolutePosition, b.AbsolutePosition];
	const [s, t] = [a.AbsoluteSize, b.AbsoluteSize];
	return p.X < q.X + t.X && q.X < p.X + s.X && p.Y < q.Y + t.Y && q.Y < p.Y + s.Y;
}

/** Whether Roblox draws `a` over `b`: a child covers its parent, then ZIndex and order decide between siblings. */
function isInFront(a: ScrollingFrame, b: ScrollingFrame): boolean {
	if (a.IsDescendantOf(b)) return true;
	// The pointer left `b` for `a`, and the event for leaving is still to come.
	if (!overlaps(a, b)) return true;
	let from: Instance = a;
	while (from.Parent !== undefined && !b.IsDescendantOf(from.Parent)) from = from.Parent;
	const shared = from.Parent;
	// Lists in separate roots have no order here. The one entered last wins.
	if (shared === undefined || b === shared || b.IsDescendantOf(a)) return shared === undefined;
	const siblings = shared.GetChildren();
	const other = siblings.find((node) => node === b || b.IsDescendantOf(node));
	if (other === undefined) return true;
	const level = (node: Instance) => (node.IsA("GuiObject") ? node.ZIndex : 0);
	return level(from) !== level(other) ? level(from) > level(other) : siblings.indexOf(from) > siblings.indexOf(other);
}

export class ScrollManager {
	private readonly frames = new Set<ScrollingFrame>();
	private readonly hovered: ScrollingFrame[] = [];
	private ctrlHeld = false;
	private readonly connections: RBXScriptConnection[] = [];

	constructor() {
		const syncCtrl = () => {
			const held = isCtrlDown();
			if (held === this.ctrlHeld) return;
			this.ctrlHeld = held;
			this.sync();
		};
		this.connections.push(
			onInputBegan((input) => {
				if (isCtrlKey(input.KeyCode)) syncCtrl();
			}),
			onInputEnded((input) => {
				if (isCtrlKey(input.KeyCode)) syncCtrl();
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

	/** The list in front. The pointer can enter nested and covered lists together, in any order. */
	private current(): ScrollingFrame | undefined {
		let found: ScrollingFrame | undefined;
		for (const frame of this.hovered) if (found === undefined || isInFront(frame, found)) found = frame;
		return found;
	}

	private sync() {
		if (this.ctrlHeld) {
			for (const frame of this.frames) frame.ScrollingEnabled = false;
			return;
		}
		const active = this.current();
		if (active === undefined) {
			for (const frame of this.frames) frame.ScrollingEnabled = true;
			return;
		}
		for (const frame of this.frames) frame.ScrollingEnabled = frame === active;
	}
}
