# Hula CLI and Bun initializer

Create an app, add components, sync edits with Rojo or export a Luau bundle.

## Create a project

Use Bun and Node.js 20 or newer. Put `rojo` on `PATH` for live sync. Start in the parent of a new or empty project folder.

```sh
bunx create-hula@https://github.com/krno-net/Hula/releases/download/v0.7.0/create-hula.tgz my-game
cd my-game
bun install
bun dev
```

- **App** · Connect the Rojo plugin in Studio. Run `bun run build` to build a place.
- **Library** · Add `--module` to the creation command. Run `bun run export` after installation.

### Work from a checkout

Build the core with `pnpm --dir packages/core build` and run `bun run create-hula ../my-game` from the repository root. This uses local links. Run `bun run pack:create` to build `dist/create-hula.tgz` without publishing it.

Use [Studio preview](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md) for live client components, CSS and agent selections in Edit mode. The app template shares `src/client/App.tsx` between the game and the preview. In an existing Bun app, `bun run update:hula` updates the packages and leaves your components and `hula.json` intact. If installation stops after the package pins change, run `bun install` and check `bun run hula --version`.

## Add UI components

Use `bun run add sidebar resizable` from a generated app with the matching CLI and core. The [component guide](https://github.com/krno-net/Hula/blob/main/docs/COMPONENTS.md) covers the registry and the Studio fixture picker. The CLI keeps existing files unless you specify `--overwrite`.

## Stop a dev session

In a new v0.7.0 project, run `bun run stop` in another terminal in the same project. Older projects can use `bun run hula stop` after updating the CLI. See [stop and restart](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#stop-and-restart) for the script and legacy crash recovery.

## Agent setup and hot reload

Starting in v0.3.0, the initializer and `hula init` create an `AGENTS.md` file for coding agents. In an existing project, run `bun run hula agent setup` with the updated CLI. Existing instructions stay intact. Use `bun run hula agent setup --print` to see the text without writing files.

The [app guide](https://github.com/krno-net/Hula/blob/main/packages/cli/scaffold/guide-app.md) covers hot reload with Rojo, the Studio plugin and visual checks. The [module guide](https://github.com/krno-net/Hula/blob/main/packages/cli/scaffold/guide-module.md) covers exports and testing in a host app. Setup leaves Studio access off by default. See the [Agent Update](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md) for older CLI versions and MCP configuration.

### See the UI without Studio

`bun run hula lab` opens the project in an emulator and returns pictures, measurements and films of its motion. The [lab reference](https://github.com/krno-net/Hula/blob/main/packages/cli/lab/README.md) lists the commands, limits and settings.

### Choose a reload scope

| Command | Effect |
| --- | --- |
| `bun run hula reload part hud` | Reset children of the named panel. |
| `bun run hula reload client` | Remount client code while keeping shared modules. |
| `bun run hula reload full` | Refresh the UI and dependencies. |

These commands require v0.4.0 or newer. Rebuild the local plugin when switching versions. Read [Studio input and reloads](https://github.com/krno-net/Hula/blob/main/packages/cli/studio/README.md#input-and-reloads). Use [live Play](https://github.com/krno-net/Hula/blob/main/docs/LIVE_PLAY.md) to update a running game.

## Studio DevTools

Use `bun run hula doctor` to check the project, `bun run hula status` for the live port and `bun run hula restart` to restart a custom dev script. The [DevTools guide](https://github.com/krno-net/Hula/blob/main/docs/DEVTOOLS.md) covers settings, plugin checks and the Studio playground.

## Source layout

[Commands](https://github.com/krno-net/Hula/blob/main/packages/cli/commands/README.md) coordinate [development sessions](https://github.com/krno-net/Hula/blob/main/packages/cli/dev/README.md), [scaffolding](https://github.com/krno-net/Hula/blob/main/packages/cli/scaffold/README.md) and [distribution](https://github.com/krno-net/Hula/blob/main/packages/cli/distribution/README.md). [api.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/api.mjs) exposes project creation and bundle export to Cloud.

### Project files

- [hula.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/hula.mjs) dispatches commands. [create-hula.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/create-hula.mjs) starts the Bun initializer.
- [project.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/scaffold/project.mjs) writes package pins, TypeScript settings, Rojo configuration and starter sources.
- [pack-create.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/pack-create.mjs) packages the initializer from the checkout.
- The [registry](https://github.com/krno-net/Hula/blob/main/packages/cli/registry/theme.css) supplies the theme, component styles and optional TSX controls.

### Development and distribution

- [server.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/dev/server.mjs), [session.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/dev/session.mjs) and [diagnostics.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/dev/diagnostics.mjs) coordinate Rojo, the watcher, shutdown and compiler messages.
- [Studio preview](https://github.com/krno-net/Hula/blob/main/packages/cli/studio/README.md) owns the temporary project, local plugin and cursor feed.
- [updater.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/distribution/updater.mjs) checks release versions and updates pins. [bundle.mjs](https://github.com/krno-net/Hula/blob/main/packages/cli/distribution/bundle.mjs) exports a single file or separate runtime and app bundles.

### Tests in the source checkout

| Suite | Coverage |
| --- | --- |
| [CLI](https://github.com/krno-net/Hula/blob/main/packages/cli/cli.test.mjs) | Creation, versions, sessions and upgrades |
| [Initializer](https://github.com/krno-net/Hula/blob/main/packages/cli/create-hula.test.mjs) | Creation from a locally packed tarball |
| [DevTools](https://github.com/krno-net/Hula/blob/main/packages/cli/devtools.test.mjs) | Source indexing, diagnostics and plugin updates |
| [Agent](https://github.com/krno-net/Hula/blob/main/packages/cli/agent.test.mjs) | CLI and MCP commands, capture history, recordings and audits |
| [Lab](https://github.com/krno-net/Hula/blob/main/packages/cli/lab.test.mjs) | Input steps, films, findings and the MCP lab tools |
| [Luau](https://github.com/krno-net/Hula/blob/main/packages/cli/studio.test.luau) | Agent validation, count limits and expiry |
