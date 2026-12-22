# `@hula/core` HTML Layer

Translates HTML elements, interactive semantics, CSS layout, motion, visuals, and document-scoped managers into native Roblox GUI instances.

## Layout

| Path | What it holds |
|---|---|
| [document.ts](document.ts) | `DocumentRegistry`: owns `StyleEngine`, `CursorManager`, `ScrollManager`, `IconRegistry`, `PresenceManager`, `BackdropBlurManager`, tooltip timers, DOM registries and opt-in per-element inspection |
| [element.tsx](element.tsx) | `HtmlElement` and per-tag memoized component orchestrator |
| [layout.ts](layout.ts) | Pure CSS-to-Roblox style readers, typography, sizing invariants, grid/flex layout, border analysis, placement, and paint helpers |
| [elements/hooks.ts](elements/hooks.ts) | Cohesive React hooks for behavior registrations, light-dismiss/anchor tracking, exit transitions, host subscriptions, and keyframe plans |
| [elements/parts.tsx](elements/parts.tsx) | JSX builders for strokes, TextBox shell, range slider, progress/meter fill, select dropdown, and margin/portal wrappers |
| [controls.tsx](controls.tsx) | Native controls, including pointer capture and cleanup for range sliders, select popups, modals, list markers and `HulaEvent` |
| [behaviors.ts](behaviors.ts) | Declarative HTML/ARIA behaviors (tabs, toggle groups, menus, accordions, sidebars, context menus, document-owned tooltip timers) |
| [popover.ts](popover.ts) | Anchor and pointer placement math plus invoker attribute parsing |
| [motion.ts](motion.ts) | Bounded transition parser (`transitionCache`), `useAnimated` tween driver, `@keyframes` runner, and CSS transforms |
| [visuals.tsx](visuals.tsx) | Corners, gradients, outlines, shadows, sticky positioning, and `AbsoluteLayer` |
| [cursor.ts](cursor.ts) | Hover stack mapping CSS `cursor` values to Roblox system cursors via `src/input.ts` |
| [scroll.ts](scroll.ts) | Nested `ScrollingFrame` hover isolation and Ctrl-zoom scroll suppression via `src/input.ts` |
| [icons.ts](icons.ts) | `IconRegistry` for Roblox asset IDs, remote PNG icons, inline SVGs, and glyph fallbacks |
| [blur.ts](blur.ts) | Experimental `backdrop-filter: blur()` camera quad and depth-of-field manager |
| [presence.ts](presence.ts) | Live cursor and target highlights plus bounded target lookup for the Studio inspector |
| [parseHtml.ts](parseHtml.ts) | Runtime HTML5 parser, entity decoder, and URL resolver |
| [ua.ts](ua.ts) | Supported HTML tag list and default user-agent stylesheet |
