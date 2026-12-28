# Changelog

All notable changes to Hula are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Agent tools

- The Studio MCP tools now explain what they return, what they change and when to use each one. Clients can tell read-only tools apart.

### License

- Hula is now available under the [Apache License 2.0](LICENSE). You can use, change and share it, including in commercial projects. Shared copies must keep the credit in [NOTICE](NOTICE), which release packages now include.

## [0.5.2] - 2026-12-22

### Typography and Studio reliability

[Upgrade the CLI and core](docs/STUDIO_PREVIEW.md#upgrade-an-existing-app) and replace the local Studio plugin.

### Documentation

- Added a [typography guide](docs/TYPOGRAPHY.md) with a type scale, native text limits and Studio checks. Updated the [documentation index](docs/README.md) and package guides.

### Runtime and tooling

- Unified font sizing and line height across labels, fields and select menus. Text beside another element can now shrink and show an ellipsis in a constrained row.
- Shared the preview file writer across cursors, agent requests, reloads and compiler diagnostics. The CLI can recover interrupted writes without clearing saved evidence.
- Kept the last two Studio layouts and their optional screenshots together. `agent verify` now reports a changed baseline if another capture finishes first.
- Fixed unequal grid column weights in `minmax()` and repeated track lists. A template can expand to at most 1,024 columns.
- Unified Studio command validation across the CLI and MCP. The plugin build now checks the Rojo module map.
- Fixed stale layout warnings, fractional text wrapping and premature position notifications in the emulator. Tests, the demo and Cloud now share a service registry and explicitly start and dispose each host session.

## [0.5.1] - 2026-12-22

### Architecture and Studio checks

[Upgrade the CLI and core](docs/STUDIO_PREVIEW.md#upgrade-an-existing-app) and replace the local Studio plugin. The release includes the verified plugin and its SHA-256 checksum.

- The CLI and Studio plugin now share one [protocol](packages/cli/studio/protocol.json) for actions, keys, devices and limits.
- Separated layout from React and Roblox services. Cloud and integration tests now use one private emulator package.
- Grouped CLI code by responsibility and added [checks](docs/ARCHITECTURE.md#verification) for package boundaries, plugin compilation and packaging.

## [0.5.0] - 2026-12-22

### Studio DevTools

[Upgrade the CLI and core](docs/STUDIO_PREVIEW.md#upgrade-an-existing-app), then replace the local Studio plugin and restart Studio.

- [Studio DevTools](docs/DEVTOOLS.md) adds an inspector with source hints and render counts, temporary CSS overrides, device presets, fixture previews, compiler errors and opt-in state retention.
- Added restart, status, doctor, optional port selection and a local Studio plugin check and update.
- Agents can verify a saved layout, audit multiple device sizes and record and replay bounded test actions.
- Fixed stuck mouse drags in Studio Preview when the release arrives on a different input object or the pointer leaves the dock.
- Added `bun run stop` to new projects and the starter. The CLI can stop a project’s dev server from another terminal and recover [stale preview files](docs/STUDIO_PREVIEW.md#stop-and-restart).

## [0.4.0] - 2026-12-22

### Studio input and hot reload

Upgrade the CLI and core together and replace the local Studio plugin. [Follow the upgrade steps](docs/STUDIO_PREVIEW.md#upgrade-an-existing-app).

- [Studio input and reloads](docs/STUDIO_PREVIEW.md#reload-the-ui) add dock-local keyboard and drag handling, full and client reloads, named panel resets and an experimental Play option. During Studio Play this option launches the named App in place of normal client startup.
- Agent commands support drag, individual keys and bounded test text in focused preview fields.

## [0.3.0] - 2026-12-21

### Agent Update

- New projects include an `AGENTS.md` guide for live development or module exports. Existing projects can run `hula agent setup` to add it or `hula agent setup --print` to review it.
- [Opt-in Studio feedback](docs/AGENT_UPDATE.md) adds dock inspection, audit findings, viewport mirror screenshots and layout comparisons to the CLI and a project-scoped MCP server.
- Test hover, click and scroll inside the open preview. Closing the dock turns off agent access.

## [0.2.1] - 2026-12-21

### Added

- [Studio preview](docs/STUDIO_PREVIEW.md) runs an app’s client component in a Studio dock using stock Rojo and ModuleScripts. Set `studioPreview` in `hula.json` and build the plugin with `hula studio-plugin`.
- `hula cursor` highlights an element during preview. The optional local Hula Cloud relay also accepts explicit agent selections.

### Changed

- New apps share `src/client/App.tsx` between the dock and the game. Existing apps keep their files and can [migrate the entry](docs/STUDIO_PREVIEW.md#upgrade-an-existing-app) when enabling preview.
- The CLI checks for existing scaffold files before writing and explains how to retry a package install that stopped after updating the pins.

## [0.2.0] - 2026-12-21

This tag points to the earlier CLI. Use v0.2.1 or newer for Studio preview.

## [0.1.0] - 2026-12-08

Initial public source-available release.

### Added

- **`@hula/core` (`packages/core`):**
  - CSS parser, selector matcher, and cascade engine (`StyleEngine`) supporting `:has()`, `:not()`, `:is()`, `:where()`, nesting, `@layer`, `@media`, custom properties, `calc()`, `oklch()`, transitions, `@starting-style`, and `@keyframes`.
  - HTML-to-Roblox React renderer (`Hula`, `HulaProvider`) with Flexbox/grid layout, popovers, `<dialog>` modals, anchor positioning, `<details name>` groups, custom cursors (`CursorManager`), scroll isolation (`ScrollManager`), and zero-asset built-in icons (`IconRegistry`).
  - Deterministic `mount()` / `unmount()` lifecycle API with live `updateCss()` support and `HulaErrorBoundary`.
  - HTML parser and renderer (`parseHtml`, `HtmlView`) plus programmatic web-parity spec (`HULA_WEB_PARITY_SPEC`).
  - Headless Roblox UI emulator, simulation tests, and engine benchmark suite.
- **`hula` CLI (`packages/cli`):**
  - `hula create` project and library module scaffolder (`--module`).
  - `hula add` component installer backed by the MIT-licensed `shadcn-html` CSS and React component registry (`packages/cli/registry`).
  - `hula dev` and `hula build` Rojo workflows.
  - `hula export` single-file and split (`--runtime`, `--app`) Luau VFS bundler.
- **`@hula/cloud` (`packages/cloud`):**
  - Local-development-only compile server (`pnpm cloud`), polling hot-reload loader, and stdio MCP bridge (`pnpm cloud:mcp`).
- **Examples and documentation:**
  - `examples/starter` showcase project with `shadcn-html` components and stress test.
  - Web-parity specification (`docs/WEB_PARITY_SPEC.md`) and public repository docs (`README.md`, `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`).
