# Hula architecture

## Where changes belong

| Change | Owner | Boundary |
| --- | --- | --- |
| Parse a selector or resolve a CSS value | [CSS](../packages/core/src/css/README.md) | CSS depends only on other CSS modules. |
| Calculate sizes, transforms, corners or grid tracks | [Layout](../packages/core/src/layout/README.md) | Pass in computed styles and measurements. Keep React and service lookups in the caller. |
| Render an element or subscribe to input | [HTML renderer](../packages/core/src/html/README.md) | Translate values into native GUI instances. Disconnect listeners when the element unmounts. |
| Scaffold an app, manage a dev session or export a bundle | [CLI](../packages/cli/README.md#source-layout) | Keep dispatch in the entry point. Use [scaffold](../packages/cli/scaffold/README.md), [dev](../packages/cli/dev/README.md) or [distribution](../packages/cli/distribution/README.md) for implementation. |
| Run a headless snapshot | [Emulator](../packages/emulator/README.md) | Load the [public entry point](../packages/emulator/index.ts) in the host process. The emulator initializes Luau globals. |
| Serve local preview requests | [Cloud](../packages/cloud/src/README.md) | Use the emulator entry point for snapshots and the [CLI API](../packages/cli/api.mjs) for generation and export. |

For example, to change how rounded corners scale, edit [corners.ts](../packages/core/src/layout/corners.ts). A change to how the renderer draws those corners belongs in [visuals.tsx](../packages/core/src/html/visuals.tsx). Check both against the [web parity specification](WEB_PARITY_SPEC.md).

## Studio commands

Start with [protocol.json](../packages/cli/studio/protocol.json). List each command's arguments in CLI order. Commands that stay on the development machine belong in `localActions`. Only actions that cross the bridge belong in `actions`.

The [Node adapter](../packages/cli/studio/protocol.mjs) reads the file for CLI and MCP validation. [Rojo](../packages/cli/studio/plugin.project.json) embeds the same data as the plugin's Protocol module. Update the [agent](../packages/cli/studio/agent/README.md) and [plugin](../packages/cli/studio/plugin/README.md) handlers together. Keep validation on both sides. A command declaration alone does not enable input.

## Verification

Run these commands from the checkout root.

```sh
pnpm check:architecture
pnpm check:studio
pnpm build
pnpm test
pnpm test:cloud
```

- The [architecture check](../scripts/architecture.mjs) reads package manifests and literal JavaScript and TypeScript imports. It rejects runtime cycles, production imports of tests, undocumented source folders outside the registry templates and missing CLI package entries. Type-only references still obey the layer rules.
- The [Studio check](../scripts/check-studio.mjs) needs `luau-compile`, `luau` and `rojo`. It compiles every plugin source, including the Play harness, runs the headless Luau tests and builds `dist/HulaPreview.checked.rbxm`. The Play harness is synced separately from the dock plugin.
- The build compiles core and the starter. The tests exercise the CLI, packaged initializer, shared protocol and emulator. Cloud has a separate suite.
- For input, drawing or dock lifecycle changes, [test in Studio](STUDIO_PREVIEW.md). A successful plugin build only verifies that it can be packaged.
