# Cloud server

[server.ts](server.ts) starts the loopback listener. It validates the public HTTPS origin before routing requests in reverse proxy mode. [context.ts](context.ts) owns shared server state. See the [package guide](../README.md) for the routes and configuration.

## Requests and snapshots

The [route map](routes/README.md) separates project operations from public assets. All handlers share the same context.

[snapshot-runner.ts](snapshot-runner.ts) loads the [emulator](../../emulator/README.md) through its public entry point. Each snapshot uses one session. The app and runner share the same PlayerGui and StarterGui trees.
