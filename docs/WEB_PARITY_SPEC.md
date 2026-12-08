# Hula Web-Parity Specification (Browser Live View ↔ Roblox Studio)

This document defines the exact HTML, CSS, interactive attributes, and icon subset guaranteed to render consistently in both a browser Live View and Roblox Studio via `@hula/core`. Also exported programmatically as `HULA_WEB_PARITY_SPEC` from `@hula/core`.

## 1. Supported HTML Tags
`a`, `abbr`, `address`, `article`, `aside`, `b`, `blockquote`, `body`, `br`, `button`, `caption`, `code`, `dd`, `del`, `details`, `dfn`, `dialog`, `div`, `dl`, `dt`, `em`, `fieldset`, `figcaption`, `figure`, `footer`, `form`, `h1`–`h6`, `header`, `hgroup`, `hr`, `i`, `img`, `input`, `ins`, `kbd`, `label`, `legend`, `li`, `main`, `mark`, `menu`, `meter`, `nav`, `ol`, `optgroup`, `option`, `output`, `p`, `pre`, `progress`, `q`, `s`, `samp`, `search`, `section`, `select`, `small`, `span`, `strong`, `sub`, `summary`, `sup`, `svg`, `table`, `tbody`, `td`, `textarea`, `tfoot`, `th`, `thead`, `time`, `tr`, `u`, `ul`, `var`.

## 2. Supported CSS
- **Units**: `px`, `rem`, `em`, `%`, `vw`, `vh`, `dvw`, `dvh`, `vmin`, `vmax`, `fr` (grid), `deg`, `turn`, `rad`, `ms`, `s`.
- **Functions**: `var(--token, fallback)`, `calc()`, `linear-gradient()`, `oklch()`, `oklch(from ... l c h / alpha)`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `color-mix()`, `repeat(N, 1fr)`, `minmax()`, `anchor()`, `anchor-size()`.
- **Layout**: `display` (`block`, `inline`, `inline-block`, `flex`, `inline-flex`, `grid`, `none`), `position` (`static`, `relative`, `absolute`, `fixed`, `sticky`), `flex-*`, `justify-content`, `align-items`, `align-self`, `place-items`, `place-content`, `gap`/`row-gap`/`column-gap`, `grid-template-columns`, `width`/`height`/`min-*`/`max-*`, `aspect-ratio`, `margin*` (including `margin: 0 auto` centering & `margin-left: auto` push), `padding*`, `inset*`, `overflow*`, `z-index`.
- **Visual**: `background`/`background-color`/`linear-gradient()` (`UIGradient`), `color`, `accent-color`, `opacity`, `visibility`, `border*`, uniform & per-corner `border-radius`, `outline*`, `box-shadow` (focus rings, 9-slice soft drop shadows, and `inset` specular highlights), `object-fit` (`cover`, `contain`, `fill`).
- **Typography**: `font` shorthand, `font-family` (`Inter`, `Gotham`, `BuilderSans`, monospace), `font-size`, `font-weight`, `font-style`, `line-height`, `text-align`, `text-transform`, `text-decoration`, `text-overflow: ellipsis`, `white-space`, `list-style`.
- **Motion & Interaction**: `cursor`, `pointer-events`, `transform` (`translate`, `scale`, `rotate`), `translate`, `scale`, `rotate`, `transition*`, `animation*`, `@keyframes`, `@starting-style`, `position-area`.
- **Selectors**: tag, `.class`, `#id`, `[attr]`, `[attr=val]`, `:hover`, `:active`, `:focus`, `:focus-visible`, `:disabled`, `:checked`, `:open`, `:popover-open`, `:invalid`, `:user-invalid`, `:empty`, `:first-child`, `:last-child`, `:not()`, `:is()`, `:where()`, `:has()`, `::before`, `::after`, `::placeholder`, `::backdrop`, `@layer`, `@media`, CSS nesting (`&`).

## 3. Interactive & Component Attributes
`popover`, `popovertarget`, `popovertargetaction`, `command`, `commandfor`, `closedby`, `role`, `aria-selected`, `aria-expanded`, `aria-checked`, `aria-current`, `aria-disabled`, `aria-invalid`, `aria-controls`, `data-variant`, `data-size`, `data-state`, `data-align`, `data-side`, `data-orientation`, `data-context-menu`, `data-tooltip-trigger`, `data-action`, `data-highlighted`, `data-selected`, `data-position`.

## 4. Built-in `IconRegistry` Names (Zero-Asset Glyphs)
`check`, `x`, `close`, `chevron-down`, `chevron-up`, `chevron-left`, `chevron-right`, `chevrons-up-down`, `arrow-left`, `arrow-right`, `arrow-up`, `arrow-down`, `plus`, `minus`, `search`, `menu`, `more-horizontal`, `more-vertical`, `circle`, `dot`, `info`, `alert-circle`, `alert-triangle`, `star`, `heart`, `calendar`, `clock`, `settings`, `user`, `sun`, `moon`, `panel`, `sidebar`, `loader`, `spinner`, `copy`, `trash`, `edit`.

## 5. Known Web Features Intentionally Excluded (Avoid in AI Codegen)
- `backdrop-filter` / blur shaders, CSS `filter`, `clip-path`, `mask-image`, multi-stop `linear-gradient` backgrounds, complex `grid-template-areas`, `float`, `position: fixed` outside popovers/dialogs/toasts, arbitrary external `https://` `<img src>` URLs (use `rbxassetid://...` or `IconRegistry.registerAsset`).
