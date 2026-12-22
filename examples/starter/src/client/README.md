# Client entry points

## Run the game

[main.client.tsx](main.client.tsx) starts the game and mounts the [example pages](site/). The [ui folder](ui/) holds the copied interactive controls.

## Preview the inventory

[Playground.tsx](Playground.tsx) exports the inventory and three fixture states for Studio.

1. Set `studioPreview.entry` to `"Playground"`.
2. Enable `studioPreview.preserveState` to keep the expanded flag across client edits.
3. Choose **LongNames** in the [playground](../../../../docs/DEVTOOLS.md#try-it-in-the-starter) to check [wrapping and truncation](../../../../docs/TYPOGRAPHY.md#wrap-descriptions-and-shorten-labels).
