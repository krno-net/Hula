# Hula starter

Explore Tickline, a trading practice site, and the Components gallery in Roblox Studio. See the [project overview](../../README.md) and [supported HTML and CSS](../../docs/WEB_PARITY_SPEC.md).

Run the following commands from `examples/starter` with `rojo` on `PATH`.

## Run it

```sh
pnpm --dir ../../packages/core install --ignore-scripts
pnpm --dir ../../packages/core build
pnpm install --ignore-scripts
pnpm exec hula add --all  # Existing components are skipped
pnpm dev
```

Then connect the Rojo plugin in Studio and press Play. Run `bun run stop` or `pnpm run stop` from another terminal in this folder to stop both watchers.

## Studio playground

[Preview the inventory](../../docs/DEVTOOLS.md#try-it-in-the-starter) with local sample data and switch between empty, loading and long-name fixtures.

## Components

Run `hula add <name>` to copy a component’s CSS into `src/shared/styles/components`. Use the corresponding `shadcn-html` markup.

Hula handles tabs, toggles, menus, tooltips, dialogs, sheets, popovers, accordions, tree views, sidebars and number inputs. It also supports `popovertarget`, `command` with `commandfor` and grouped `<details name>` elements.

### Components with React code

When a component generates its own markup, Hula copies an editable React component into `src/client/ui`.

| Name | Use |
| --- | --- |
| `toast` | `toast("Saved")`, `toast.success(...)`, `toast.error(...)`. Render `<Toaster />` once |
| `combobox` | `<Combobox items={...} onChange={...} />` |
| `command` | `<CommandDialog id="cmd" items={...} />`, opened by `command="show-modal" commandfor="cmd"` or Ctrl+K |
| `calendar` | `<Calendar value="2026-11-21" onChange={...} />` |
| `date-picker` | `<DatePicker onChange={...} />` (Roblox has no native date input) |
| `carousel` | `<Carousel slides={[...]} indicator="dots" />` |

### Registry limits

The registry includes CSS for `file-input`, `color-picker`, `icon` and `sortable`. The starter lacks a file picker, native color input, bundled Lucide icons and sortable behavior.

## Files

- `hula.json` sets the destinations for styles (`styles`) and React components (`ui`, default `client/ui`).
- [Styles](src/shared/styles/) contains the theme, component CSS and `site.css`.
- [Client entry points](src/client/README.md) covers the game mount in `main.client.tsx` and the inventory playground.
- [Site](src/client/site/) contains Tickline and the Components page. [UI](src/client/ui/) holds copied controls.
- [pnpm-workspace.yaml](pnpm-workspace.yaml) hoists `@rbxts-js` for `@rbxts/react`.

## Why the starter maps only the compiled core

`default.project.json` syncs only `@hula/core/out`. The linked folder also has its own `node_modules` with a second React, and roblox-ts would find that one first, which breaks hooks. A published `@hula/core` ships only `out/`, so real projects can map `node_modules/@hula` whole.
