# Hula architecture

## Where changes belong

### Render a component

1. [CSS](../packages/core/src/css/README.md) parses selectors and resolves values. It depends only on other CSS modules.
2. [Layout](../packages/core/src/layout/README.md) uses computed styles and measurements to calculate sizes, transforms, corners and grid tracks. Pass service data in as values.
3. The [HTML renderer](../packages/core/src/html/README.md) creates native GUI instances and subscribes to input. Disconnect listeners when the element unmounts.

For a [text sizing issue](TYPOGRAPHY.md), check the computed font size, the native font mapping and the element’s available width in that order.

For example, to change how rounded corners scale, edit [corners.ts](../packages/core/src/layout/corners.ts). A change to how the renderer draws those corners belongs in [visuals.tsx](../packages/core/src/html/visuals.tsx). Check both against the [web parity specification](WEB_PARITY_SPEC.md).

### Develop and test an app

- The [CLI](../packages/cli/README.md#source-layout) dispatches commands. Follow [scaffolding](../packages/cli/scaffold/README.md), [development sessions](../packages/cli/dev/README.md) or [distribution](../packages/cli/distribution/README.md) for implementation.
- The [emulator](../packages/emulator/README.md) owns the headless runtime. Call `startEmulatorSession()` through its [entry point](../packages/emulator/index.ts) before importing app code. Dispose the session in `finally`.
- [Cloud](../packages/cloud/src/README.md) serves local requests. Use the emulator entry point for snapshots and the [CLI interface](../packages/cli/api.mjs) for generation and export.

The [session file module](../packages/cli/dev/session-files.mjs) owns project cache paths, writer locks and publication. Only registered preview signals participate in stale cleanup. The [evidence store](../packages/cli/studio/agent/evidence.mjs) uses the same file operations and owns its own history.

## Agent lab

The [lab](../packages/cli/lab/README.md) has two halves. The CLI half finds and compiles the project, measures films and draws pictures. The [emulator half](../packages/emulator/lab/README.md) runs the client in a worker. They exchange plain data only. `pnpm build:lab` bundles the emulator half and the core engine into one file that ships with the CLI. Run it after changing either package.

## Studio commands

Start with [protocol.json](../packages/cli/studio/protocol.json). List each command’s arguments in CLI order. Commands that stay on the development machine belong in `localActions`. Only actions that cross the bridge belong in `actions`.

The [Node adapter](../packages/cli/studio/protocol.mjs) reads the file for CLI and MCP validation. [Rojo](../packages/cli/studio/plugin.project.json) embeds the same data as the plugin’s Protocol module. Update the [agent](../packages/cli/studio/agent/README.md) and [plugin](../packages/cli/studio/plugin/README.md) handlers together. Keep validation on both sides. A command declaration alone does not enable input.

## Verification

Run these commands from the checkout root.

```sh
pnpm check:architecture
pnpm check:studio
pnpm build
pnpm test
pnpm test:cloud
```

### Package checks

The [architecture check](../scripts/architecture.mjs) reads package manifests and literal JavaScript and TypeScript imports. It rejects runtime cycles, production imports of tests, undocumented source folders outside the registry templates and missing CLI package entries.

It checks declared dependencies and uses TypeScript symbols to distinguish service globals in CSS and layout from local names. Type-only references still obey the layer rules.

### Plugin checks

The [Studio check](../scripts/check-studio.mjs) needs `luau-compile`, `luau` and `rojo`. It checks ModuleScript names, source paths and direct imports against the Rojo sourcemap.

It compiles every plugin source and the [live runtime](../packages/cli/studio/live/README.md), runs the headless Luau tests and builds `dist/HulaPreview.checked.rbxm`. The dev project syncs the live runtime. It is not part of the plugin.

### Runtime checks

The build compiles core, the starter and the lab runtime. The tests exercise the CLI, the lab, packaged initializer, shared protocol and emulator. Cloud has a separate suite.

For input, drawing or dock lifecycle changes, [test in Studio](STUDIO_PREVIEW.md). A successful plugin build only verifies that it can be packaged.
