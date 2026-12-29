# `@hula/cloud`

Compile a project, serve local builds, take headless snapshots or connect an MCP client. Keep the server on loopback for local development.

## Commands

Run these commands from the **repository root**. Use Bun and build the workspace first. The compiler uses the starter’s `rbxtsc` binary and include files. Screenshots also need Chromium.

### Start the server

Supply `HULA_CLOUD_TOKEN` or `HULA_CLOUD_TOKEN_FILE` through your environment. Choose only one. Keep credentials out of source files and command history.

```sh
bun run cloud
```

The default address is `http://127.0.0.1:4180`. For an isolated, unauthenticated loopback session only, the alternative command is `bun packages/cloud/src/server.ts --insecure-local`.

### Connect MCP

Configure the client to run `bun run cloud:mcp` from the same directory. The [stdio bridge](src/mcp.ts) reads `HULA_CLOUD_TOKEN` directly. If the server reads a file, supply the matching token to the bridge through its environment. Set `HULA_CLOUD_URL` when the server address differs from the default.

### Run the tests

```sh
bun test ./packages/cloud/cloud.test.ts --timeout 20000
```

## Security defaults

### Authentication and origins

- The server requires a token by default. A token file must be a regular file no larger than 4 KiB. Programmatic callers can supply `opts.authToken`.
- Only use `--insecure-local`, `HULA_CLOUD_INSECURE_LOCAL=1` or `opts.insecureLocal` for isolated loopback use.
- CORS allows `localhost`, `127.0.0.1`, `[::1]` and origins listed in `HULA_CLOUD_ALLOWED_ORIGINS` or `opts.allowedOrigins`.

### Reverse proxy

For a trusted local reverse proxy, `HULA_CLOUD_PUBLIC_URL` sets the exact HTTPS origin used in loader links. This requires authentication, a loopback listener, a matching `Host` and a final `X-Forwarded-Proto` value of `https`. Browser origins must be explicitly allowed.

> [!WARNING]
> CDN routes remain public. Anyone who can reach those routes can read the exposed assets. Use a separate data directory for projects intended for sharing.

### Project files

Writes and deletes stay inside `src/**`. The file interface checks existing parent directories with `realpath` and rejects symlinks, `node_modules/` and `include/`. Errors return opaque `ERR_*` codes to clients.

## Layout

| Module | Responsibility |
|---|---|
| [Server](src/server.ts) | Authentication, CORS and request routing |
| [Context](src/context.ts) | Project paths, caches, process limits and compilation locks |
| [Public assets](src/routes/cdn.ts) | Public loader, versions, bundles, presence and snapshots |
| [Icons](src/routes/icons.ts) | 9-slice shadow asset, inline SVG rasterizer, and timeout-bounded Iconify PNG proxy |
| [Projects](src/routes/projects.ts) | Authenticated project, build, image and file operations |
| [Presence](src/routes/presence.ts) | Authenticated project cursor updates |
| [Loader](src/loader.ts) | Generates the Luau hot-reload loader script |
| [MCP](src/mcp.ts) | Stdio JSON-RPC 2.0 MCP bridge forwarding `HULA_CLOUD_TOKEN` |
| [Screenshots](src/snapshot-runner.ts) | Headless Roblox emulator + Chromium visual snapshot runner |
| [Tests](cloud.test.ts) | End-to-end security, auth, symlink confinement, compile, and MCP test suite |

The [snapshot runner](src/snapshot-runner.ts) uses the [workspace emulator](../emulator/README.md). Project generation and bundle export use the [CLI workspace API](../cli/api.mjs).
