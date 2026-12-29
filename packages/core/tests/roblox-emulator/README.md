# Headless Roblox tests

From the Hula root, run the directory or a single suite.

```sh
bun test packages/core/tests/roblox-emulator/
bun test packages/core/tests/roblox-emulator/layout.test.ts
```

## Choose a suite

[docs.test.ts](docs.test.ts) opens the starter’s component pages and checks search, navigation, themes and cleanup. It exports selected desktop and mobile snapshots under `packages/core/tests/out/docs-*.html`. The dark sidebar snapshot checks the profile menu beside its trigger. The registry suite checks that the mobile menu sits above the drawer.

[host-setup.ts](host-setup.ts) registers the [workspace emulator](../../../emulator/README.md) and installs session hooks for tests that load core.

- [full-suite.test.ts](full-suite.test.ts) mounts the starter gallery and stress demo.
- [registry.test.ts](registry.test.ts) exercises the [component fixtures](../../../../examples/starter/src/client/Library.tsx) and writes `library-*.html` snapshots to `packages/core/tests/out`.
- [grid.test.ts](grid.test.ts) checks track parsing and the grow ratios on native flex items.
- [layout.test.ts](layout.test.ts) checks wrapping, resize notifications, audit history, scaling and nested lists.
- [typography.test.ts](typography.test.ts) checks the [type scale](../../../../docs/TYPOGRAPHY.md#choose-a-type-scale), weight mapping, line height, mixed text, ellipsis, transitions, text fields and open select menus.
- [icons.test.ts](icons.test.ts) checks sprite sheet areas, aliases, late registration and icon colors.
- [motion.test.ts](motion.test.ts) checks entrances, exits, easing, delayed keyframes and moves inside a flex row, frame by frame.
- [details.test.ts](details.test.ts) checks drawn icons, font names, fixed tracks, layers behind content, margins, button fades and centered scaling.
- [services.test.ts](services.test.ts) checks service signals and settings reset.
- [host.test.ts](host.test.ts) exercises input, remounts, DevTools and cleanup.

## Check in Studio

The emulator checks native properties and estimates text dimensions. Check actual line breaks, ellipsis placement and font appearance in Studio. Widget input, Studio theme colors and viewport captures also require a Studio session.
