# Emulator implementation

[roblox-runtime.ts](roblox-runtime.ts) owns the Roblox globals and one-based JSX array access. [react-host.ts](react-host.ts) mounts components. [roblox-layout.ts](roblox-layout.ts) measures and audits their trees. [visual-snapshot.ts](visual-snapshot.ts) exports HTML. Use the [package entry point](../index.ts) from other packages.
