# Headless Roblox tests

Run `bun test packages/core/tests/roblox-emulator/full-suite.test.ts` from the Hula root. The suite mounts the core with a local React host and Roblox runtime. The DevTools case checks source lookup, computed styles, client remounts, a cold reset and cleanup. Widget input, Studio theme colors and actual viewport captures require a Studio session.

The [workspace emulator](../../../emulator/README.md) owns the runtime, React host, layout and snapshot implementation. This folder contains the core integration cases.
