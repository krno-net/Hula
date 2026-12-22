// Virtual task queue and Roblox event connections.

const COROUTINE_YIELD = Symbol("COROUTINE_YIELD");
let inTaskSpawnDepth = 0;

export interface RBXScriptConnection {
	Connected: boolean;
	Disconnect(): void;
}

export class RBXScriptSignal<Args extends unknown[] = unknown[]> {
	private listeners = new Map<RBXScriptConnection, (...args: Args) => void>();

	Connect(callback: (...args: Args) => void): RBXScriptConnection {
		const conn: RBXScriptConnection = {
			Connected: true,
			Disconnect: () => {
				if (!conn.Connected) return;
				conn.Connected = false;
				this.listeners.delete(conn);
			},
		};
		this.listeners.set(conn, callback);
		return conn;
	}

	Once(callback: (...args: Args) => void): RBXScriptConnection {
		const conn = this.Connect((...args) => {
			conn.Disconnect();
			callback(...args);
		});
		return conn;
	}

	Fire(...args: Args): void {
		for (const [connection, listener] of [...this.listeners]) {
			if (connection.Connected) listener(...args);
		}
	}

	Wait(): unknown {
		if (inTaskSpawnDepth > 0) throw COROUTINE_YIELD;
		return undefined;
	}

	DisconnectAll(): void {
		for (const connection of this.listeners.keys()) connection.Connected = false;
		this.listeners.clear();
	}
}

export interface TaskHandle {
	cancelled: boolean;
	dueAt: number;
	fn: () => void;
}

let virtualClock = 0;
const scheduledTasks: TaskHandle[] = [];

export const task = {
	delay(seconds: number, fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		const handle: TaskHandle = {
			cancelled: false,
			dueAt: virtualClock + Math.max(seconds, 0),
			fn: () => fn(...args),
		};
		scheduledTasks.push(handle);
		return handle;
	},
	defer(fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		return task.delay(0, fn, ...args);
	},
	spawn(fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		const handle: TaskHandle = { cancelled: false, dueAt: virtualClock, fn: () => {} };
		inTaskSpawnDepth++;
		try {
			fn(...args);
		} catch (err) {
			if (err !== COROUTINE_YIELD) throw err;
		} finally {
			inTaskSpawnDepth--;
		}
		return handle;
	},
	cancel(handle: TaskHandle | undefined): void {
		if (!handle || handle.cancelled) return;
		handle.cancelled = true;
		const index = scheduledTasks.indexOf(handle);
		if (index >= 0) scheduledTasks.splice(index, 1);
	},
	wait(seconds?: number): number {
		if (inTaskSpawnDepth > 0) throw COROUTINE_YIELD;
		return seconds ?? 1 / 60;
	},
};

/** Advances the virtual task clock and executes due `task.delay` / `task.defer` callbacks. */
export function advanceTasks(seconds: number, maxSteps = 1000): number {
	virtualClock += Math.max(seconds, 0);
	let ran = 0;
	while (ran < maxSteps) {
		const idx = scheduledTasks.findIndex((t) => !t.cancelled && t.dueAt <= virtualClock);
		if (idx === -1) break;
		const [item] = scheduledTasks.splice(idx, 1);
		if (item.cancelled) continue;
		ran++;
		inTaskSpawnDepth++;
		try {
			item.fn();
		} catch (err) {
			if (err !== COROUTINE_YIELD) throw err;
		} finally {
			inTaskSpawnDepth--;
		}
	}
	return ran;
}

/** Runs all currently scheduled `task.delay` / `task.defer` callbacks in chronological order. */
export function flushTasks(maxSteps = 1000): number {
	let ran = 0;
	while (scheduledTasks.length > 0 && ran < maxSteps) {
		scheduledTasks.sort((a, b) => a.dueAt - b.dueAt);
		const item = scheduledTasks.shift()!;
		if (item.cancelled) continue;
		if (item.dueAt > virtualClock) virtualClock = item.dueAt;
		ran++;
		inTaskSpawnDepth++;
		try {
			item.fn();
		} catch (err) {
			if (err !== COROUTINE_YIELD) throw err;
		} finally {
			inTaskSpawnDepth--;
		}
	}
	return ran;
}

export function resetTasks(): void {
	for (const item of scheduledTasks) item.cancelled = true;
	scheduledTasks.length = 0;
	virtualClock = 0;
}
