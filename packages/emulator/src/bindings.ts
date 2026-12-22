// Own the temporary changes to host globals. Restore exact descriptors in reverse order.
import { luauBindings } from "./luau";

type Bindings = ReturnType<typeof luauBindings>;
let installed = false;

export function installBindings(extend?: (bindings: Bindings) => void): () => void {
	if (installed) throw new Error("A Luau environment is already active in this process.");
	const bindings = luauBindings();
	extend?.(bindings);
	const undo: (() => void)[] = [];
	function apply(target: object, values: Record<string, unknown>) {
		for (const [key, value] of Object.entries(values)) {
			const previous = Object.getOwnPropertyDescriptor(target, key);
			Object.defineProperty(target, key, { value, configurable: true, writable: true });
			undo.push(() => {
				if (previous) Object.defineProperty(target, key, previous);
				else Reflect.deleteProperty(target, key);
			});
		}
	}
	function restore() {
		while (undo.length) undo.pop()!();
		installed = false;
	}
	try {
		apply(String.prototype, bindings.strings);
		apply(Array.prototype, bindings.arrays);
		for (const prototype of [Map.prototype, Set.prototype]) {
			const size = Object.getOwnPropertyDescriptor(prototype, "size")?.get;
			if (!size) throw new Error("Expected a native collection size getter.");
			apply(prototype, {
				size: function () { return size.call(this); },
				isEmpty: function () { return size.call(this) === 0; },
			});
		}
		apply(globalThis, bindings.globals);
		installed = true;
		return restore;
	} catch (error) {
		restore();
		throw error;
	}
}
