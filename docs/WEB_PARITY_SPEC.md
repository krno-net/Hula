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
- Use `flex`, `flex-*` with reversed rows and columns, `order`, `justify-content`, `align-items`, `align-self`, `place-items`, `place-content`, `gap`, `row-gap` and `column-gap` for alignment and spacing.
- `grid-template-columns` reads fixed lengths such as `repeat(8, 88px)` and fractional weights from the maximum in `minmax()`. Equal tracks wrap into rows. The current source limits expansion to 1,024 tracks, including `repeat()`.
- Size boxes with `width`, `height`, `min-*`, `max-*` and `aspect-ratio`. A border is drawn inside the box and takes no layout space.
- Position boxes with `top`, `right`, `bottom`, `left`, `margin*`, `padding*`, `inset*`, `overflow*` and `z-index`. Use `margin: 0 auto` to center or `margin-left: auto` to push an item right. Negative margins work on absolute boxes.
- An absolute box draws above its siblings. It goes behind them with a negative `z-index`, or when a `relative` sibling has a higher one.

### Typography

See [Typography in Hula](TYPOGRAPHY.md) for a type scale, a wrapping example and a single-line label.

- **Font** · `font` shorthand, `font-family`, `font-size`, `font-weight`, `font-style` and `line-height`. The [font list](../packages/cli/lab/guide/css.md#pick-from-these-names) names the Roblox families. Inter, Gotham and `monospace` work too.
- **Text** · `text-align`, `text-transform`, `text-decoration`, `text-decoration-line`, `text-overflow: ellipsis` and `white-space`
- **Lists** · `list-style` and `list-style-type`

### Color and effects

- `background`, `background-color` and `linear-gradient()` use native fills and `UIGradient`. A gradient can have several stops, in percent, pixels or `calc()`. Slanted ones reach the corners as they do in a browser, which needs Roblox's `UIGradient.Scale`.
- `color`, `accent-color`, `opacity` and `visibility` control appearance. `visibility: hidden` keeps the element's place.
- `border*`, uniform or per-corner `border-radius`, `outline*` and `box-shadow` support focus rings, shadows and `inset` highlights. `text-shadow` shades text where Roblox has `UIShadow`.
- `object-fit` accepts `cover`, `contain` and `fill`.

### Motion and interaction

- **Input** · `cursor`, `pointer-events`
- **Transforms** · `transform` with `translate`, `scale` and `rotate`, or the individual properties
- **Motion and placement** · `transition*`, `animation*`, `@keyframes`, `@starting-style`, `position-area`

### Selectors

- **Elements** · tag, `.class`, `#id`, `[attr]`, `[attr=val]`
- **State** · `:hover`, `:active`, `:focus`, `:focus-visible`, `:focus-within`, `:disabled`, `:enabled`, `:checked`, `:indeterminate`, `:placeholder-shown`, `:read-only`, `:read-write`, `:open`, `:popover-open`, `:invalid`, `:user-invalid`
- **Structure** · `:empty`, `:first-child`, `:last-child`, `:nth-child()`, `:nth-last-child()`, `:only-child`, `:root`, `:not()`, `:is()`, `:where()`, `:has()`
- **Pseudo-elements** · `::before`, `::after`, `::placeholder`, `::backdrop` and the `content` property for generated text
- **Rules** · `@layer`, `@media` and CSS nesting with `&`

## Interactive attributes

- **Actions** · `popover`, `popovertarget`, `popovertargetaction`, `command`, `commandfor`, `closedby`
- **Roles and state** · `role`, `aria-selected`, `aria-expanded`, `aria-checked`, `aria-current`, `aria-disabled`, `aria-invalid`, `aria-controls`
- **Any `data-*`** · matches attribute selectors. `true` is `"true"`, and `false` leaves the attribute out.
- **Appearance** · `data-variant`, `data-size`, `data-state`, `data-align`, `data-side`, `data-orientation`, `data-position`
- **Behavior** · `data-context-menu`, `data-tooltip-trigger`, `data-action`, `data-highlighted`, `data-selected`

## Built-in icons

Hula draws these icons from lines in the text color. They need no asset IDs and stay sharp at any size. Without a CSS size, an icon is as tall as the text around it. The [name list](../packages/cli/lab/guide/css.md#pick-from-these-names) covers actions, arrows, status, media and common game items such as `backpack`, `trophy` and `gift`.

Use `IconRegistry.registerGlyph` or `registerAsset` to replace one. An unknown name shows a diamond.

## Known limits

- `top`, `right`, `bottom` and `left` on a `position: relative` box take lengths. A percentage does nothing there.
- `scale` grows from the center on dialogs and on absolute boxes with a width and height. Other elements grow from the top left.
- `opacity` on a box more than 900 px wide or tall fades only its own fill.
- Avoid `backdrop-filter`, blur shaders, CSS `filter`, `clip-path`, `mask-image` and radial or conic gradients.
- Avoid `float` and complex `grid-template-areas`. Reserve `position: fixed` for popovers, dialogs and toasts.
- For images, use `rbxassetid://...` or `IconRegistry.registerAsset`. Arbitrary external HTTPS image URLs are outside the supported subset.
