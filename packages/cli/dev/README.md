# Development sessions

- [session.mjs](session.mjs) owns the project lock, stop request, status and stale file recovery.
- [processes.mjs](processes.mjs) tracks only children started by this CLI process and handles shutdown signals.
- [server.mjs](server.mjs) selects the port and runs the compiler and Rojo alongside the optional Studio preview.
- [diagnostics.mjs](diagnostics.mjs) collects bounded compiler messages and removes its file on close.

Use the [session commands](https://github.com/krno-net/Hula/blob/main/docs/DEVTOOLS.md#manage-a-running-project) to inspect or stop the current project.
