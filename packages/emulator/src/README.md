# Emulator implementation

Use the [package entry point](../index.ts) from other packages. [roblox-runtime.ts](roblox-runtime.ts) starts, resets and disposes a session.

## Runtime modules

| Responsibility | Modules |
|---|---|
| Host bindings | [luau.ts](luau.ts) defines the language shims. [globals.ts](globals.ts) adds Roblox globals. [bindings.ts](bindings.ts) installs and restores descriptors. |
| Runtime | [datatypes.ts](datatypes.ts) defines values and enums. [instances.ts](instances.ts) owns the instance tree and GUI factories. [scheduler.ts](scheduler.ts) manages signals and virtual time. [tween.ts](tween.ts) applies easing styles to tweens. |
| Service lookup | [services.ts](services.ts) shares one registry between `game.GetService` and the imports resolved by [bun-host.ts](bun-host.ts). |
| React | [react-elements.ts](react-elements.ts) constructs and classifies elements. [react-host.ts](react-host.ts) reconciles them, runs child effects before parent effects, propagates context through memoized ancestors and cleans up roots. |
| Layout | [roblox-layout.ts](roblox-layout.ts) measures text, places native objects and audits the result. |
| Output | [visual-snapshot.ts](visual-snapshot.ts) exports HTML. Cloud owns the screenshot process. |

## Compare values

Roblox compares `Color3`, `Vector2`, `UDim` and `UDim2` by value. The emulator shares equal instances, so `===` behaves the same way.

## Debug a resize

The solver caches up to 2,048 text measurements per solve. Exact widths matter near a line break. Each solve starts a fresh audit history.

The solver resolves offsets for the whole frame before notifying position or size listeners. Run the [layout tests](../../core/tests/roblox-emulator/layout.test.ts) to check wrapping and listener behavior.
