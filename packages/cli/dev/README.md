# Development sessions

Use the [session commands](https://github.com/krno-net/Hula/blob/main/docs/DEVTOOLS.md#manage-a-running-project) to inspect or stop the current project.

## Trace a session

1. [session.mjs](session.mjs) tracks the project lock, status, stop requests and stale file recovery.
2. [server.mjs](server.mjs) selects the port and runs the compiler, Rojo and optional Studio preview.
3. [diagnostics.mjs](diagnostics.mjs) collects bounded compiler messages and removes its file on close.
4. [processes.mjs](processes.mjs) handles shutdown signals. It tracks only children started by this CLI process.

## Recover a writer

[session-files.mjs](session-files.mjs) checks the project cache path and coordinates one writer per signal. Each update writes a private staging file and publishes it by rename. Only a stopped writer’s known files qualify for automatic recovery. See [stop and restart](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#stop-and-restart) for legacy locks.
