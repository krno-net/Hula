# Core tests

Run the workspace checks from the repository root.

```sh
pnpm build
pnpm test
```

## Pick a focused test

- [Parser and cleanup](parser-and-cleanup.test.ts) checks parser limits, cache bounds and resource cleanup.
- [Integration tests](roblox-emulator/README.md) mount real components in the [emulator](../../emulator/README.md). Run the directory to include the grid, layout, service and host cases.
- [Simulation](roblox-sim.test.ts), [source checks](emulator.test.mjs) and [engine benchmarks](engine.bench.ts) also run independently.

Keep component tests here and reusable host code in the emulator.
