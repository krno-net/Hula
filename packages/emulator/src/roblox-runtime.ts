// A host process runs one Luau session at a time. Dispose before opening another.
import { installRobloxBindings } from "./globals";
import { setWholeOffsets } from "./datatypes";
import { setNativeEffects } from "./instances";
import { resetReactHost } from "./react-host";
import { advanceTasks, resetTasks, setVirtualTime } from "./scheduler";
import { resetServices, RunService } from "./services";
import { resetTweens, stepTweens } from "./tween";

/**
 * virtualTime plays tweens at their real length as stepFrame moves the clock.
 * nativeEffects follows current Studio: UIShadow, per-corner radii and whole pixel offsets.
 */
export function startEmulatorSession({ virtualTime = false, nativeEffects = false } = {}) {
	const restore = installRobloxBindings();
	setVirtualTime(virtualTime);
	setNativeEffects(nativeEffects);
	setWholeOffsets(nativeEffects);
	let closed = false;
	return {
		dispose() {
			if (closed) return;
			closed = true;
			try {
				resetRobloxRuntime();
			} finally {
				restore();
			}
		},
	};
}

/** One rendered frame: due tasks, then tweens, then the RunService signals. */
export function stepFrame(dt = 1 / 60): void {
	advanceTasks(dt);
	stepTweens(dt);
	RunService.stepFrame(dt);
}

export function resetRobloxRuntime(): void {
	try {
		resetReactHost();
	} finally {
		resetTasks();
		resetTweens();
		setNativeEffects(false);
		setWholeOffsets(false);
		resetServices();
	}
}
