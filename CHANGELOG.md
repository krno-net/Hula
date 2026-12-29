# Changelog

All notable changes to Hula are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.7.0] - 2026-12-29

### Live Play

- Save a file and the running playtest takes the change. Components keep their state, stylesheets restyle in place, and other code restarts inside the same session. See [Update the game while you play](docs/LIVE_PLAY.md).
- Old code is unloaded first: connections, loops, delayed calls, created instances and mounted UI. `onUnload` from `@hula/core` covers engine bindings.
- `studioPreview.play` now runs your normal `main.client` startup instead of mounting `App`. Set it to `"server"` to restart server code in place as well.
- Code that does not compile or fails to load leaves the old version running. A crash while drawing recovers on the next save.
- Agents can find elements, read their styles and wait for an update in the running game.
- Builds, exports and published games contain none of this.

The new Studio plugin is required. Replace the old one when you upgrade and restart Studio.

## [0.6.0] - 2026-12-29

### Agent lab

- Added `hula lab` and seven `lab_` MCP tools. An agent can open a project without Studio, use it like a player and see each screen with measurements.
- `lab film` shows an animation as labelled frames with the measured start, end, duration and curve of everything that moved. It reports jumps, missing entrances and exits, slow moves, soft pixels and endless loops.
- `lab check` reviews phone, tablet and desktop sizes in one picture. It finds weak contrast, small targets, uneven gaps and content that is cut, covered, stacked or off screen. `lab open` lists CSS that Hula ignores.
- Added [design](packages/cli/lab/guide/design.md), [pixel](packages/cli/lab/guide/pixels.md), [motion](packages/cli/lab/guide/motion.md) and [CSS](packages/cli/lab/guide/css.md) guides. New projects tell agents how to use them.

### Motion and CSS

- Dialogs and popovers now play their `@starting-style` entrance and fade out before they leave. A closing dialog releases input at once.
- `translate` moves elements inside flex and grid layouts. Keyframes can animate `scale` and `translate`.
- `animation-fill-mode` holds the first keyframe during a delay. `allow-discrete` works in the `transition` shorthand.
- Borders and layers inside a scaled box no longer scale twice.
- `prefers-reduced-motion` follows the player’s Roblox setting.
- Added `:nth-child()` and `:nth-last-child()`.
- Built-in icons are now drawn from lines at the size you set, and there are more of them. A checked checkbox uses the same check.
- `font-family` accepts every font that ships with Roblox by name.
- In a padded box that sizes itself to its content, one-sided borders and `position: absolute` children now sit on the edges of the box. They used to move left by the padding.
- One-sided borders stay at least one screen pixel thick, so a small screen no longer loses a divider.
- The inner of two nested lists scrolls when the pointer enters both at once. Of two lists that overlap, the one in front scrolls.
- A color that fades to `transparent` keeps its hue. A change without a transition ends the one still running, and `transition-duration`, `transition-delay` and `transition-timing-function` override the shorthand before them.
- `border` and `outline` can show together, and `outline-offset` leaves a gap.
- `visibility: hidden` keeps the element's place in a list.
- `height: 100%` works inside a stretched flex item, an item with its own height keeps it, and `aspect-ratio` follows a relative width.
- A press, hover, focus or class that moves, outlines or enables an element no longer rebuilds what is inside it.
- A box that sizes to its content fades together with its background and its absolute children.
- A box fades as a group by its measured size, and never changes how it is built while it is on screen.
- `visibility: hidden` and `pointer-events: none` stop a button from taking clicks and gamepad focus.
- Text with `text-overflow: ellipsis` gives way in a row without `flex: 1`. Art in a component goes behind the content with `z-index: -1`.
- Built-in icons keep one line thickness at 16 and 20 px.
- Gradient stops accept pixels and `calc()`, and a color can hold between two places (`red 0 50%`). Slanted gradients reach the corners of a wide or tall box, and `to top right` runs from corner to corner.
- `top` and `left` move a `position: relative` box.
- A transition that starts together with its change now plays instead of jumping.
- A menu item with a margin or a press movement is as wide as the menu.
- Grid columns accept fixed lengths, and equal ones wrap. `row-reverse` and `column-reverse` work.
- Absolute boxes can sit behind content through `z-index`. They accept margins, including negative ones, and scale from their center.
- `translate` can cover any distance without a jump. `width` and `height` play in keyframes and `@starting-style`.
- Hover and press styles work again after an entry animation ends. A later `animation` or `transition` replaces the longhands before it.
- `opacity` on a button fades its icon and text. `opacity: 0` hides a slider but keeps it usable.
- `aria-*` booleans match `"true"` and `"false"` selectors, so `aria-selected={true}` works as written. `data-*={true}` matches `"true"`, and `false` leaves the attribute out.
- A moving or positioned element keeps its `max-width`, `min-width` and `z-index`.

### Agent tools

- The Studio MCP tools now explain what they return, what they change and when to use each one. Clients can tell read-only tools apart.

### License

- Hula is now available under the [Apache License 2.0](LICENSE). You can use, change and share it, including in commercial projects. Shared copies must keep the credit in [NOTICE](NOTICE), which release packages now include.

### Component library

- Added [eleven composable controls](docs/COMPONENTS.md) to the registry and starter gallery, including a responsive sidebar. The original command dialog and carousel APIs remain available.
- Added Studio fixtures in `Library.tsx`. Custom Hula slots can accept plain text in TSX.
- Added `IconRegistry.registerSet` for Iconify sets packed into sprite sheets, and a [maintainer tool](scripts/README.md#publish-icon-sets) that packs, uploads and shares them. `pnpm icons` opens a local browser of every packed set.
- Fixed emulator context updates through memoized ancestors so a nested sidebar trigger can reopen its panel.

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
