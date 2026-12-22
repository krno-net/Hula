# Layout

These modules translate [computed CSS](../css/README.md) into Roblox GUI values. They depend on CSS and Roblox value types. The [HTML renderer](../html/README.md) owns React hooks and service access.

| File | Responsibility |
|---|---|
| [layout.ts](layout.ts) | Typography, sizing, flex and grid layout, borders, host selection, placement and paint |
| [transform.ts](transform.ts) | Combine transform functions with individual translate, scale and rotate properties |
| [corners.ts](corners.ts) | Resolve per-corner radii and the shared radius used for clipping |
| [grid.ts](grid.ts) | Parse grid columns and determine whether tracks can wrap uniformly |
