# Headless Roblox emulator

This private workspace package supplies the runtime, React host, layout solver and HTML snapshots through [index.ts](index.ts). Imports initialize Luau globals in the host process. Keep emulator runs separate from gameplay and Studio. Benchmarks that need only basic Luau semantics load [luau-shim.ts](luau-shim.ts).

Run `pnpm emulator` from the repository root to start the [starter demo](dev-server.ts). The [core integration tests](../core/tests/roblox-emulator/README.md) and Cloud snapshot runner share the same host. Cloud controls the screenshot process and its timeouts. Emulation cannot verify Studio behavior.
