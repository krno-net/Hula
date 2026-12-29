# Example pages

[Components.tsx](Components.tsx) exports the gallery demos shared by the [docs catalog](../docs/catalog.ts). Keep each registry name unique. The gallery and the Studio fixture share the [same sidebar example](../SidebarDemo.tsx).

[Site.tsx](Site.tsx) switches between [Components](Components.tsx), the [stress test](StressTest.tsx) and the [browser](Browser.tsx). Use [Library.tsx](../Library.tsx) to share standalone component examples with the Studio fixture picker. Keep gameplay services in the game entry or site.
