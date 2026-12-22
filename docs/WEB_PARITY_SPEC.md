# HTML and CSS support in Hula

Use this reference when translating a web interface to native Roblox UI. The machine-readable list is [`HULA_WEB_PARITY_SPEC`](../packages/core/src/spec.ts) in `@hula/core`. Check text fit and interaction in Studio because native rendering can differ from a browser.

[HTML](#supported-html-tags) · [CSS](#supported-css) · [Typography](#typography) · [Attributes](#interactive-attributes) · [Icons](#built-in-icons) · [Limits](#known-limits)

## Supported HTML tags

- **Structure** · `html`, `body`, `main`, `header`, `footer`, `nav`, `aside`, `section`, `article`, `address`, `div`
- **Headings** · `h1`, `h2`, `h3`, `h4`, `h5`, `h6`
- **Text** · `p`, `span`, `br`, `hr`, `blockquote`, `q`, `cite`, `abbr`, `time`, `data`, `bdi`, `bdo`
- **Emphasis and edits** · `b`, `i`, `u`, `s`, `strike`, `strong`, `small`, `em`, `sub`, `sup`, `mark`, `del`, `ins`
- **Code** · `code`, `kbd`, `pre`, `samp`, `var`
- **Lists** · `ol`, `ul`, `li`, `menu`, `dl`, `dt`, `dd`, `dfn`
- **Forms** · `form`, `fieldset`, `legend`, `label`, `input`, `textarea`, `button`, `select`, `optgroup`, `option`, `output`, `meter`, `progress`
- **Interaction** · `a`, `dialog`, `details`, `summary`
- **Media** · `figure`, `figcaption`, `img`, `svg`
- **Tables** · `table`, `caption`, `thead`, `tbody`, `tfoot`, `tr`, `th`, `td`

Hula recognizes `bdi` and `bdo` as inline elements. Verify mixed-direction labels in Studio before relying on browser-style bidirectional text behavior.

## Supported CSS

### Units and functions

- **Lengths** · `px`, `rem`, `em`, `%`, `vw`, `vh`, `dvw`, `dvh`, `vmin`, `vmax` and `fr` for grid tracks
- **Angles and time** · `deg`, `turn`, `rad`, `ms`, `s`
- **Values** · `var(--token, fallback)`, `calc()`, `repeat(N, 1fr)`, `minmax()`, `anchor()`, `anchor-size()`
- **Color** · `linear-gradient()`, `oklch()`, `oklch(from ... l c h / alpha)`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `color-mix()`

### Layout

- `display` supports `block`, `inline`, `inline-block`, `flex`, `inline-flex`, `grid` and `none`.
- `position` supports `static`, `relative`, `absolute`, `sticky` and [limited fixed positioning](#known-limits).
- Use `flex`, `flex-*`, `order`, `justify-content`, `align-items`, `align-self`, `place-items`, `place-content`, `gap`, `row-gap` and `column-gap` for alignment and spacing.
- `grid-template-columns` reads fractional weights from the maximum in `minmax()`. The current source limits expansion to 1,024 tracks, including `repeat()`.
- Size boxes with `width`, `height`, `min-*`, `max-*` and `aspect-ratio`.
- Position boxes with `top`, `right`, `bottom`, `left`, `margin*`, `padding*`, `inset*`, `overflow*` and `z-index`. Use `margin: 0 auto` to center or `margin-left: auto` to push an item right.

### Typography

See [Typography in Hula](TYPOGRAPHY.md) for a type scale, a wrapping example and a single-line label.

- **Font** · `font` shorthand, `font-family`, `font-size`, `font-weight`, `font-style` and `line-height`. Families include Inter, Gotham, BuilderSans and monospace.
- **Text** · `text-align`, `text-transform`, `text-decoration`, `text-decoration-line`, `text-overflow: ellipsis` and `white-space`
- **Lists** · `list-style` and `list-style-type`

### Color and effects

- `background`, `background-color` and `linear-gradient()` use native fills and `UIGradient`.
- `color`, `accent-color`, `opacity` and `visibility` control appearance.
- `border*`, uniform or per-corner `border-radius`, `outline*` and `box-shadow` support focus rings, nine-slice shadows and `inset` highlights.
- `object-fit` accepts `cover`, `contain` and `fill`.

### Motion and interaction

- **Input** · `cursor`, `pointer-events`
- **Transforms** · `transform` with `translate`, `scale` and `rotate`, or the individual properties
- **Motion and placement** · `transition*`, `animation*`, `@keyframes`, `@starting-style`, `position-area`

### Selectors

- **Elements** · tag, `.class`, `#id`, `[attr]`, `[attr=val]`
- **State** · `:hover`, `:active`, `:focus`, `:focus-visible`, `:disabled`, `:checked`, `:open`, `:popover-open`, `:invalid`, `:user-invalid`
- **Structure** · `:empty`, `:first-child`, `:last-child`, `:not()`, `:is()`, `:where()`, `:has()`
- **Pseudo-elements** · `::before`, `::after`, `::placeholder`, `::backdrop` and the `content` property for generated text
- **Rules** · `@layer`, `@media` and CSS nesting with `&`

## Interactive attributes

- **Actions** · `popover`, `popovertarget`, `popovertargetaction`, `command`, `commandfor`, `closedby`
- **Roles and state** · `role`, `aria-selected`, `aria-expanded`, `aria-checked`, `aria-current`, `aria-disabled`, `aria-invalid`, `aria-controls`
- **Appearance** · `data-variant`, `data-size`, `data-state`, `data-align`, `data-side`, `data-orientation`, `data-position`
- **Behavior** · `data-context-menu`, `data-tooltip-trigger`, `data-action`, `data-highlighted`, `data-selected`

## Built-in icons

These `IconRegistry` names use built-in glyphs and require no asset IDs.

- **Actions** · `check`, `x`, `close`, `plus`, `minus`, `search`, `menu`, `more-horizontal`, `more-vertical`, `copy`, `trash`, `edit`
- **Direction** · `chevron-down`, `chevron-up`, `chevron-left`, `chevron-right`, `chevrons-up-down`, `arrow-left`, `arrow-right`, `arrow-up`, `arrow-down`
- **Status** · `circle`, `dot`, `info`, `alert-circle`, `alert-triangle`, `loader`, `spinner`
- **Interface** · `star`, `heart`, `calendar`, `clock`, `settings`, `user`, `sun`, `moon`, `panel`, `sidebar`

## Known limits

- Avoid `backdrop-filter`, blur shaders, CSS `filter`, `clip-path`, `mask-image` and multi-stop gradients.
- Avoid `float` and complex `grid-template-areas`. Reserve `position: fixed` for popovers, dialogs and toasts.
- For images, use `rbxassetid://...` or `IconRegistry.registerAsset`. Arbitrary external HTTPS image URLs are outside the supported subset.
