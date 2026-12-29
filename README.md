![Hula: TSX + CSS to Luau, for Roblox](docs/banner.png)

# Hula

[![Glama score](https://glama.ai/mcp/servers/krno-net/Hula/badges/score.svg)](https://glama.ai/mcp/servers/krno-net/Hula)
[![Release](https://img.shields.io/github/v/release/krno-net/Hula)](https://github.com/krno-net/Hula/releases/latest)
[![CodeFactor grade](https://www.codefactor.io/repository/github/krno-net/hula/badge)](https://www.codefactor.io/repository/github/krno-net/hula)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-blue)](LICENSE)
[![Node.js 20 or newer](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](#prerequisites)
[![roblox-ts 3.0](https://img.shields.io/badge/roblox--ts-3.0-e2231a)](https://roblox-ts.com)
[![MCP: 23 tools](https://img.shields.io/badge/MCP-23_tools-7c3aed)](docs/AGENT_UPDATE.md#connect-an-mcp-client)
[![Roblox Studio plugin](https://img.shields.io/badge/Roblox_Studio-plugin-7c3aed)](docs/STUDIO_PREVIEW.md)
[![Discord members](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdiscord.com%2Fapi%2Fv10%2Finvites%2Fkrno%3Fwith_counts%3Dtrue&query=%24.approximate_member_count&suffix=%20members&label=Discord&logo=discord&logoColor=white&color=5865F2&cacheSeconds=3600)](https://discord.gg/krno)
[![Last commit](https://img.shields.io/github/last-commit/krno-net/Hula)](https://github.com/krno-net/Hula/commits/main)

Build Roblox interfaces with TSX and CSS. Hula uses `roblox-ts` and `@rbxts/react` to turn HTML-like markup into native Roblox GUI objects. You can use `shadcn-html` styles and interactive components.

[Create a project](#create-a-project-with-bun) · [Set up hot reload](#live-development-and-hot-reload) · [Style text](docs/TYPOGRAPHY.md) · [Browse the docs](docs/README.md)

<p align="center">
  <a href="https://glama.ai/mcp/servers/krno-net/Hula"><img src="https://glama.ai/mcp/servers/krno-net/Hula/badges/card.svg" alt="Glama ratings for the Hula Studio MCP server: license, quality and maintenance"></a>
</p>

## How it works

```mermaid
flowchart LR
    tsx["TSX components"] -->|roblox-ts| luau["Luau"]
    luau -->|Rojo| roblox["Roblox"]
    css["CSS files"] -->|Rojo| roblox
    roblox -->|Hula core| gui["Native GUI objects"]
```

`roblox-ts` compiles your components. Rojo syncs CSS files as text, and Hula applies their styles while the game runs. That is why a CSS edit shows up without a rebuild.

## Live UI preview in Roblox Studio

Open **Plugins → Hula → Preview** to interact with your UI in Edit mode. You can click through menus and see TSX and CSS changes through Rojo without starting a playtest or enabling `loadstring`.

<p align="center">
  <a href="docs/studio-preview.gif"><img src="docs/studio-preview.gif" width="25%" alt="Studio preview opens the Project Liminal menu, switches to the HUD and returns to the menu."></a>
  <a href="docs/responsive-layout.gif"><img src="docs/responsive-layout.gif" width="29%" alt="As the window narrows, Finish, Reset and Back move from beside the slider to a row below it."></a>
  <a href="docs/gamepad-controls.gif"><img src="docs/gamepad-controls.gif" width="42%" alt="The player switches between keyboard and controller guides and navigates two pages of bindings."></a>
</p>

<p align="center">
  <a href="docs/studio-preview.gif">Studio preview</a> ·
  <a href="docs/responsive-layout.gif">Window resizing</a> ·
  <a href="docs/gamepad-controls.gif">Gamepad controls</a>
</p>

[Set up Studio preview](docs/STUDIO_PREVIEW.md) with v0.2.1 or newer. Keep the CLI, core and plugin on the same version.

- **Test input.** Click inside Preview to try shortcuts and drag controls.
- **Reload the UI.** With v0.4.0 or newer, [reset a panel or the whole UI](docs/STUDIO_PREVIEW.md#reload-the-ui). The optional [Play harness](docs/STUDIO_PREVIEW.md#reload-during-play) runs separately.
- **Inspect a layout.** Use [Studio DevTools](docs/DEVTOOLS.md) in v0.5.0 or newer to find an element’s TSX source, try CSS and compare device sizes.

### Agent lab

An agent can see its own work without Studio. The [lab](docs/AGENT_UPDATE.md#see-your-work-in-the-agent-lab) runs the project, clicks and types like a player, and films animations as labelled frames with measured timing. It points out clipped text, weak contrast, soft pixels and motion that jumps, drags or never stops. It requires v0.6.0 or newer.

```sh
bun run hula lab film --do "click #open" --ms 600
```

### Agent Update

An agent can inspect the open preview, flag clipped text, send test clicks and compare layouts. Screenshots show a temporary copy in Studio’s viewport. Access is off by default and ends when the dock closes.

New projects since v0.3.0 include an `AGENTS.md` guide. For an existing app, [add the guide](docs/AGENT_UPDATE.md#give-your-agent-the-project-guide) and [connect the preview](docs/AGENT_UPDATE.md#connect-the-preview).

To add the lab and preview tools to Claude Code, run this in your app folder. For other clients, see [Connect an MCP client](docs/AGENT_UPDATE.md#connect-an-mcp-client).

```sh
claude mcp add hula -- bun run hula agent mcp
```

## Responsive layouts and gamepad controls

- **Resize the window.** Hula scales the UI to the viewport height by default. Use CSS `@media` rules to rearrange controls at narrower widths, as Project Liminal does with the buttons beside its slider.
- **Navigate with a controller.** Hula buttons use Roblox’s native selection and activation events. Your game defines the bindings, prompts and navigation. Project Liminal shows a PS5 controller guide and lets players choose an action to remap.

## Highlights

- **[UI components](docs/COMPONENTS.md).** Copy a sidebar, resizable panels, a chart or a questionnaire into your project. Try all eleven examples in the [starter gallery](examples/starter/src/client/Library.tsx).
- **CSS.** Combine selectors, custom properties, nesting, media queries, transitions and keyframes. See the [supported features](docs/WEB_PARITY_SPEC.md).
- **Layout.** Build flex and grid layouts with native Roblox objects. Add popovers, dialogs, disclosure groups and built-in icons.
- **Live styling.** `mount()` creates a `ScreenGui`. Update styles with `updateCss()` and release the UI with `unmount()`.
- **Output.** Sync with Rojo, build a place or export a single Luau file or separate runtime and app bundles.
- **Testing.** Check screens and motion with the [agent lab](packages/cli/lab/README.md), or layout and the cascade with the [headless emulator](packages/emulator/README.md).

## Quick example

This counter uses the [body and control sizes](docs/TYPOGRAPHY.md#choose-a-type-scale) from the typography guide.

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
    font-size: 1rem;
    font-weight: 400;
    line-height: 1.5;
  }
  .btn {
    padding: 8px 14px;
    border-radius: 6px;
    background: #1d4ed8;
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.4;
    color: #ffffff;
  }
  .btn:hover {
    background: #1e40af;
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

## Install and quickstart

### Prerequisites

- Node.js 20+ and Bun for generated projects
- `pnpm` for building this repository
- `rojo` on `PATH` (when syncing directly into Roblox Studio)

### Create a project with Bun

Use the [GitHub release](https://github.com/krno-net/Hula/releases/tag/v0.6.0) to create a project in a new or empty folder.

```sh
bunx create-hula@https://github.com/krno-net/Hula/releases/download/v0.6.0/create-hula.tgz my-game
cd my-game
bun install
bun dev
```

Connect the Rojo plugin to the address printed by `bun dev`. Press **Play** in Studio to run the game.

- Run `bun run stop` in another terminal to [stop the session](docs/STUDIO_PREVIEW.md#stop-and-restart).
- Run `bun run build` to create `game.rbxl`.
- For a reusable library, append `--module` to the creation command. Run `bun run export` after installation.

**Working from source?** Run these commands from the Hula checkout. Keep it in place because the generated project links to the local CLI and compiled core.

```sh
pnpm --dir packages/core build
bun run create-hula ../my-game
```

### Live development and hot reload

Upgrading a Bun project from v0.5.2 or earlier? Stop the dev server, run `bun run update:hula --to v0.6.0` and replace the Studio plugin below. The updater preserves your source and `hula.json`. If your UI still lives in a LocalScript, [split out the App component](docs/STUDIO_PREVIEW.md#share-your-component-with-studio) first.

1. In a trusted app, set `"studioPreview": true` in `hula.json`. Preserve any custom preview settings.
2. Run `bun run hula studio-plugin` once per plugin version. Move `HulaPreview.rbxm` to Studio’s **Plugins Folder** and restart Studio.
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

For a global CLI installation, run the following once.

```sh
pnpm add -g https://github.com/krno-net/Hula/releases/latest/download/hula-cli.tgz
hula init my-app
```

### Update an app

Release projects pin `@hula/core` and `hula` to the same GitHub tag. The CLI caches update notices for 24 hours. Set `HULA_NO_UPDATE_CHECK=1` to silence them.

```sh
hula update --check      # Check for a newer release
hula update              # Update both packages and install
hula update --to v0.6.0  # Pin a specific release
```

### CLI commands

Use `hula` with a global install or `bun run hula` in a Bun app. Choose either `init` or `create` to start a project. Use `--local` for a checkout. Run the remaining commands from the folder containing `hula.json`.

#### Create and build

```sh
hula init my-app              # Use --module for a library
hula create my-app            # Alias for init
hula add theme button dialog  # Copy registry styles and components
hula add --all                # Copy the full registry
hula --version
hula build                    # Build game.rbxl
hula export                   # Export a single Luau bundle
hula export --runtime         # Export the shared Hula and React runtime
hula export --app             # Export the app for that runtime
```

#### Run and reload

```sh
hula dev              # Watch TypeScript and serve through Rojo
hula status           # Show port and compiler diagnostics
hula doctor           # Check project settings and tools
hula restart          # Restart the dev script
hula stop             # Stop the current project
hula studio-plugin    # Build HulaPreview.rbxm
hula reload full      # Refresh the UI and dependencies
hula reload client    # Reuse shared modules
hula reload part hud  # Reset the named ReloadBoundary
```

#### See your work without Studio

```sh
hula lab open                             # Picture, findings and ignored CSS
hula lab act --do "click #open"           # Use the UI and see the result
hula lab film --do "click #open"          # Frames and measured motion
hula lab check                            # Phone, tablet and desktop sizes
hula lab guide design                     # Also pixels, motion and css
```

#### Inspect a trusted preview

[Connect the preview](docs/AGENT_UPDATE.md#connect-the-preview) before sending test input. A cursor can highlight an element without granting agent access.

```sh
hula cursor Lead welcome editing
hula agent setup                # Add a guide if absent, or pass --print
hula agent inspect
hula agent screenshot
hula agent drag 40 90 180 90
hula agent key Return
hula agent text "Example"       # Focus an editable field first
hula agent mcp                  # Serve tools over stdio
```

### Publishing a new release

The [release workflow](.github/workflows/release.yml) builds and tests a semver tag, then attaches `hula-core.tgz`, `hula-cli.tgz`, `create-hula.tgz`, `HulaPreview.rbxm` and `SHA256SUMS.txt` to the GitHub Release. All three packages use the tag version.

If a tag exists but its release never started, open **Actions → Release → Run workflow** on `main`. Enter the existing tag, for example `v0.1.1`. The workflow builds that tag and refuses to overwrite a published release.

Publishing the initializer to npm is a separate maintainer action. Verify the release checksums and test installation of both GitHub assets before publishing the exact `create-hula.tgz` from that release. The initializer pins generated projects to those URLs.

## Packages

| Package | Purpose |
| --- | --- |
| [`@hula/core`](packages/core/src/README.md) | CSS parsing, layout, rendering and mounting |
| [`hula`](packages/cli/README.md) | CLI, component registry, Rojo and Luau export |
| [`create-hula`](packages/cli/create-hula.mjs) | Bun initializer using the same templates as `hula init` |
| [`@hula/emulator`](packages/emulator/README.md) | Private host for tests, demos and Cloud snapshots |
| [`@hula/cloud`](packages/cloud/README.md) | Local development server, loader and MCP bridge |
| [Starter](examples/starter/README.md) | Component gallery, stress test and live Rojo sync |

## Documentation and policies

- [Documentation index](docs/README.md) · [Architecture](docs/ARCHITECTURE.md) · [Web parity](docs/WEB_PARITY_SPEC.md)
- [Studio preview](docs/STUDIO_PREVIEW.md) · [DevTools](docs/DEVTOOLS.md) · [Agent Update](docs/AGENT_UPDATE.md)
- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)

## License

Hula is available under the [Apache License 2.0](LICENSE). You can use, change and sell it. If you share Hula or a changed version, include the [LICENSE](LICENSE), keep the credit in [NOTICE](NOTICE) and mark the files you changed. The license does not let you use the Hula name or logo as your own brand.
