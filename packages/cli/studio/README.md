# Studio preview

Preview the same `App` that runs in the game in a resizable Studio dock. This feature is opt-in for Hula apps using the starter Rojo layout. It uses standard Rojo and native ModuleScripts. Leave `LoadStringEnabled` off.

> [!WARNING]
> Only open Preview for projects and dependencies you trust. Studio executes the synced component and its imports in plugin context. Avoid game mutations and network calls in preview components.

## First use

The v0.5.0 plugin tracks mouse releases by button. Leaving the preview cancels a drag, including when a device preset extends beyond the dock.

1. From an app using this CLI, run `bun run hula studio-plugin`. It builds `HulaPreview.rbxm` with Rojo and refuses to replace an existing file.
2. Open Studio’s **Plugins Folder**, move the file there and restart Studio. Rebuild and replace it when the plugin source changes.
3. In the app’s `hula.json`, set `studioPreview` to `true`. Keep your other settings.
4. Run `bun dev`. Connect the Rojo plugin to the server it prints. In Edit mode, click **Plugins → Hula → Preview**. Check Studio’s Output if loading fails.

### Check a change

- **Client** · Edit `src/client/App.tsx`. Client modules remount and ordinary React state resets.
- **CSS** · Save a rule under `src/shared/styles`. CSS updates independently.
- **Shared code** · A shared module edit refreshes the runtime. Use **Reload** or `bun run hula reload full` for a fresh UI session.

