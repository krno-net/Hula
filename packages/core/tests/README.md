# Core tests

Use `pnpm build` then `pnpm test` at the repository root. [The integration suite](roblox-emulator/README.md) mounts real components in the [emulator](../../emulator/README.md). Parser cleanup, simulated layout, source invariants and engine benchmarks also run independently. Keep test cases here and reusable host code in the emulator.
