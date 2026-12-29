// Promise as roblox-ts code uses it, on the lab's clock. Handlers run as soon as a promise settles, not in a later microtask,
// so a film that steps frame by frame sees every result in the frame it belongs to.
import { yielding } from "../index";
import { task, type RBXScriptSignal } from "../src/scheduler";

type Pausing = ReturnType<typeof yielding>;
type Fn = ((...args: unknown[]) => unknown) & Partial<Pick<Pausing, "body">>;
type Status = "Started" | "Resolved" | "Rejected" | "Cancelled";
type Settle = (value?: unknown) => void;

/** Run a function and hand over its result, after its waits if it has any. */
function run(fn: Fn, args: unknown[], done: Settle, failed: Settle, owner?: unknown): void {
	const { body } = fn;
	if (body) {
		yielding(function* () {
			let value: unknown;
			try {
				value = yield* body.apply(owner as never, args);
			} catch (error) {
				return failed(error);
			}
			done(value);
		})();
		return;
	}
	let value: unknown;
	try {
		value = fn.apply(owner, args);
	} catch (error) {
		return failed(error);
	}
	done(value);
}

export class LabPromise {
	static readonly Status = { Started: "Started", Resolved: "Resolved", Rejected: "Rejected", Cancelled: "Cancelled" } as const;
	private status: Status = "Started";
	private value: unknown;
	private heard = false;
	private onCancel: (() => void) | undefined;
	private readonly waiting = new Set<() => void>();

	constructor(executor: (resolve: Settle, reject: Settle, onCancel: (handler?: () => void) => boolean) => unknown) {
		const reject = (reason: unknown) => this.settle("Rejected", reason);
		const resolve = (value: unknown) => {
			if (!LabPromise.is(value)) return this.settle("Resolved", value);
			this.onCancel ??= () => value.cancel();
			value.follow(() => (value.status === "Cancelled" ? this.cancel() : this.settle(value.status, value.value)));
		};
		run(executor as Fn, [resolve, reject, (handler?: () => void) => {
			if (handler) this.onCancel = handler;
			return this.status === "Cancelled";
		}], () => {}, reject);
	}

	static is(value: unknown): value is LabPromise {
		return value instanceof LabPromise;
	}

	private settle(status: Status, value?: unknown): void {
		if (this.status !== "Started") return;
		this.status = status;
		this.value = value;
		for (const listener of [...this.waiting]) listener();
		this.waiting.clear();
		if (status === "Rejected") task.defer(() => {
			if (!this.heard) console.warn("Unhandled Promise rejection:", value);
		});
	}

	private follow(listener: () => void): void {
		this.heard = true;
		if (this.status === "Started") this.waiting.add(listener);
		else listener();
	}

	then(resolved?: Fn, rejected?: Fn): LabPromise {
		const next: LabPromise = new LabPromise((resolve, reject, onCancel) => {
			onCancel(() => this.cancel());
			this.follow(() => {
				if (this.status === "Cancelled") return void task.defer(() => next.cancel());
				const handler = this.status === "Resolved" ? resolved : rejected;
				if (handler) run(handler, [this.value], resolve, reject);
				else (this.status === "Resolved" ? resolve : reject)(this.value);
			});
		});
		return next;
	}

	andThen(resolved?: Fn, rejected?: Fn): LabPromise {
		return this.then(resolved, rejected);
	}

	catch(rejected?: Fn): LabPromise {
		return this.then(undefined, rejected);
	}

	finally(handler?: Fn): LabPromise {
		return new LabPromise((resolve, reject, onCancel) => {
			onCancel(() => this.cancel());
			this.follow(() => run(handler ?? (() => {}), [], (result) => LabPromise.resolve(result).then(() => (this.status === "Rejected" ? reject : resolve)(this.value), reject), reject));
		});
	}

	tap(handler: Fn): LabPromise {
		return this.then((value) => new LabPromise((resolve, reject) => run(handler, [value], resolve, reject)).then(() => value));
	}

	andThenCall(fn: Fn, ...args: unknown[]): LabPromise {
		return this.then(() => fn(...args));
	}

	andThenReturn(value: unknown): LabPromise {
		return this.then(() => value);
	}

	timeout(seconds: number, reason: unknown = "Timed out"): LabPromise {
		return LabPromise.race([this, LabPromise.delay(seconds).then(() => LabPromise.reject(reason))]);
	}

	cancel(): void {
		if (this.status !== "Started") return;
		this.onCancel?.();
		this.settle("Cancelled");
	}

	getStatus(): Status {
		return this.status;
	}

	static resolve(value?: unknown): LabPromise {
		return LabPromise.is(value) ? value : new LabPromise((resolve) => resolve(value));
	}

	static reject(reason?: unknown): LabPromise {
		return new LabPromise((_, reject) => reject(reason));
	}

	static try(fn: Fn, ...args: unknown[]): LabPromise {
		return new LabPromise((resolve, reject) => run(fn, args, resolve, reject));
	}

	static defer(executor: ConstructorParameters<typeof LabPromise>[0]): LabPromise {
		return LabPromise.delay(0).then(() => new LabPromise(executor));
	}

	static promisify(fn: Fn) {
		return (...args: unknown[]) => LabPromise.try(fn, ...args);
	}

