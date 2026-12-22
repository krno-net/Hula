# Repository scripts

See [verification](../docs/ARCHITECTURE.md#verification) for commands and required tools.

## Check the source and build the plugin

- [check-architecture.mjs](check-architecture.mjs) runs the [package rules](architecture.mjs). [architecture.test.mjs](architecture.test.mjs) exercises invalid dependency graphs in memory.
- [ci-studio.sh](ci-studio.sh) verifies and unpacks pinned Linux tools for the Studio check on CI. Local checks use the tools on your PATH.
- [check-studio.mjs](check-studio.mjs) compiles the Luau sources, runs the headless harness and builds the plugin.
- [studio-project.mjs](studio-project.mjs) checks the Rojo sourcemap against the dock scripts and shared protocol. [studio-project.test.mjs](studio-project.test.mjs) covers missing and misnamed modules.

## Run an interactive preview

- [studio-test.mjs](studio-test.mjs) uses a connected Studio session for Play tests.
- [browser-proxy.ts](browser-proxy.ts) runs the browser demo proxy.
