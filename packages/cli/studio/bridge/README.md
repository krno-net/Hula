# Studio bridge

[preview.mjs](preview.mjs) creates a temporary Rojo project and closes its channels when development stops.

Edit mode references the original project. With `studioPreview.play`, [live.mjs](live.mjs) points each compiled folder at a converted copy inside the temporary project and adds the [live runtime](../live/README.md). [live-source.mjs](live-source.mjs) does the conversion as pure text. Rojo applies its sync and ignore rules only below the serving project, so the copies include CSS and other paths go through a link to the real project. Shutdown removes the link, then the temporary project. The compiler owns the original output folder.

| Channel | Purpose |
| --- | --- |
| [Agent requests](agent-bridge.mjs) | Coordinate one command and its reply. |
| [Presence](presence.mjs) | Send cursor selections to the preview. |
| [Reloads](reload.mjs) | Watch for changes and send reload signals. |

The watcher uses [source-index.mjs](source-index.mjs) for optional TSX locations. [plugin-file.mjs](plugin-file.mjs) checks or updates a local plugin only when a path is supplied.

Channels share [session file handling](../../dev/session-files.mjs) with compiler diagnostics. The agent holds its writer lock for one exchange. Cursor and reload updates release their locks after publishing.
