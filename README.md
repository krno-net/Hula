![Hula: TSX + CSS to Luau, for Roblox](docs/banner.png)

# Hula

Hula is a TSX + CSS to Luau compiler and runtime for Roblox. Built on `roblox-ts` and `@rbxts/react`, it translates standard HTML/JSX markup and real CSS into native Roblox GUI instances, with built-in support for `shadcn-html` component stylesheets and behaviors.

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

- Node.js 20+ and `pnpm`
- `bun` (for running the headless test suite and local dev tools)
- `rojo` on `PATH` (when syncing directly into Roblox Studio)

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

### CLI commands

From a Hula project directory (containing `hula.json`):

```sh
hula create my-app              # scaffold a new Hula project (--module for a reusable library)
hula add theme button dialog    # copy shadcn-html CSS and React wrappers from the registry
hula add --all                  # add every component in the registry
hula dev                        # watch mode: rbxtsc -w + rojo serve
hula build                      # compile and build game.rbxl via Rojo
hula export                     # export a single-file Luau bundle
hula export --runtime           # export the shared Hula + React runtime bundle
hula export --app               # export a user app bundle that attaches to a runtime bundle
```

## Packages

| Package | Path | Description |
| --- | --- | --- |
| `@hula/core` | `packages/core` | CSS parser and cascade engine (`StyleEngine`), HTML-to-Roblox React renderer, `mount()` / `HulaProvider` / `DocumentRegistry` / `IconRegistry` / `HtmlView`, `HULA_WEB_PARITY_SPEC`, and headless Roblox UI emulator. |
| `hula` | `packages/cli` | CLI for project scaffolding, `shadcn-html` registry management (`packages/cli/registry`), Rojo dev/build workflows, and single-file or split Luau bundle export. |
| `@hula/cloud` | `packages/cloud` | **Strictly for local development.** Local compile server (`pnpm cloud` on `127.0.0.1:4180`), hot-reload loader, and stdio MCP server (`pnpm cloud:mcp`). Not intended or hardened for public internet exposure. |
| Starter example | `examples/starter` | Example Roblox project demonstrating `shadcn-html` components, performance stress test, and live Rojo sync. |

## Documentation and Policies

- [Web-Parity Specification](docs/WEB_PARITY_SPEC.md): exact HTML tags, CSS properties, attributes, and built-in icons supported across web preview and Roblox Studio.
- [Contributing](CONTRIBUTING.md): issue reporting guidelines and contribution terms.
- [Security Policy](SECURITY.md): how to report security vulnerabilities privately and security scope notes.
- [Changelog](CHANGELOG.md): release history following Keep a Changelog 1.1.0.
- [License](LICENSE): source-available All Rights Reserved license and third-party MIT notices.
