/**
 * Run `cleanup` when live Play replaces the module that called this. Roblox already stops connections and
 * threads, so use it for what outlives a script, such as ContextActionService bindings.
 * A published game never unloads a module, so there it does nothing.
 */
export function onUnload(_cleanup: () => void): void {}
