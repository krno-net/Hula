# Client entry points

- [main.client.tsx](main.client.tsx) starts the game and mounts the site.
- [Playground.tsx](Playground.tsx) exports an isolated inventory and three fixture states for Studio. Set `studioPreview.entry` to `"Playground"` and enable `studioPreview.preserveState` to keep the expanded flag across client edits.
- [site](site/) contains the example pages. [ui](ui/) holds the copied interactive controls.
