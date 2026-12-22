# Agent Update

Use the CLI or MCP to review the UI running in Hula Preview. You can measure a button, click it and see whether the next screen fits. The original Agent tools require v0.3.0. For drag, key, text and UI reloads, [upgrade the CLI, core and Studio plugin](STUDIO_PREVIEW.md#upgrade-an-existing-app) to v0.4.0 or newer.

> [!WARNING]
> Only enable Agent for trusted projects and tools. Local clients can see visible labels, inspect the preview and trigger real app callbacks. Anyone sharing the Rojo session may see the request signal. Keep private data out of the preview and use test data for actions that change game state.

## Give your agent the project guide

The Bun initializer and `hula init` add `AGENTS.md` to new projects. The [app guide](../packages/cli/guide-app.md) covers Rojo, hot reload and visual checks. The [module guide](../packages/cli/guide-module.md) covers exports and testing in a host app. Agents that read this file get the instructions when they open the project. For other tools, attach the guide as project context.

For an existing Bun project pinned to an earlier release, run `bun run update:hula --to v0.4.0` from the folder containing `hula.json` and `package.json`. This updates the CLI and core together and installs the new packages. Then choose the setup command for your project.

| CLI available | Command |
|---|---|
| Project using v0.3.0 or newer, or linked to the updated CLI | `bun run hula agent setup` |
| Older project alongside this source checkout | `bun run ../Hula/packages/cli/hula.mjs agent setup` |

Setup works offline and leaves source, dependencies, preview settings and existing instructions untouched. Add `--print` to review the full text or merge relevant steps into your own instructions. Open a new agent session or ask the current agent to read the file. Installing the guide grants no access to Studio.

## Connect the preview

1. Start with an [app that supports Studio preview](STUDIO_PREVIEW.md). For a linked app, build the checkout's core with `pnpm --dir packages/core build`. From the app, run `bun run hula studio-plugin`. Move the new `HulaPreview.rbxm` to Studio's local Plugins Folder, replacing the older copy, and restart Studio.
2. Keep your existing `hula.json` settings and change `studioPreview` to an object. Leave `LoadStringEnabled` off.

```json
{
  "mode": "app",
  "styles": "shared/styles",
  "studioPreview": { "entry": "App", "agent": true }
}
```

3. Run `bun dev`. Connect Rojo, open **Plugins → Hula → Preview** in Edit mode and click **Agent**. Approve the plugin's localhost HTTP request when Studio asks. Screenshot permission is separate.
4. From another terminal in the app, run `bun run hula agent inspect`. Check the reported size and visible text against the dock. Toggle **Agent** off or close the dock to stop sharing. Restart `bun dev` with `agent` disabled to remove the request channel.

For an existing app pinned to v0.2.1 next to a Hula checkout, substitute `bun run ../Hula/packages/cli/hula.mjs` for `bun run hula` throughout and run `bun run ../Hula/packages/cli/hula.mjs dev` instead of `bun dev`. The app's installed dependencies must already be available. The older core can report geometry and text but lacks the new target lookup.

## Check hot reload

Keep the dev server running. Save a visible change to a label in `src/client/App.tsx` and wait for a clean compile. Check that the label changed in Preview or in a fresh `agent inspect` result. Client edits reset UI state. Return to the same screen and change an existing CSS rule under `src/shared/styles`. Verify the style changed in the dock. For stale output, [choose a reload scope](STUDIO_PREVIEW.md#reload-the-ui) and confirm that the new state appears. A CLI reload request alone does not confirm that Studio received it. Use a separate Play session for player-dependent behavior.

## Review an edit

1. Open a representative state and run `bun run hula agent screenshot`. **Open the PNG** at the returned path. Check spacing, hierarchy, readability and alignment.
2. Use `bun run hula agent inspect` to find the control's bounds. Measure from the top left of the dock. For a button at (100, 80) with size 120 × 40, its center is (160, 100).
3. Exercise the control. Check the returned layout to confirm the expected state change. For transitions or delayed loading, inspect again after the UI settles.
4. Run `bun run hula agent audit`. Review the findings against the image. Fix the source, let Rojo sync and return to the same viewport and state.
5. Take a second screenshot and run `bun run hula agent compare`. Review both images and the changed layout fields. Repeat with a narrow dock and long labels. Check empty, loading and error states where applicable.

```sh
bun run hula agent hover 160 100
bun run hula agent click 160 100
bun run hula agent scroll 160 100 -2
bun run hula agent drag 100 80 220 80
bun run hula agent key Return
bun run hula agent text "Example"
```

The last three commands require v0.4.0 or newer. Use a real slider's bounds for a drag. Focus an editable preview text box before sending text. Use single-line test data only, up to 80 UTF-8 bytes. Avoid secrets because shell history and tool logs can retain commands. Supported single keys include A through Z, Tab, Return, Escape, Space, Backspace, Delete, arrows, Home, End, PageUp and PageDown. Test modifier shortcuts manually in the focused dock.

These example coordinates are in pixels. Use the actual dock bounds from your app. Wheel steps range from -10 to 10, excluding zero. Negative steps scroll down. Input uses [VirtualInput](https://create.roblox.com/docs/reference/engine/classes/VirtualInput) targeted at the dock. A successful input request means Studio accepted the input. Verify the effect separately.

## Connect an MCP client

Start a stdio server with the app directory as its working directory. Set the executable to `bun` and the arguments to `["run", "hula", "agent", "mcp"]` for a linked app. An agent with shell access can also use the commands directly. No Hula Cloud server is needed.

| Tool | Result |
|---|---|
| `studio_inspect` | Dock dimensions, visible nodes, target keys when available, bounds, fonts, colors and text fit |
| `studio_audit` | Text fit failures and potential clipping, overlap, small type or low contrast |
| `studio_snapshot` | Save a layout without requesting pixels |
| `studio_screenshot` | Return an inline PNG and save the image and layout |
| `studio_compare` | Compare the last two saved layouts and report paths to available images |
| `studio_hover`, `studio_click` | Send integer `x` and `y`, then read the updated dock |
| `studio_scroll` | Send integer `x`, `y` and `wheel`, then read the updated dock |
| `studio_drag` | Drag from `x`, `y` to `toX`, `toY` inside the dock |
| `studio_key` | Send one allowed `key` and release it |
| `studio_text` | Enter plain `text` in the focused editable preview field |

## Hula Cloud hot reload

Use the [local Hula Cloud server](../packages/cloud/README.md) only for a project that already uses its loader in a trusted, compatible runtime. The [loader](../packages/cloud/src/loader.ts) polls HTTP for builds and presence and uses `loadstring` to run a new bundle. It needs no WebSocket connection. For a project where `loadstring` is unavailable, use the Studio workflow above.

From the Hula checkout, run `bun run cloud` and configure the MCP client to launch `bun run cloud:mcp` there. Both processes need the same securely supplied `HULA_CLOUD_TOKEN`. Keep the server on loopback. Compiled bundles on the CDN are public to anyone who can reach those routes.

| [Cloud MCP tools](../packages/cloud/src/mcp.ts) | When to use them |
|---|---|
| `list_projects`, `list_files`, `read_file` | Identify the intended project and inspect its source. |
| `create_project`, `write_file`, `compile_project` | With permission, create or change a project and publish its build to the local CDN. Check whether a write also compiles. |
| `get_loader_script` | Retrieve the project loader for an authorized development runtime. |
| `set_cursor`, `clear_cursor` | Show a selection and clear your own agent ID. |
| `inspect_live_ui` | Check the latest layout reported by the running loader. Verify it belongs to the current build. |
| `screenshot_project` | Review a Chromium emulator image. Only the Studio tools above inspect the open dock. |

## Understand the evidence

- **Layout** comes directly from visible GuiObjects under the preview host. TextBox values are omitted. Reports stop at 600 nodes, 2,500 visited instances or 40 levels. Labels are shortened to 160 characters. A truncated report is incomplete.
- **Images** use [StudioCaptureService](https://create.roblox.com/docs/reference/engine/classes/StudioCaptureService), which captures the viewport. The plugin briefly mirrors the UI over an opaque background there and blanks TextBox values. It verifies a colored border and removes it before sending pixels. Animation, input, fonts and transparent backgrounds can differ from the live dock. A failed boundary check produces no new image.
- **Audits** are hints. Overlapping sibling labels can be intentional. Contrast estimates use a label's own opaque background. Scrolling and layered backgrounds can hide problems. Inspect the actual output.
- **Comparison** uses target names where available and tree order otherwise. Stable unique IDs make comparisons more reliable. It reports layout changes, not a pixel diff. Evidence rotates between `current` and `previous` under `node_modules/.cache/hula/evidence`. Files persist after the preview closes. A layout-only snapshot uses one slot.
- **Transport** uses a temporary Rojo StringValue and one loopback listener per command. Only one request runs at a time. A request expires after 20 seconds. The Studio plugin accepts no command to execute arbitrary code.

## Troubleshooting

| Symptom | Check |
|---|---|
| Agent is absent or disabled | Rebuild and replace the plugin. Verify the updated CLI started the server with `studioPreview.agent` enabled, reconnect Rojo and reopen Preview. |
| No reply | Verify the dock is loaded, Agent is enabled and Studio permits localhost HTTP. Retry after Studio permission dialogs close. |
| Capture unavailable | Check Studio's screenshot permission. Keep the dock smaller than the viewport with four pixels to spare on each axis and at most two million pixels. Use `agent snapshot` for layout-only evidence. |
| Input rejected | Check Studio support for widget-targeted VirtualInput and the latest dock coordinates. The plugin never falls back to desktop input. |
| Busy after a crash | Stop the old command and dev server. Remove only the stale `agent-request.txt` and empty `agent-request.txt.lock` directory under `node_modules/.cache/hula` before restarting. |
