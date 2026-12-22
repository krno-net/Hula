# App and module templates

[project.mjs](project.mjs) validates the destination before writing and selects the [app guide](guide-app.md) or [module guide](guide-module.md). Both the CLI and the standalone initializer call it. Keep the initializer's [package list](../pack-create.mjs) in sync with any new inputs.
