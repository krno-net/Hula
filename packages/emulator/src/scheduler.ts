// Virtual task queue and Roblox event connections.

const COROUTINE_YIELD = Symbol("COROUTINE_YIELD");
let inTaskSpawnDepth = 0;
let stalls = 0;

type Yield = { seconds: number } | { signal: RBXScriptSignal<unknown[]> };
type Coroutine = Generator<Yield, unknown, unknown>;

/** Run one callback. A plain function cannot pause, so a wait inside it ends it. */
function run(fn: () => unknown): void {
	inTaskSpawnDepth++;
	try {
		fn();
	} catch (err) {
		if (err !== COROUTINE_YIELD) throw err;
		stalls++;
	} finally {
		inTaskSpawnDepth--;
	}
}

/**
 * Turn a generator into a callback that pauses at each yielded wait and continues when it is due.
 * Hosts that compile project code use this for functions that call task.wait or Signal.Wait.
 */
export function yielding(body: (...args: unknown[]) => Coroutine) {
	const start = function (this: unknown, ...args: unknown[]) {
		return resume(body.apply(this, args), { cancelled: false, dueAt: virtualClock, fn: () => {} }, undefined);
	};
	return Object.assign(start, { body });
}

function bind(fn: (...args: unknown[]) => unknown, args: unknown[], handle: TaskHandle): () => unknown {
	const { body } = fn as Partial<ReturnType<typeof yielding>>;
	return body ? () => resume(body(...args), handle, undefined) : () => fn(...args);
}

function resume(coroutine: Coroutine, handle: TaskHandle, value: unknown): unknown {
	if (handle.cancelled) return;
	const step = coroutine.next(value);
	if (step.done) return step.value;
	const wait = step.value;
	if ("signal" in wait) {
		wait.signal.Once((...args) => run(() => resume(coroutine, handle, args[0])));
		return;
	}
	const started = virtualClock;
	handle.fn = () => resume(coroutine, handle, virtualClock - started);
	handle.dueAt = virtualClock + Math.max(wait.seconds, 1 / 60);
	scheduledTasks.push(handle);
}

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
	fn: () => unknown;
}

let virtualClock = 0;
let virtualTime = false;
const scheduledTasks: TaskHandle[] = [];

/** With virtual time, tweens take their full duration and os.clock follows advanceTasks. */
export function setVirtualTime(value: boolean): void {
	virtualTime = value;
}

export function usesVirtualTime(): boolean {
	return virtualTime;
}

export function clock(): number {
	return virtualTime ? virtualClock : performance.now() / 1000;
}

/** Callbacks that stopped for good at a wait the host could not resume. */
export function stalledTasks(): number {
	return stalls;
}

export const task = {
	delay(seconds: number, fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		const handle: TaskHandle = {
			cancelled: false,
			dueAt: virtualClock + Math.max(seconds, 0),
			fn: () => {},
		};
		handle.fn = bind(fn, args, handle);
		scheduledTasks.push(handle);
		return handle;
	},
	defer(fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		return task.delay(0, fn, ...args);
	},
	spawn(fn: (...args: unknown[]) => void, ...args: unknown[]): TaskHandle {
		const handle: TaskHandle = { cancelled: false, dueAt: virtualClock, fn: () => {} };
		run(bind(fn, args, handle));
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
		run(item.fn);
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
		run(item.fn);
	}
	return ran;
}

export function resetTasks(): void {
	for (const item of scheduledTasks) item.cancelled = true;
	scheduledTasks.length = 0;
	virtualClock = 0;
	virtualTime = false;
	stalls = 0;
}
