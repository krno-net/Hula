# Hula starter

Browse a native recreation of the [shadcn/ui component index](https://ui.shadcn.com/docs/components) in Roblox Studio. The [docs entry](src/client/Docs.tsx) has 66 live examples, search, light and dark themes, and Hula usage snippets. See the [project overview](../../README.md) and [supported HTML and CSS](../../docs/WEB_PARITY_SPEC.md).

Run the following commands from `examples/starter` with `rojo` on `PATH`.

## Run it

```sh
pnpm --dir ../../packages/core install --ignore-scripts
pnpm --dir ../../packages/core build
pnpm install --ignore-scripts
pnpm exec hula add --all  # Existing components are skipped
pnpm dev
```

In a disposable Studio place, connect the Rojo plugin to the printed port. Press **Play** or use [Hula Preview](../../docs/STUDIO_PREVIEW.md) in Edit mode. Use **Ctrl+K** to find a component. Open **Code** for a short TSX example.

The starter enables the [Play harness](../../docs/STUDIO_PREVIEW.md#reload-during-play) for development. To run the original gallery, stress test and browser in Play, set `studioPreview.play` to `false` in [hula.json](hula.json) and restart the server. The normal place build still uses [main.client.tsx](src/client/main.client.tsx).

Run `bun run stop` or `pnpm run stop` from another terminal in this folder to stop both watchers.

## Studio playground

[Preview the inventory](../../docs/DEVTOOLS.md#try-it-in-the-starter) with local sample data and switch between empty, loading and long-name fixtures.

## Components

Try [eleven composable controls](../../docs/COMPONENTS.md) on the Components page. For a standalone preview, set `studioPreview.entry` to `"Library"` and use **Next preview**. The [examples](src/client/Library.tsx) share their sample data and callbacks with the gallery.

Run `hula add <name>` to copy a component’s CSS into `src/shared/styles/components`. Use the corresponding `shadcn-html` markup.

Hula handles tabs, toggles, menus, tooltips, dialogs, sheets, popovers, accordions, tree views, sidebars and number inputs. It also supports `popovertarget`, `command` with `commandfor` and grouped `<details name>` elements.

### Components with React code

When a component generates its own markup, Hula copies an editable React component into `src/client/ui`.

| Name | Use |
| --- | --- |
| `toast` | `toast("Saved")`, `toast.success(...)`, `toast.error(...)`. Render `<Toaster />` once |
| `combobox` | `<Combobox items={...} onChange={...} />` |
| `sidebar` | Wrap the panel and trigger in `SidebarProvider` |
| `resizable` | Put a `ResizableHandle` between panels |
| `questionnaire` | Validate choices and free text across steps |
| `chart` | Compose grouped bars, an axis, a legend and a tooltip |
| `code-block` | Number lines and display diffs in scrollable output |
| `attachment` | Show a file and independent actions |
| `bubble` | Align messages and attach reactions |
| `marker` | Label a break or status update |
| `context-menu` | Open actions at the pointer or from a button |
| `command` | Inline `Command` or `<CommandDialog id="cmd" items={...} />`, opened by `command="show-modal" commandfor="cmd"` or Ctrl+K |
| `calendar` | `<Calendar value="2026-11-21" onChange={...} />` |
| `date-picker` | `<DatePicker onChange={...} />` (Roblox has no native date input) |
| `carousel` | `CarouselContent` and `CarouselItem` or `<Carousel slides={[...]} indicator="dots" />` |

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
