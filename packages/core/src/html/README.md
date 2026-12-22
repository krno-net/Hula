# `@hula/core` HTML Layer

Renders HTML elements as native Roblox GUI instances using [layout calculations](../layout/README.md) and document-scoped managers.

## Layout

| Path | What it holds |
|---|---|
| [document.ts](document.ts) | `DocumentRegistry`: owns `StyleEngine`, `CursorManager`, `ScrollManager`, `IconRegistry`, `PresenceManager`, `BackdropBlurManager`, tooltip timers, DOM registries and opt-in per-element inspection |
| [element.tsx](element.tsx) | `HtmlElement` and per-tag memoized component orchestrator |
| [elements/](elements/README.md) | React hooks and JSX builders used by `HtmlElement` |
| [controls.tsx](controls.tsx) | Native controls, including pointer capture and cleanup for range sliders, select popups, modals, list markers and `HulaEvent` |
| [behaviors.ts](behaviors.ts) | Declarative HTML/ARIA behaviors (tabs, toggle groups, menus, accordions, sidebars, context menus, document-owned tooltip timers) |
| [popover.ts](popover.ts) | Anchor and pointer placement math plus invoker attribute parsing |
| [motion.ts](motion.ts) | Bounded transition parser (`transitionCache`), `useAnimated` tween driver and `@keyframes` runner |
| [visuals.tsx](visuals.tsx) | Corners, gradients, outlines, shadows, sticky positioning, and `AbsoluteLayer` |
| [cursor.ts](cursor.ts) | Hover stack mapping CSS `cursor` values to Roblox system cursors via `src/input.ts` |
| [scroll.ts](scroll.ts) | Nested `ScrollingFrame` hover isolation and Ctrl-zoom scroll suppression via `src/input.ts` |
| [icons.ts](icons.ts) | `IconRegistry` for Roblox asset IDs, remote PNG icons, inline SVGs, and glyph fallbacks |
| [blur.ts](blur.ts) | Experimental `backdrop-filter: blur()` camera quad and depth-of-field manager |
| [presence.ts](presence.ts) | Live cursor and target highlights plus bounded target lookup for the Studio inspector |
| [parseHtml.ts](parseHtml.ts) | Runtime HTML5 parser, entity decoder, and URL resolver |
| [ua.ts](ua.ts) | Supported HTML tag list and default user-agent stylesheet |
