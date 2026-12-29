# HTML rendering

[element.tsx](element.tsx) turns HTML elements into native Roblox GUI objects using [layout calculations](../layout/README.md). [document.ts](document.ts) holds state shared by one mounted UI.

For a text issue, check the defaults in [ua.ts](ua.ts), then inspect the [native text properties](../layout/layout.ts). `HtmlElement` and `TextRun` tell the layout module whether a width is available. The [control renderer](elements/parts.tsx) shares the font metrics and handles native editing.

## Elements and interaction

| Path | What it holds |
|---|---|
| [document.ts](document.ts) | `DocumentRegistry` owns styles, managers, tooltip timers, DOM registries and optional inspection |
| [element.tsx](element.tsx) | `HtmlElement` and memoized renderers for each tag |
| [elements/](elements/README.md) | React hooks and JSX builders used by `HtmlElement` |
| [controls.tsx](controls.tsx) | Native controls, including pointer capture and cleanup for range sliders, select popups, modals, list markers and `HulaEvent` |
| [behaviors.ts](behaviors.ts) | Tabs, toggles, menus, accordions, sidebars and tooltips |
| [popover.ts](popover.ts) | Anchor and pointer placement math plus invoker attribute parsing |

## Motion and drawing

| File | Responsibility |
| --- | --- |
| [motion.ts](motion.ts) | Bounded transition parser (`transitionCache`), `useAnimated` tween driver and `@keyframes` runner |
| [visuals.tsx](visuals.tsx) | Corners, gradients, outlines, shadows, sticky positioning, and `AbsoluteLayer` |

## Pointer and scrolling

| File | Responsibility |
| --- | --- |
| [cursor.ts](cursor.ts) | Hover stack mapping CSS `cursor` values to Roblox system cursors via `src/input.ts` |
| [scroll.ts](scroll.ts) | Nested `ScrollingFrame` hover isolation and Ctrl-zoom scroll suppression via `src/input.ts` |

## Assets and effects

| File | Responsibility |
| --- | --- |
| [icons.ts](icons.ts) | `IconRegistry` for Roblox asset IDs, sprite sheet icon sets, remote PNG icons, inline SVGs, and glyph fallbacks |
| [drawnIcons.tsx](drawnIcons.tsx) | Built-in icons drawn from lines, rings and dots on a 24 px grid |
| [blur.ts](blur.ts) | Experimental `backdrop-filter: blur()` camera quad and depth-of-field manager |
| [presence.ts](presence.ts) | Live cursor and target highlights plus bounded target lookup for the Studio inspector |

## Runtime markup

| File | Responsibility |
| --- | --- |
| [parseHtml.ts](parseHtml.ts) | Runtime HTML5 parser, entity decoder, and URL resolver |
| [ua.ts](ua.ts) | Supported HTML tag list and default user-agent stylesheet |
