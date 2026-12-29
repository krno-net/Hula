# Agent Update

Agents can check their work in two places. The [agent lab](#see-your-work-in-the-agent-lab) runs your project without Studio and shows screens and motion while you build. The Studio tools review the UI running in Hula Preview. You can measure a button, click it and see whether the next screen fits. The original Agent tools require v0.3.0. For drag, key, text and UI reloads, [upgrade the CLI, core and Studio plugin](STUDIO_PREVIEW.md#upgrade-an-existing-app) to v0.4.0 or newer.

> [!WARNING]
> Only enable Agent for trusted projects and tools. Local clients can see visible labels, inspect the preview and trigger real app callbacks. Anyone sharing the Rojo session may see the request signal. Keep private data out of the preview and use test data for actions that change game state.

## Give your agent the project guide

The Bun initializer and `hula init` add `AGENTS.md` to new projects. Agents that read this file get the instructions when they open the project. For other tools, attach the guide as project context.

- The [app guide](../packages/cli/scaffold/guide-app.md) covers Rojo, hot reload and visual checks.
- The [module guide](../packages/cli/scaffold/guide-module.md) covers exports and testing in a host app.

For an existing Bun project pinned to an earlier release, run `bun run update:hula --to v0.7.0` from the folder containing `hula.json` and `package.json`. This updates the CLI and core together and installs the new packages. Then choose the setup command for your project.

- **Project CLI v0.3.0 or newer, or a linked CLI** · Run `bun run hula agent setup`.
- **Older project beside the Hula checkout** · Run `bun run ../Hula/packages/cli/hula.mjs agent setup`.

Setup works offline and leaves source, dependencies, preview settings and existing instructions untouched. Add `--print` to review the full text or merge relevant steps into your own instructions. Open a new agent session or ask the current agent to read the file. Installing the guide grants no access to Studio.

## See your work in the agent lab

The lab requires v0.6.0 or newer. It opens your project in an emulator, uses it like a player and returns a picture with measurements. It needs no Studio, plugin, Rojo session or permission dialog. Run it from the folder containing `hula.json`.

```sh
bun run hula lab open                                  # First screen, findings and ignored CSS
bun run hula lab act --do "click #open; type Fern"     # Use the UI and see the result
bun run hula lab film --do "click #open" --ms 600      # Watch the motion
bun run hula lab check                                 # Check phone, tablet and desktop sizes
bun run hula lab guide motion                          # Read design, pixels, motion or css
```

### Test an animation

`film` advances the clock by exact steps, so the same edit always gives the same film. It returns labelled frames and the measured path of everything that moved. For each value you see the start, end, duration and curve.

It also reports faults that are hard to see in a still image.

- Something appears or leaves without a transition, or jumps in the middle of one.
- An exit takes longer than the entrance, or an interface move feels slow.
- An element ends between two pixels, where text turns soft.
- A loop never stops.
- An element fades and returns because it was rebuilt.

Use `--before "click #open"` to reach a state without filming it. Use `--reduced-motion` to check the version for players who turn motion off.

### Know what the lab proves

The lab runs your TSX and CSS through Hula’s own engine. Only Studio shows Roblox’s frame rate, final letter shapes, 3D content and server code. Finish in Studio with the steps below. See the [lab reference](../packages/cli/lab/README.md) for browser, font and image settings.

> [!WARNING]
> The lab runs the project’s client code on your computer. Open only projects you trust.

## Connect the preview

1. Start with an [app that supports Studio preview](STUDIO_PREVIEW.md). For a linked app, build the checkout’s core with `pnpm --dir packages/core build`. From the app, run `bun run hula studio-plugin`. Move the new `HulaPreview.rbxm` to Studio’s local Plugins Folder, replacing the older copy, and restart Studio.
2. Keep your existing `hula.json` settings and change `studioPreview` to an object. Leave `LoadStringEnabled` off.

```json
{
  "mode": "app",
  "styles": "shared/styles",
  "studioPreview": { "entry": "App", "agent": true }
}
```

3. Run `bun dev`. Connect Rojo, open **Plugins → Hula → Preview** in Edit mode and click **Agent**. Approve the plugin’s localhost HTTP request when Studio asks. Screenshot permission is separate.
4. From another terminal in the app, run `bun run hula agent inspect`. Check the reported size and visible text against the dock. Toggle **Agent** off or close the dock to stop sharing. Restart `bun dev` with `agent` disabled to remove the request channel.

For an existing app pinned to v0.2.1 next to a Hula checkout, substitute `bun run ../Hula/packages/cli/hula.mjs` for `bun run hula` throughout and run `bun run ../Hula/packages/cli/hula.mjs dev` instead of `bun dev`. The app’s installed dependencies must already be available. The older core can report geometry and text but lacks the new target lookup.

## Check hot reload

Keep the dev server running through both checks.

1. **Check TSX.** Change a label in `src/client/App.tsx` and wait for a clean compile. Confirm the new text in Preview or a fresh `agent inspect` result. Client edits reset UI state.
2. **Check CSS.** Reopen the same screen. Edit a rule in `src/shared/styles` and verify the style changed in the dock.
3. **If the preview is stale**, [choose a reload scope](STUDIO_PREVIEW.md#reload-the-ui). Confirm the result in Studio after sending the command.

For player-dependent behavior, [update the running game](LIVE_PLAY.md#work-on-the-running-game-as-an-agent) in a Play session.

## Review an edit

For text changes, check [heading hierarchy, wrapping and truncation](TYPOGRAPHY.md#check-the-result-in-studio).

1. Open a representative state and run `bun run hula agent screenshot`. **Open the PNG** at the returned path. Check spacing, hierarchy, readability and alignment.
2. Use `bun run hula agent inspect` to find the control’s bounds. Measure from the top left of the dock. For a button at (100, 80) with size 120 × 40, its center is (160, 100).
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

The last three commands require v0.4.0 or newer. Use a real slider’s bounds for a drag. Focus an editable preview text box before sending text. Use single-line test data only, up to 80 UTF-8 bytes. Avoid secrets because shell history and tool logs can retain commands. Supported single keys include A through Z, Tab, Return, Escape, Space, Backspace, Delete, arrows, Home, End, PageUp and PageDown. Test modifier shortcuts manually in the focused dock.

These example coordinates are in pixels. Use the actual dock bounds from your app. Wheel steps range from -10 to 10, excluding zero. Negative steps scroll down. Input uses [VirtualInput](https://create.roblox.com/docs/reference/engine/classes/VirtualInput) targeted at the dock. A successful input request means Studio accepted the input. Verify the effect separately.

## Verify an edit with Studio DevTools

Use the [matching Studio DevTools plugin](DEVTOOLS.md) and enable Agent for a trusted test app. These commands require v0.5.0 or newer.

1. Before editing, run `bun run hula agent snapshot` to save a layout baseline.
2. Save your changes. Wait for a clean compile and the updated screen. Run `bun run hula agent verify` to save a second layout and see what changed. Inspect the reported nodes for computed styles, render counts and TSX source hints.
3. Run `bun run hula agent audit-devices` to audit Fit, Mobile, Tablet and Desktop and restore the previous preset. Use `bun run hula agent device mobile` to stay at a specific size. Check the actual screen for intentional overlaps and clipping.

### Watch a series of edits

Run `bun run hula agent watch` instead of taking each snapshot manually. It takes a baseline and checks the layout after local CSS saves and reload signals. The watcher stops on Ctrl+C, dev shutdown, request failure or after ten minutes. It cannot confirm when Studio finishes syncing. Check the visible change before relying on a comparison.

Watch and verify save layout data. Take screenshots separately if you need to judge appearance. Pause the watcher before using other commands that write evidence or send input.

### Replay an interaction

Use sample data in a disposable app. Replaying a sequence triggers real callbacks. Set the same preset and starting UI state before each run. Avoid recording sensitive keystrokes.

```sh
bun run hula agent record start
bun run hula agent key Tab
bun run hula agent record stop
bun run hula agent record status
bun run hula agent replay
bun run hula agent record clear
```

Recording saves successful agent hover, click, scroll, drag and key commands in the project’s evidence directory. It excludes text commands and manual input. Starting another recording replaces the previous sequence. The limit is 32 commands or ten minutes. Replay validates the sequence first and stops on a failed step.

Use coordinates from the inspected layout. When a preset is larger than the dock, pan until both ends of a drag are visible. Close the element picker and dismiss any error overlay before sending input.

## Connect an MCP client

Start a stdio server with the app directory as its working directory. Set the executable to `bun` and the arguments to `["run", "hula", "agent", "mcp"]` for a linked app. An agent with shell access can also use the commands directly. No Hula Cloud server is needed.

The lab tools work as soon as the server starts. They share one open preview, so a click stays in effect for the next call.

| Lab tool | Result |
|---|---|
| `lab_open` | Compile and open the project, then show the first screen |
| `lab_look` | A picture of the current screen, one element or a zoomed detail |
| `lab_act` | Send pointer and keyboard steps and list what appeared or left |
| `lab_film` | Frames, measured curves and motion faults for an interaction |
| `lab_inspect` | The layout as a tree with fractional positions, colors and type |
| `lab_check` | One picture with every size, findings for each and the values in use |
| `lab_guide` | Advice on design, pixels, motion or CSS |

The Studio tools need a [connected preview](#connect-the-preview).

| Studio tool | Result |
|---|---|
| `studio_inspect` | Dock dimensions, visible nodes, target keys when available, bounds, fonts, colors and text fit |
| `studio_audit` | Text fit failures and potential clipping, overlap, small type or low contrast |
| `studio_verify` | Compare the latest saved layout with the current preview |
| `studio_device`, `studio_audit_devices` | Select a preset or audit all four |
| `studio_record`, `studio_replay` | Manage a sequence and replay it on a trusted test screen |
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

### Layout and audit

Reports cover visible `GuiObject` instances under the preview host. They omit `TextBox` values and shorten labels to 160 characters. Reports stop at 600 nodes, 2,500 visited instances or 40 levels. Treat truncated reports as incomplete.

Audit findings need visual confirmation. Sibling labels can overlap intentionally. Contrast estimates use a label’s own opaque background. Scrolling and layered backgrounds can hide problems.

### Images and comparisons

[StudioCaptureService](https://create.roblox.com/docs/reference/engine/classes/StudioCaptureService) captures the viewport. The plugin briefly mirrors the UI over an opaque background and blanks `TextBox` values. It verifies a colored border and removes it before sending pixels. A failed check produces no new image.

Animation, input, fonts and transparent backgrounds can differ from the live dock. Compare the actual images to judge appearance. Layout comparisons match target names where available and use tree order otherwise. Stable unique IDs improve matching.

### Storage and transport

Hula keeps the two most recent successful captures under `node_modules/.cache/hula/evidence`. Use the `snapshot` and `png` paths returned by the command. Copy anything you want to keep before taking two more captures.

- `screenshot` saves a layout and its PNG together. `snapshot` and `verify` save only a layout. In `compare`, a missing image appears as `null`.
- If another capture finishes while `verify` waits for Studio, Hula reports a changed baseline. Pause the watcher and check which snapshot you want to compare before retrying.
- Closing preview or [clearing stale session files](STUDIO_PREVIEW.md#stop-and-restart) preserves the captures and the separate input recording.

Each request uses a temporary Rojo `StringValue` and one loopback listener. Only one request runs at a time. Requests expire after 20 seconds. The plugin accepts no command to execute arbitrary code.

## Troubleshooting

| Symptom | Check |
|---|---|
| Agent is absent or disabled | Rebuild and replace the plugin. Verify the updated CLI started the server with `studioPreview.agent` enabled, reconnect Rojo and reopen Preview. |
| No reply | Verify the dock is loaded, Agent is enabled and Studio permits localhost HTTP. Retry after Studio permission dialogs close. |
| Capture unavailable | Check Studio’s screenshot permission. Keep the dock smaller than the viewport with four pixels to spare on each axis and at most two million pixels. Use `agent snapshot` for layout-only evidence. |
| Input rejected | Check Studio support for widget-targeted VirtualInput and the latest dock coordinates. The plugin never falls back to desktop input. |
| Busy after a crash | Stop the old agent command and [recover the preview session](STUDIO_PREVIEW.md#stop-and-restart). |
