# Studio runtime

[plugin.server.luau](plugin.server.luau) owns the dock, input binding, local agent permission and DevTools.

## Register modules

Register dock modules in [plugin.project.json](../plugin.project.json). Rojo embeds the shared [protocol](../protocol.json). [Live.luau](Live.luau) also runs in the playtest. It writes changes from Edit there and calls the [live runtime](../live/README.md).

## Verify the plugin

Run `pnpm check:studio` from the repository root. It checks the Rojo sourcemap, compiles every Luau source and builds the plugin.

Open Studio separately to check interaction, text fit and screenshots.