Close the dock to unmount. Use [the stop command](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#stop-and-restart) before switching projects.

## Studio DevTools

Use the [DevTools guide](https://github.com/krno-net/Hula/blob/main/docs/DEVTOOLS.md) to inspect an element and compare [text fit](https://github.com/krno-net/Hula/blob/main/docs/TYPOGRAPHY.md) across device sizes.

- [DevTools.luau](plugin/DevTools.luau) manages selection, viewport sizes, temporary CSS and error display.
- [source-index.mjs](bridge/source-index.mjs) sends TSX location hints. [plugin-file.mjs](bridge/plugin-file.mjs) checks or updates a local plugin on request.
- [agent-flows.mjs](agent/agent-flows.mjs) records approved interactions. [watch.mjs](agent/watch.mjs) compares layouts after local changes.

## Existing apps

Follow the [migration guide for v0.1.1 and v0.2.0](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#upgrade-an-existing-app) to upgrade the packages. Check `bun run hula --version` for v0.4.0 or newer before using the latest input and reload controls. Replace older plugins after upgrading. Add target IDs to older components before using the example cursors.

Move the UI function and its imports into `src/client/App.tsx` and export it as `export function App()`. Import it with `import { App } from "./App"` in `main.client.tsx`. Keep the player lookup, ScreenGui, portal and provider there. The dock supplies a dark HulaProvider with global zoom shortcuts disabled. The component and its imports must work without a local player.

For another entry, use an object instead of `true`. This example previews the named `App` export in `src/client/screens/Home.tsx`.

```json
{
  "mode": "app",
  "styles": "shared/styles",
  "studioPreview": { "entry": "screens/Home", "presence": true }
}
```

## Input and reloads

[Input.luau](plugin/Input.luau) forwards dock-local events, keyboard state, pointer position and TextBox focus. [reload.mjs](bridge/reload.mjs) prepares isolated, temporary ModuleScripts and forwards change signals through Rojo. [Reload.luau](plugin/Reload.luau) owns the mounted tree and its module cache. [Live.luau](plugin/Live.luau) carries changes into a playtest, where the [live runtime](live/README.md) replaces the code. See [setup, commands and limitations](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#reload-the-ui).

## Show a selection

In another terminal in the app directory, a person or agent can send a target matching an element’s `id`, `data-component` or `data-hula-id`.

```sh
bun run hula cursor Lead welcome editing
bun run hula cursor Lead action looking
bun run hula cursor Lead --clear
```

Local cursors expire after 20 seconds. Resend to keep a selection visible. The states are `looking`, `editing`, `loading`, `done` and `idle`. The plugin displays up to 16 agents. It receives explicit selections only. Anyone connected to the same place may see the synced data.

- `presence: true` uses the local CLI. This is the default when preview is enabled.
- `presence: false` disables the feed.
- `"presence": "my-project"` relays that project’s existing Hula Cloud cursors from the local server on port 4180. Use its MCP `set_cursor` and `clear_cursor` tools. Only the CLI reads the loopback presence endpoint.

## Agent Update

From the app folder, run `bun run hula agent setup` with the updated CLI to add [hot reload and review instructions](../scaffold/guide-app.md) for coding agents. Use `--print` to read them without writing files. Setup leaves the Studio connection unchanged.

Set `"agent": true` inside the `studioPreview` object, rebuild the plugin, restart Studio and open Preview. Click **Agent** to allow local inspection, screenshots and test input until the dock closes. Only enable access for trusted projects and tools. See the [Agent Update guide](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md).

### Follow an inspection request

1. [agent.mjs](agent/agent.mjs) routes CLI commands. [evidence.mjs](agent/evidence.mjs) manages saved layouts and screenshots. [agent-mcp.mjs](agent/agent-mcp.mjs) exposes them over stdio.
2. [agent-bridge.mjs](bridge/agent-bridge.mjs) sends one request through Rojo and localhost to [Agent.luau](plugin/Agent.luau).
3. [Inspect.luau](plugin/Inspect.luau) reads the dock tree. [Capture.luau](plugin/Capture.luau) checks the mirrored viewport region.
4. [agent-image.mjs](agent/agent-image.mjs) encodes PNGs. [agent-report.mjs](agent/agent-report.mjs) validates, audits and compares layouts.

### Studio protocol

[protocol.json](protocol.json) defines the agent commands. Rojo builds it into the plugin as the `Protocol` ModuleScript. [protocol.mjs](protocol.mjs) reads the same file relative to the installed CLI and shares field validation with MCP. Each action needs a matching handler in its declared location. Run `pnpm check:studio` in the Hula checkout to verify the Rojo mapping. Rebuild and replace the plugin after changing the protocol.

- `actions` maps each Studio command to its required fields in CLI argument order. The bridge adds a ticket. `localActions` lists commands handled by the CLI. Studio accepts only `actions`.
- `keys` lists allowed KeyCode names. `devices` sets audit order and the allowed preview settings. `presets` gives fixed widths and heights in pixels. The fit setting follows the dock.
- `recordModes` and `recordable` control recording. Keep text out of recordings.
- `limits` bounds input, capture, inspection, preview data and recording. Coordinates start at zero and end below `maxDimension`. Text must fit `maxTextBytes` in UTF-8 and leave room for JSON escaping and the ticket within `maxCommandBytes`.

## How it works

The [Studio runtime](plugin/README.md), [Node bridge](bridge/README.md), [live runtime](live/README.md) and [agent commands](agent/README.md) have separate owners.

The temporary module tree includes client and shared Luau modules and ordinary JSON imports. When a client sync fails after a shared edit, the next successful sync still requests a full reload.

[preview.mjs](bridge/preview.mjs) references the existing `default.project.json` from a temporary Rojo project. It needs one unmapped service, either ServerStorage or ServerScriptService, for a non-archivable HulaPreview folder. [presence.mjs](bridge/presence.mjs) supplies the optional JSON StringValue.

The normal build and export use the original project. The dock does not insert a permanent GUI into StarterGui.

[plugin.project.json](plugin.project.json) builds [plugin.server.luau](plugin/plugin.server.luau) and [Presence.luau](plugin/Presence.luau). Run `luau packages/cli/studio.test.luau` from the checkout to check snapshot validation. `pnpm check:studio` also runs [studio-live.test.luau](../studio-live.test.luau), which checks how saves reach a playtest.

To verify in Studio, edit a label, change its CSS, move and clear a cursor, then close and reopen the dock. Check that only one preview is active and that Play still mounts the game UI.
