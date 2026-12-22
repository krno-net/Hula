# Working on this Hula app

Hula renders TSX and CSS as native Roblox UI. Read `hula.json`, `package.json` and `default.project.json` first. Edit source under `src/`. The compiler regenerates `out/` and `include/`. Check the [supported HTML and CSS](https://github.com/krno-net/Hula/blob/main/docs/WEB_PARITY_SPEC.md) before relying on browser behavior.

## Hot reload in Studio

Check the CLI version with `bun run hula --version`. The v0.2.1 release has preview and cursors only. Use v0.4.0 or newer for drag, key, text and UI reloads. Rebuild and replace the Studio plugin after upgrading. See the [upgrade instructions](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md#give-your-agent-the-project-guide) for earlier releases.

1. Use the project's package manager. These examples use Bun. Check for Node.js 20+, Rojo on PATH and Studio's Rojo plugin. For a fresh Bun project, run `bun install` with permission. Reuse an existing dev session when possible.
2. Check the preview entry. By default `src/client/App.tsx` exports a named `App`. Keep player access, the portal and the game provider in `main.client.tsx`. Edit mode has no local player. Use sample data for game state. See [older app migration](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#upgrade-an-existing-app) if the UI is still inside the LocalScript.
3. For a trusted project, enable `"studioPreview": true` in `hula.json` with the owner's agreement. Preserve existing entry and presence settings. Run `bun run hula studio-plugin` once per plugin version. Have the user move `HulaPreview.rbxm` into Studio's **Plugins Folder** and restart Studio.
4. Run `bun dev` from the app root. Restart after config changes. Wait for a clean compile, connect Rojo to the printed address and open **Plugins → Hula → Preview** in Edit mode. No Play session, Cloud server or `loadstring` is needed.
5. Check a visible change after saving. CSS under `src/shared/styles` updates separately. Client TSX edits remount the UI and reset state. Reopen the same screen before comparing. If stale, check the compiler, Rojo connection and Studio Output. With the reload-enabled CLI and plugin, shared module edits refresh the full UI. Use `bun run hula reload full` if needed.

## Dock input and reloads

Click inside the dock before trying a shortcut. Use Hula's input helpers and ignore processed keys while typing. Drag sliders and check that releasing or switching focus ends the drag. With the updated CLI, use `bun run hula reload client` to remount client modules or `bun run hula reload part hud` to reset a named `ReloadBoundary`. A part reset keeps sibling state and uses the currently loaded code.

Check the [Play reload limitations](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#reload-during-play) before enabling `studioPreview.play`. The development harness replaces normal client startup with the named App for a trusted test session. Leave it off for gameplay checks.

## Verify UI changes

- With local presence enabled, highlight an existing element by ID using `bun run hula cursor Reviewer welcome editing`. Replace `welcome` with a real target. Clear it with `bun run hula cursor Reviewer --clear`. A cursor only shows a selection.
- For live feedback, use the [Agent Update](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md) CLI and matching plugin. With explicit permission, set `"studioPreview": { "entry": "App", "agent": true }` (retain any custom entry), restart dev and reconnect. The user must click **Agent** in Preview and approve localhost access. Capture needs separate permission. Use test data. Visible text can be shared and input can trigger real callbacks.
- Run `bun run hula agent inspect` and `bun run hula agent audit` from a second terminal. Use `bun run hula agent screenshot` before and after the edit. Open both PNGs and check alignment, contrast, overflow and text fit at normal and narrow widths. Each image shows a viewport mirror. If capture is unavailable, `bun run hula agent snapshot` saves layout only.
- Use `bun run hula agent compare` for the last two saved layouts. For approved interactions, use `hover x y`, `click x y` or `scroll x y steps` after `bun run hula agent`. Use `drag x y toX toY` for a slider, `key Return` for a single key and `text "sample"` for a focused editable field. Use only non-sensitive test data. Use dock coordinates from inspection and verify the resulting state. Test long labels, empty, loading and error states where relevant. Close Agent when done. MCP clients can run `bun run hula agent mcp` over stdio in this directory.
- Run `bun run build` for a place build. Report what compiled, what ran and what you saw. If Studio is unavailable, identify the missing check and request a screenshot for visual review. Verify gameplay separately in Play.
