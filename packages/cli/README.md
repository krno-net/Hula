# Hula CLI and Bun initializer

Command-line scaffolding, component registry, and single-file Luau bundler for Hula projects.

## Create a project

Use the GitHub release to create a project in a new or empty directory.

```sh
bunx create-hula@https://github.com/krno-net/Hula/releases/download/v0.5.0/create-hula.tgz my-game
cd my-game
bun install
bun dev
```

Install Node.js 20+ and put Rojo on your PATH for live sync. Use `bun run build` to build a place. For a library, add `--module` to the creation command and use `bun run export`.

In the source checkout, build the core and run `bun run create-hula ../my-game` from the repository root. This uses local links. Run `bun run pack:create` to build `dist/create-hula.tgz` without publishing it.

Use [Studio preview](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md) for live client components, CSS and agent selections in Edit mode. The app template shares `src/client/App.tsx` between the game and the preview. In an existing Bun app, `bun run update:hula` updates the packages and leaves your components and `hula.json` intact.

## Stop a dev session

In a new v0.5.0 project, run `bun run stop` in another terminal in the same project. Older projects can use `bun run hula stop` after updating the CLI. See [stop and restart](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#stop-and-restart) for the script and legacy crash recovery.

## Agent setup and hot reload

Starting in v0.3.0, the initializer and `hula init` create an `AGENTS.md` file for coding agents. In an existing project, run `bun run hula agent setup` with the updated CLI. Existing instructions stay intact. Use `bun run hula agent setup --print` to see the text without writing files.

The [app guide](scaffold/guide-app.md) covers hot reload with Rojo, the Studio plugin and visual checks. The [module guide](scaffold/guide-module.md) covers exports and testing in a host app. Setup leaves Studio access off by default. See the [Agent Update](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md) for older CLI versions and MCP configuration.

The v0.4.0 dev server supports `hula reload full`, `hula reload client` and `hula reload part <name>`. Rebuild the local plugin when switching versions. See [Studio input and reloads](studio/README.md#input-and-reloads) before using the optional Play harness.

## Studio DevTools

Use `bun run hula doctor` to check the project, `bun run hula status` for the live port and `bun run hula restart` to restart a custom dev script. The [DevTools guide](https://github.com/krno-net/Hula/blob/main/docs/DEVTOOLS.md) covers settings, plugin checks and the Studio playground.

## Source layout

[Commands](commands/README.md) coordinate [development sessions](dev/README.md), [scaffolding](scaffold/README.md) and [distribution](distribution/README.md). [api.mjs](api.mjs) exposes project creation and bundle export to Cloud.

| Path | What it holds |
|---|---|
| [hula.mjs](hula.mjs) | CLI entry point (`init`/`create`, `add`, `update`, `dev`, `stop`, `restart`, `status`, `doctor`, `reload`, `studio-plugin`, `agent`, `cursor`, `build`, `export`, `--version`) |
| [server.mjs](dev/server.mjs) | Start the TypeScript watcher and Rojo server and close any preview session |
| [diagnostics.mjs](dev/diagnostics.mjs) | Collect bounded compiler messages for Studio |
| [devtools.test.mjs](devtools.test.mjs) | Verify source indexing, diagnostics and local plugin updates |
| [session.mjs](dev/session.mjs) | Coordinate project shutdown and recover abandoned preview files |
| [studio/](studio/README.md) | Preview settings, temporary Rojo project, local plugin and cursor feed |
| [agent.test.mjs](agent.test.mjs) | Agent Update tests for the one-shot bridge, PNG output, audits, comparisons and MCP |
| [studio.test.luau](studio.test.luau) | Agent validation, count limits and expiry with the Luau CLI |
| [create-hula.mjs](create-hula.mjs) | Bun entry point, destination checks and next steps for apps and modules |
| [pack-create.mjs](pack-create.mjs) | Build the standalone initializer from the CLI version, starter styles, licenses and shared scaffolder |
| [create-hula.test.mjs](create-hula.test.mjs) | Run Bun against a temporary loopback registry serving only the locally packed initializer |
| [project.mjs](scaffold/project.mjs) | Project scaffolding templates (`package.json` pinned to GitHub Release tarballs or `--local` links, `tsconfig.json`, `default.project.json`, `hula.json`, starter TSX/CSS) |
| [updater.mjs](distribution/updater.mjs) | Semver comparison, 24h cached GitHub Releases update check, and pinned tarball project updater (`krno-net/Hula`) |
| [bundle.mjs](distribution/bundle.mjs) | Rojo-compatible virtual tree walker emitting single-file, runtime-only, or user-chunk Luau bundles (`exportBundle`, `exportRuntimeBundle`, `exportUserAppBundle`) |
| [cli.test.mjs](cli.test.mjs) | Unit and integration tests for `init`, `--local`, `--version`, cached update checks, and `hula update` |
| [registry/](registry/theme.css) | Base `theme.css`, component CSS sheets (`registry/components/`), and interactive TSX components (`registry/ui/`) |
