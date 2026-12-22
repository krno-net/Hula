# Studio bridge

[preview.mjs](preview.mjs) creates a disposable Rojo project. It closes the [agent channel](agent-bridge.mjs), [cursor feed](presence.mjs) and [reload watcher](reload.mjs) when the dev session ends. The watcher uses [source-index.mjs](source-index.mjs) for optional source locations. [plugin-file.mjs](plugin-file.mjs) checks and updates an explicitly selected local plugin.