	static delay(seconds = 0): LabPromise {
		return new LabPromise((resolve, _, onCancel) => {
			const handle = task.delay(Math.max(seconds, 1 / 60), () => resolve(seconds));
			onCancel(() => task.cancel(handle));
		});
	}

	static fromEvent(signal: RBXScriptSignal, accepts: (...args: unknown[]) => boolean = () => true): LabPromise {
		return new LabPromise((resolve, _, onCancel) => {
			const connection = signal.Connect((...args) => {
				if (!accepts(...args)) return;
				connection.Disconnect();
				resolve(args[0]);
			});
			onCancel(() => connection.Disconnect());
		});
	}

	static all(values: unknown[]): LabPromise {
		return LabPromise.some(values, values.length, true);
	}

	static any(values: unknown[]): LabPromise {
		return LabPromise.some(values, 1).then((list) => (list as unknown[])[0]);
	}

	/** The first `count` results. `strict` keeps them in place and fails with the first failure. */
	static some(values: unknown[], count: number, strict = false): LabPromise {
		return new LabPromise((resolve, reject) => {
			const results: unknown[] = [];
			let left = count, failures = 0;
			if (left <= 0) resolve(results);
			values.forEach((value, i) => void LabPromise.resolve(value).then((result) => {
				if (strict) results[i] = result;
				else if (left > 0) results.push(result);
				if (--left === 0) resolve(results);
			}, (reason) => {
				if (strict || ++failures > values.length - count) reject(reason);
			}));
		});
	}

	static allSettled(promises: LabPromise[]): LabPromise {
		return LabPromise.all(promises.map((promise) => promise.finally().then(() => {}, () => {}))).then(() => promises.map(({ status }) => status));
	}

	static race(promises: unknown[]): LabPromise {
		return new LabPromise((resolve, reject) => promises.forEach((promise) => void LabPromise.resolve(promise).then(resolve, reject)));
	}

	static each(list: unknown[], fn: Fn): LabPromise {
		return LabPromise.fold(list, (done, value, index) => LabPromise.try(fn, value, index).then((result) => [...(done as unknown[]), result]), []);
	}

	static fold(list: unknown[], reducer: Fn, initial: unknown): LabPromise {
		return list.reduce<LabPromise>((sum, item, index) => sum.then((total) => LabPromise.resolve(item).then((value) => reducer(total, value, index))), LabPromise.resolve(initial));
	}

	static retry(fn: Fn, times: number, ...args: unknown[]): LabPromise {
		return LabPromise.retryWithDelay(fn, times, 0, ...args);
	}

	static retryWithDelay(fn: Fn, times: number, seconds: number, ...args: unknown[]): LabPromise {
		return LabPromise.try(fn, ...args).catch((reason) =>
			times > 0 ? (seconds > 0 ? LabPromise.delay(seconds) : LabPromise.resolve()).then(() => LabPromise.retryWithDelay(fn, times - 1, seconds, ...args)) : LabPromise.reject(reason));
	}

	/** Pause the calling function until this settles. */
	private *settled(): Generator<never, void, unknown> {
		if (this.status !== "Started") return void (this.heard = true);
		yield { signal: { Once: (resume: () => void) => this.follow(resume) } } as never;
	}
}

// These wait in Luau, so they are pausing functions like any in the project.
Object.assign(LabPromise.prototype, {
	expect: yielding(function* (this: any) {
		yield* this.settled();
		if (this.status === "Resolved") return this.value;
		throw this.value;
	} as Pausing["body"]),
	await: yielding(function* (this: any) {
		yield* this.settled();
		return [this.status === "Resolved", this.value];
	} as Pausing["body"]),
	awaitStatus: yielding(function* (this: any) {
		yield* this.settled();
		return [this.status, this.value];
	} as Pausing["body"]),
});

function target(owner: any, fn: unknown, optional = false): Fn | undefined {
	const found = typeof fn === "string" ? (owner === undefined && optional ? undefined : owner[fn]) : fn;
	if (typeof found === "function") return found as Fn;
	if (optional && found === undefined) return undefined;
	throw new TypeError(`${typeof fn === "string" ? fn : "The value"} is not a function`);
}

/** What compiled project code calls in place of a wait. */
export const waits = {
	__yielding: yielding,
	/** pcall around a function that waits: the caller pauses with it. */
	__pcall: yielding(function* (fn, ...args) {
		try {
			return [true, yield* waits.__call(undefined, fn, args)];
		} catch (error) {
			return [false, error instanceof Error ? error.message : error];
		}
	}),
	/** Call a function that may wait. One that does pauses the caller too. */
	*__call(owner: unknown, fn: unknown, args: unknown[], optional?: boolean): ReturnType<Pausing["body"]> {
		const found = target(owner, fn, optional);
		return found?.body ? yield* found.body.apply(owner as never, args) : found?.apply(owner, args);
	},
	/** The same inside an async function. The box keeps a returned promise from being awaited by itself. */
	__later(owner: unknown, fn: unknown, args: unknown[], optional?: boolean): unknown {
		const found = target(owner, fn, optional);
		return found?.body
			? new LabPromise((resolve, reject) => run(found, args, (value) => resolve({ value }), reject, owner))
			: { value: found?.apply(owner, args) };
	},
	__wait: (wait: { seconds?: number; signal?: RBXScriptSignal }) => (wait.signal ? LabPromise.fromEvent(wait.signal) : LabPromise.delay(wait.seconds)),
};
