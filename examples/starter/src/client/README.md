# Client entry points

[Docs.tsx](Docs.tsx) opens the [component index](docs/README.md) in the starter’s Studio preview and development Play harness. Use the printed Rojo port in a disposable place. See [starter setup](../../README.md).

## Run the game

[main.client.tsx](main.client.tsx) starts the game and mounts the [example pages](site/). The [ui folder](ui/) holds the copied interactive controls.

## Preview the component library

The [sidebar example](SidebarDemo.tsx) uses [native icons and a profile avatar](SidebarIcon.tsx). Select the workspace name to switch teams or the profile to open the account menu. Ctrl+B or Command+B toggles the icon rail on desktop and the drawer on mobile.

Set `studioPreview.entry` to `"Library"` for the [Sidebar and ten other fixtures](Library.tsx). See the [component guide](../../../../docs/COMPONENTS.md) for setup and the [UI folder](ui/README.md) for the copies installed by the CLI.

## Preview the inventory

[Playground.tsx](Playground.tsx) exports the inventory and three fixture states for Studio.

1. Set `studioPreview.entry` to `"Playground"`.
2. Enable `studioPreview.preserveState` to keep the expanded flag across client edits.
3. Choose **LongNames** in the [playground](../../../../docs/DEVTOOLS.md#try-it-in-the-starter) to check [wrapping and truncation](../../../../docs/TYPOGRAPHY.md#wrap-descriptions-and-shorten-labels).
