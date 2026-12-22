# `@hula/core` Source

Core runtime and CSS-to-Roblox translation engine compiled via `roblox-ts` (`rbxtsc --type package`).

## Layout

| Path | What it holds |
|---|---|
| [index.ts](index.ts) | Public barrel exports for `@hula/core` |
| [hula.tsx](hula.tsx) | JSX factory (`Hula.createElement`), `<HulaProvider>`, `useHulaDocument`, `usePreviewState` for opt-in session values, `ReloadBoundary` for named UI resets, viewport scaling, and Ctrl zoom |
| [mount.tsx](mount.tsx) | Standalone `mount()` host with deterministic `unmount()` and live CSS/presence updates |
| [htmlView.tsx](htmlView.tsx) | `<HtmlView>` runtime HTML + CSS renderer built on `<HulaProvider>` |
| [input.ts](input.ts) | Input gateway for gameplay and the Studio preview dock. Routes key state, pointer position, focus and input events through the active source |
| [errorBoundary.tsx](errorBoundary.tsx) | React error boundary isolating render failures |
| [cn.ts](cn.ts) | Class name joining helper |
| [spec.ts](spec.ts) | Programmatic `HULA_WEB_PARITY_SPEC` constants |
| [css/](css/cascade.ts) | Pure CSS tokenizer/parser (`parse.ts`), selector matcher (`selector.ts`), value/color parsers (`values.ts`), and `StyleEngine` (`cascade.ts`) |
| [layout/](layout/README.md) | CSS transforms, corner radii, grid tracks, sizing, placement and paint |
| [html/](html/README.md) | Document managers, interactive controls, motion, visuals and HTML element rendering |
