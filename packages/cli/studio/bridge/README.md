# Studio bridge

[preview.mjs](preview.mjs) creates a temporary Rojo project and closes its channels when development stops.

Edit mode references the original project. The Play harness replaces the client mapping and links the starter’s `out/shared/` folder into the temporary project so Rojo applies the CSS text rule. Shutdown removes the temporary project and link. The compiler owns the original output folder. Check for stylesheet `StringValue` objects in the Play place when changing this mapping.

| Channel | Purpose |
| --- | --- |
| [Agent requests](agent-bridge.mjs) | Coordinate one command and its reply. |
| [Presence](presence.mjs) | Send cursor selections to the preview. |
| [Reloads](reload.mjs) | Watch for changes and send reload signals. |

The watcher uses [source-index.mjs](source-index.mjs) for optional TSX locations. [plugin-file.mjs](plugin-file.mjs) checks or updates a local plugin only when a path is supplied.

Channels share [session file handling](../../dev/session-files.mjs) with compiler diagnostics. The agent holds its writer lock for one exchange. Cursor and reload updates release their locks after publishing.
