# Hula core

Import the public interface from `@hula/core`. Run `pnpm --dir packages/core build` from the repository root to compile it with `roblox-ts`.

## Follow an element

[CSS](css/README.md) resolves the styles. [Layout](layout/README.md) translates them into Roblox values. The [HTML renderer](html/README.md) creates native GUI instances and connects input.

For example, a [text fit issue](../../../docs/TYPOGRAPHY.md) can originate in the inherited font size, the available width or the native wrapping settings.

## Entry points

| Path | What it holds |
|---|---|
| [index.ts](index.ts) | Public exports for `@hula/core` |
| [hula.tsx](hula.tsx) | JSX creation, plain text in typed component slots, `Hula.renderSlot`, provider, preview state, reload boundaries and zoom |
| [mount.tsx](mount.tsx) | Standalone `mount()` host with deterministic `unmount()` and live CSS/presence updates |
| [htmlView.tsx](htmlView.tsx) | `<HtmlView>` runtime HTML + CSS renderer built on `<HulaProvider>` |
| [input.ts](input.ts) | Keyboard, pointer and focus events for gameplay and the Studio dock |
| [errorBoundary.tsx](errorBoundary.tsx) | React error boundary isolating render failures |
| [cn.ts](cn.ts) | Class name joining helper |
| [unload.ts](unload.ts) | `onUnload` cleanup for live Play |
| [spec.ts](spec.ts) | Programmatic `HULA_WEB_PARITY_SPEC` constants |


Use `useHulaDocument` for the active document, `usePreviewState` for values that survive client reloads and `ReloadBoundary` to name a panel for reset. See [reload scopes](../../../docs/STUDIO_PREVIEW.md#reload-the-ui).
