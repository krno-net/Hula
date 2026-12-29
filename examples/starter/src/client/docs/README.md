# Component browser

[Docs.tsx](../Docs.tsx) owns the selected page, theme, responsive layout and overlay state. [Navigation](navigation.tsx) shares routes with the [article and index](pages.tsx).

The [catalog](catalog.ts) follows the [shadcn/ui index](https://ui.shadcn.com/docs/components). Each entry maps a title to a live demo, a short Hula TSX usage pattern and the registry files it uses. Composed examples can use several registry items. The snippets assume application data, handlers and imports.

Most demos come from [the starter gallery](../site/Components.tsx). [Controls](controls.tsx) and [display examples](display.tsx) add the remaining compositions. Keep these local examples independent of player services so they work in Edit mode. The [sidebar](../SidebarDemo.tsx) supplies its own frame. Render it directly so the panel meets the preview edges.

Run `bun test packages/core/tests/roblox-emulator/docs.test.ts` from the repository root. Check input and layout in Studio with the [starter instructions](../../../README.md).
