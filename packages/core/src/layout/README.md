# Layout

These modules translate [computed CSS](../css/README.md) into Roblox GUI values. They depend on CSS and Roblox value types. The [HTML renderer](../html/README.md) owns React hooks and service access.

## Calculations

| File | Responsibility |
|---|---|
| [layout.ts](layout.ts) | Native text, sizing, flex, grid, placement and paint |
| [fonts.ts](fonts.ts) | Roblox font families by CSS name |
| [transform.ts](transform.ts) | Combine transform functions with individual translate, scale and rotate properties |
| [corners.ts](corners.ts) | Resolve per-corner radii and the shared radius used for clipping |
| [grid.ts](grid.ts) | Expand bounded repeat lists, read fixed lengths, extract fractional weights from minmax and identify equal tracks |

## Trace a text style

In [layout.ts](layout.ts), `textProps` resolves the font face, size and line height. `textPaint` supplies color and transparency so [transitions](../html/motion.ts) can update paint independently.

- `labelProps` uses the available width to decide wrapping and truncation for standalone labels and loose text runs.
- `selectTextProps` keeps menu labels on one line. `selectGlyphProps` sizes and aligns the indicator.

See [Typography in Hula](../../../../docs/TYPOGRAPHY.md) for examples.
