# Headless Roblox emulator

This private workspace package supplies a React host, Roblox services, a layout solver and HTML snapshots through [index.ts](index.ts). Importing it leaves JavaScript globals intact.

## Run a host

Start one session per process before loading the UI. Dispose it in a `finally` block, including when a component fails. For example, from the package directory run this in a Bun script.

```ts
import { ScreenGui, solveRobloxTree, startEmulatorSession } from "./index";

const session = startEmulatorSession();
try {
    const screen = new ScreenGui();
    solveRobloxTree(screen, 1280, 720);
} finally {
    session.dispose();
}
```

## Session lifetime

- **Start.** A session changes built-in prototypes, including collection size access. Run each host in its own process. The Bun module loader stays registered for the process.
- **Reset.** Use `resetRobloxRuntime()` between cases that share a session.
- **Dispose.** Unmount active roots, cancel delayed work, reset the services and restore the original JavaScript descriptors.

Benchmarks that only need basic Luau semantics can use the standalone [Luau shim](luau-shim.ts).

## Verify a host

Run `pnpm emulator` from the repository root to start the [starter demo](dev-server.ts). Run `bun test packages/emulator/session.test.ts` to check cleanup.

The [core integration tests](../core/tests/roblox-emulator/README.md) and [Cloud snapshot runner](../cloud/src/snapshot-runner.ts) and the [agent lab](lab/README.md) share the same [host modules](src/README.md). Emulation cannot verify Studio behavior.
