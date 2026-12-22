# `@hula/cloud`

Local development compile server, hot-reload CDN, headless screenshot runner, and stdio MCP bridge for Hula projects. Designed for loopback workstation development only.

## Commands

Run from the repository root or inside `packages/cloud/`:

```sh
HULA_CLOUD_TOKEN=dev-secret bun packages/cloud/src/server.ts
bun packages/cloud/src/server.ts --insecure-local
bun test ./packages/cloud/cloud.test.ts --timeout 20000
```

## Security defaults

- Auth is fail-closed. `HULA_CLOUD_TOKEN` (or `opts.authToken`) is required unless `--insecure-local`, `HULA_CLOUD_INSECURE_LOCAL=1`, or `opts.insecureLocal` is explicitly set.
- CORS allows loopback origins (`localhost`, `127.0.0.1`, `[::1]`) plus any origins configured via `HULA_CLOUD_ALLOWED_ORIGINS` or `opts.allowedOrigins`.
- File API writes and deletes are confined to `src/**`, verify `realpath` on existing parent directories, and reject symlinks, `node_modules/`, and `include/`.
- API error responses return opaque `ERR_*` codes instead of raw exception messages.

## Layout

| Path | What it holds |
|---|---|
| [src/server.ts](src/server.ts) | Thin HTTP server entry point wiring fail-closed auth, CORS, and route handlers |
| [src/context.ts](src/context.ts) | `CloudContext`, `CloudApiError`, `safeProjectFile`, bounded caches/stores, bounded subprocess runner, and lock-serialized `compileProject` |
| [src/routes/cdn.ts](src/routes/cdn.ts) | Public Roblox endpoints: `/loader.luau`, `/p/:id/version`, `/p/:id/latest.luau`, `/p/:id/presence`, and `/p/:id/snapshot` |
| [src/routes/icons.ts](src/routes/icons.ts) | 9-slice shadow asset, inline SVG rasterizer, and timeout-bounded Iconify PNG proxy |
| [src/routes/projects.ts](src/routes/projects.ts) | Authenticated `/api/projects/*` CRUD, compile, screenshot, snapshot, and file routes |
| [src/routes/presence.ts](src/routes/presence.ts) | Authenticated `/api/projects/:id/presence` endpoints |
| [src/loader.ts](src/loader.ts) | Generates the Luau hot-reload loader script |
| [src/mcp.ts](src/mcp.ts) | Stdio JSON-RPC 2.0 MCP bridge forwarding `HULA_CLOUD_TOKEN` |
| [src/snapshot-runner.ts](src/snapshot-runner.ts) | Headless Roblox emulator + Chromium visual snapshot runner |
| [cloud.test.ts](cloud.test.ts) | End-to-end security, auth, symlink confinement, compile, and MCP test suite |

The [snapshot runner](src/snapshot-runner.ts) uses the [workspace emulator](../emulator/README.md). Project generation and bundle export use the [CLI workspace API](../cli/api.mjs).
