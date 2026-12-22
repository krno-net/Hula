![Hula: TSX + CSS to Luau, for Roblox](docs/banner.png)

# Hula

Hula is a TSX + CSS to Luau compiler and runtime for Roblox. Built on `roblox-ts` and `@rbxts/react`, it translates standard HTML/JSX markup and real CSS into native Roblox GUI instances, with built-in support for `shadcn-html` component stylesheets and behaviors.

## Live UI preview in Roblox Studio

Open **Plugins → Hula → Preview** to interact with your UI in Edit mode. You can click through menus and see TSX and CSS changes through Rojo without starting a playtest or enabling `loadstring`.

![Hula Preview opens the Project Liminal menu in Roblox Studio. Clicking Play opens the HUD, and Menu brings the title screen back.](docs/studio-preview.gif)

[Set up Studio preview](docs/STUDIO_PREVIEW.md) with Hula v0.2.1 or newer.

Hula v0.4.0 adds [dock input and UI reloads](docs/STUDIO_PREVIEW.md#reload-the-ui). Click inside Preview to test keyboard shortcuts and drag controls. Use **Reload** for a fresh UI session or reset a named panel. A separate [Play option](docs/STUDIO_PREVIEW.md#reload-during-play) runs the UI in a development harness. Keep the CLI, core and plugin on the same version.

### Studio DevTools in v0.5.0

[Try the Studio playground](docs/DEVTOOLS.md) to inspect a Hula element, find its TSX source, try CSS and compare layouts at mobile, tablet and desktop sizes. New projects include `bun run doctor`, `bun run status`, `bun run restart` and `bun run stop`. For an existing app, [upgrade both packages and replace the plugin](docs/STUDIO_PREVIEW.md#upgrade-an-existing-app).

### Agent Update

Give an agent visual feedback from your open preview. It can inspect the live layout, flag clipped text and overlapping controls, send test clicks, and compare the results of an edit. Screenshots use a temporary copy of the UI in Studio's viewport. Access is off by default and ends when the dock closes.

Starting with v0.3.0, new projects include an `AGENTS.md` guide. It tells coding agents how to [set up hot reload](#live-development-and-hot-reload), open a screenshot and check the result after each change. For an existing project, [upgrade and add the guide](docs/AGENT_UPDATE.md#give-your-agent-the-project-guide). Rebuild the Studio plugin to get the Agent button.

## Responsive layouts and gamepad controls

### Resize the window

Hula renders native Roblox GUI objects and adjusts the UI scale to the viewport height by default. Use CSS `@media` rules to change the layout at narrower widths. In Project Liminal, the buttons move from a column beside the slider to a row below it.

![The Studio preview narrows and widens. The scale slider stays centered while Finish, Reset and Back switch between a column and a row.](docs/responsive-layout.gif)

### Navigate with a controller

Hula buttons use Roblox's native selection and activation events. Your game defines the bindings, prompts and navigation. Here, Project Liminal shows a PS5 controller guide and lets players choose an action to remap.

![The player opens Controls, switches between controller and keyboard guides, then moves the highlight through two pages of controller bindings.](docs/gamepad-controls.gif)

## Highlights

- **Real CSS in Roblox:** selectors including `:has()`, `:not()`, `:is()`, `:where()`, `+`, `~`, state pseudos, CSS nesting, `@layer`, `@media`, custom properties, `calc()`, `oklch()`, transitions, `@starting-style`, and `@keyframes`.
- **Layout and UI primitives:** Flexbox (`UIListLayout` / `UIFlexItem`), grid, popovers, `<dialog>` modals with `::backdrop`, anchor positioning, `<details name>` groups, custom cursors, and zero-asset built-in icons.
- **Deterministic mounting and live CSS updates:** `mount()` creates an isolated `ScreenGui` with `ZIndexBehavior.Sibling`, supports live `updateCss()` without unmounting, and tears down cleanly via `unmount()`.
- **Flexible output targets:** develop live with Rojo, build `.rbxl` places, or export single-file and split (`--runtime` / `--app`) Luau bundles via `hula export`.
- **Headless verification:** includes a headless Roblox UI emulator and benchmark suite so layout and cascade behavior can be tested without opening Studio.

## Quick Example

```tsx
import { useState } from "@rbxts/react";
import { Hula, mount } from "@hula/core";

const css = `
  .card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-radius: 10px;
    background: #141418;
    border: 1px solid #2a2a33;
    color: #f4f4f6;
  }
  .btn {
    padding: 8px 14px;
    border-radius: 6px;
    background: #3b82f6;
    color: #ffffff;
  }
  .btn:hover {
    background: #2563eb;
  }
`;

function Counter() {
	const [count, setCount] = useState(0);
	return (
		<div class="card">
			<p>Clicks: {count}</p>
			<button class="btn" onClick={() => setCount((n) => n + 1)}>
				Increment
			</button>
		</div>
	);
}

const handle = mount(<Counter />, {
	name: "CounterApp",
	className: "dark",
	css: [css],
});

// Later: handle.updateCss([nextCss]) or handle.unmount()
```

## Install and Quickstart

### Prerequisites

- Node.js 20+ and Bun for generated projects
- `pnpm` for building this repository
- `rojo` on `PATH` (when syncing directly into Roblox Studio)

### Create a project with Bun

Use the [GitHub release](https://github.com/krno-net/Hula/releases/tag/v0.5.0) to create a project in a new or empty folder.

```sh
bunx create-hula@https://github.com/krno-net/Hula/releases/download/v0.5.0/create-hula.tgz my-game
cd my-game
bun install
bun dev
```

For local development from a Hula checkout, run `pnpm --dir packages/core build` and `bun run create-hula ../my-game` from the repository root instead. This links the project to the local CLI and compiled core. Keep the checkout in place.

`bun dev` watches TypeScript and serves the project through Rojo. Connect the Rojo plugin in Studio and press Play to run the game. You can [stop a dev session](docs/STUDIO_PREVIEW.md#stop-and-restart) from another terminal with `bun run stop`. Use `bun run build` to create `game.rbxl`. For a reusable library, append `--module` to the creation command and use `bun run export` after installing.

### Live development and hot reload

Upgrading a Bun project from v0.4.0 or earlier? Stop the dev server, run `bun run update:hula --to v0.5.0` and replace the Studio plugin below. The updater preserves your source and `hula.json`. If your UI still lives in a LocalScript, [split out the App component](docs/STUDIO_PREVIEW.md#share-your-component-with-studio) first.

1. In a trusted app, set `"studioPreview": true` in `hula.json`. Preserve any custom preview settings.
2. Run `bun run hula studio-plugin` once per plugin version. Move `HulaPreview.rbxm` to Studio's **Plugins Folder** and restart Studio.
3. Start or restart `bun dev`. Connect the Rojo plugin to the address it prints. Open **Plugins → Hula → Preview** in Edit mode. Leave `LoadStringEnabled` off.
4. Save a label change in `src/client/App.tsx`. The dock remounts the client UI and resets its state. Edit CSS under `src/shared/styles` to see styles update independently. Use Play separately to check player data and gameplay.

For a stale preview, click **Reload** in the Hula toolbar or run `bun run hula reload full` in another terminal. [Choose a reload scope](docs/STUDIO_PREVIEW.md#reload-the-ui) to reset a single panel or just the client. The experimental [Play option](docs/STUDIO_PREVIEW.md#reload-during-play) replaces normal client startup for UI testing. Leave it off when testing game initialization.

Try `bun run hula cursor Lead welcome editing` in another terminal to highlight the starter card. For inspection, screenshots and input, [connect an agent with the CLI or MCP](docs/AGENT_UPDATE.md#connect-the-preview). The [Hula Cloud loader](docs/AGENT_UPDATE.md#hula-cloud-hot-reload) is a separate option for projects that already use `loadstring`.

### Build and test the workspace

```sh
pnpm install
pnpm build
pnpm test
```

### Run the starter project in Roblox Studio

```sh
cd examples/starter
pnpm dev
```

Connect the Rojo plugin in Roblox Studio (default port `34872`) and press Play. Edits to `.css` files apply live through Rojo.

### Start a new project (from GitHub Releases)

You can also run the CLI directly from GitHub.

```sh
npx -y -p https://github.com/krno-net/Hula/releases/latest/download/hula-cli.tgz hula init my-app
cd my-app
pnpm install
pnpm dev
```

Or install the CLI globally once:

```sh
pnpm add -g https://github.com/krno-net/Hula/releases/latest/download/hula-cli.tgz
hula init my-app
```

Every scaffolded project pins `@hula/core` and `hula` to an exact GitHub Release tag (`vX.Y.Z`) so upstream updates never break your project unexpectedly. When a newer release is published, the CLI prints a one-line notice (cached 24 hours; set `HULA_NO_UPDATE_CHECK=1` to silence) and upgrades cleanly with:

```sh
hula update --check             # check if a newer release is available
hula update                     # bump @hula/core and hula to the latest release and install
hula update --to v0.5.0         # pin or roll back to a specific release tag
```

### CLI commands

From a Hula project directory (containing `hula.json`):

```sh
hula init [dir]                 # scaffold a new Hula project (--module for a reusable library, --local for a repo checkout)
hula create <dir>               # alias for hula init
hula add theme button dialog    # copy shadcn-html CSS and React wrappers from the registry
hula add --all                  # add every component in the registry
hula update [--check] [--to vX.Y.Z]  # upgrade pinned @hula/core and hula release tarballs safely
hula --version                  # print the installed CLI version
hula dev                        # watch mode: rbxtsc -w + rojo serve
hula stop                       # stop this project's dev session
hula restart                    # restart the project's dev script
hula status                     # show the active port and compiler diagnostics
hula doctor                     # check project settings and tools
hula studio-plugin              # build HulaPreview.rbxm with Rojo
hula reload full                # remount the UI with fresh modules and packages
hula reload client              # remount client code and keep the shared module cache
hula reload part hud            # reset children of the ReloadBoundary named hud
hula cursor Lead welcome editing # highlight the welcome element during preview
hula agent setup                # add AGENTS.md if absent, or use --print to read the guide
hula agent inspect              # inspect the open dock with Agent enabled
hula agent screenshot           # save a PNG and layout for visual review
hula agent drag 40 90 180 90    # drag between two points inside the dock
hula agent key Return           # press and release one key
hula agent text "Example"       # enter test text in a focused editable field
hula agent mcp                  # serve preview tools over stdio
hula build                      # compile and build game.rbxl via Rojo
hula export                     # export a single-file Luau bundle
hula export --runtime           # export the shared Hula + React runtime bundle
hula export --app               # export a user app bundle that attaches to a runtime bundle
```

### Publishing a new release

The [release workflow](.github/workflows/release.yml) builds and tests a semver tag, then attaches `hula-core.tgz`, `hula-cli.tgz`, `create-hula.tgz` and `SHA256SUMS.txt` to the GitHub Release. All three packages use the tag version.

If a tag exists but its release never started, open **Actions → Release → Run workflow** on `main`. Enter the existing tag, for example `v0.1.1`. The workflow builds that tag and refuses to overwrite a published release.

Publishing the initializer to npm is a separate maintainer action. Verify the release checksums and test installation of both GitHub assets before publishing the exact `create-hula.tgz` from that release. The initializer pins generated projects to those URLs.

## Packages

| Package | Path | Description |
| --- | --- | --- |
| `@hula/core` | `packages/core` | CSS parser and cascade engine (`StyleEngine`), HTML-to-Roblox React renderer, `mount()` / `HulaProvider` / `DocumentRegistry` / `IconRegistry` / `HtmlView`, and `HULA_WEB_PARITY_SPEC`. |
| `@hula/emulator` | [packages/emulator](packages/emulator/README.md) | Private workspace package for headless integration tests, the browser demo and Cloud snapshots. |
| `hula` | `packages/cli` | CLI for project scaffolding, `shadcn-html` registry management (`packages/cli/registry`), Rojo dev/build workflows, and single-file or split Luau bundle export. |
| `create-hula` | `packages/cli/create-hula.mjs` | Bun initializer packaged from the same templates as `hula init`. |
| `@hula/cloud` | `packages/cloud` | **Strictly for local development.** Local compile server (`pnpm cloud` on `127.0.0.1:4180`), hot-reload loader, and stdio MCP server (`pnpm cloud:mcp`). Not intended or hardened for public internet exposure. |
| Starter example | `examples/starter` | Example Roblox project demonstrating `shadcn-html` components, performance stress test, and live Rojo sync. |

## Documentation and Policies

- [Architecture](docs/ARCHITECTURE.md) explains where code belongs and how to check the package boundaries.
- [Studio preview guide](docs/STUDIO_PREVIEW.md) covers setup, upgrading an app, highlighting an element and troubleshooting.
- [Agent Update](docs/AGENT_UPDATE.md) covers visual feedback, privacy and the review workflow.
- [Web-Parity Specification](docs/WEB_PARITY_SPEC.md): exact HTML tags, CSS properties, attributes, and built-in icons supported across web preview and Roblox Studio.
- [Contributing](CONTRIBUTING.md): issue reporting guidelines and contribution terms.
- [Security Policy](SECURITY.md): how to report security vulnerabilities privately and security scope notes.
- [Changelog](CHANGELOG.md): release history following Keep a Changelog 1.1.0.
- [License](LICENSE): source-available All Rights Reserved license and third-party MIT notices.
