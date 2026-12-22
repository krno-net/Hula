# Cloud routes

The [server](../server.ts) routes each request. Shared stores and process limits belong to [context.ts](../context.ts).

| Module | Request |
| --- | --- |
| [projects.ts](projects.ts) | Manage projects, edit files, compile and capture snapshots. |
| [presence.ts](presence.ts) | Update or clear project cursors. |
| [icons.ts](icons.ts) | Render icons and serve the shadow asset. |
| [cdn.ts](cdn.ts) | Serve public Roblox loader and project endpoints. |

See the [server’s security defaults](../../README.md#security-defaults) before sharing any build.
