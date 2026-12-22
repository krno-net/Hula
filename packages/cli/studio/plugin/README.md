# Studio runtime

[plugin.server.luau](plugin.server.luau) owns the dock, input binding, local agent permission and DevTools. Register plugin modules in [plugin.project.json](../plugin.project.json). Rojo embeds the shared [protocol](../protocol.json). The Play harness receives [Play.luau](Play.luau) and [Reload.luau](Reload.luau) through the development project only.

Run `pnpm check:studio` from the root to compile every Luau source and build the plugin. Verify interaction and screenshots in Studio separately.
