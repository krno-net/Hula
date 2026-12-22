// A host process runs one Luau session at a time. Dispose before opening another.
import { installRobloxBindings } from "./globals";
import { resetReactHost } from "./react-host";
import { resetTasks } from "./scheduler";
import { resetServices } from "./services";

export function startEmulatorSession() {
	const restore = installRobloxBindings();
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

export function resetRobloxRuntime(): void {
	try {
		resetReactHost();
	} finally {
		resetTasks();
		resetServices();
	}
}
