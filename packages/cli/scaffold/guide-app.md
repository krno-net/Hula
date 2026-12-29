# Working on this Hula app

Hula renders TSX and CSS as native Roblox UI. Read `hula.json`, `package.json` and `default.project.json` first. Edit source under `src/`. The compiler regenerates `out/` and `include/`. Check the [supported HTML and CSS](https://github.com/krno-net/Hula/blob/main/docs/WEB_PARITY_SPEC.md) before relying on browser behavior.

## See your work while you build

The lab runs this project’s TSX and CSS in a Roblox emulator. It shows pictures, takes clicks and keys, films animations and reviews the result. It needs no Studio, no dev server and no permission from Studio. It requires Hula v0.6.0 or newer.

1. **Read first.** Run `bun run hula lab guide design`, then the `pixels`, `motion` and `css` guides. They are short and hold the rules that make a Roblox interface look finished.
2. **Build one screen**, then look at it. Open the PNG each command prints.
3. **Use it.** Click, type and scroll as a player would. Check empty, loading, error and long text states.
4. **Film every animation.** Look at the frames and read the measured timing.
5. **Review it** at phone, tablet and desktop size. Fix the findings, then judge the picture yourself. A clean report is the floor, not the goal.

```sh
bun run hula lab open
bun run hula lab act --do "click #buy; type 12; key Return"
bun run hula lab look --target "#buy" --zoom 6
bun run hula lab film --do "click #buy" --ms 600
bun run hula lab inspect --target "#shop"
bun run hula lab check --sizes mobile,tablet,desktop
```

| Need | Option |
| --- | --- |
| Another component or fixture | `--entry screens/Shop`, `--preview Empty` |
| The real client, with `main.client.tsx` | `--entry app` |
| Another size, theme or UI scale | `--size 844x390`, `--theme light`, `--scale auto` |
| Reduce Motion | `--reduced-motion` |
| The entry animation | `lab film --do remount` |

Each command starts from the first state, so put every step in one `--do`. MCP clients keep one preview open between calls. Start `bun run hula agent mcp` in this folder and use the `lab_` tools with the same names. Edits show up on the next call.

The lab draws text with a browser and does not run a game, so check letter shapes, performance and gameplay in Studio.

## Hot reload in Studio

Check the CLI version with `bun run hula --version`. The v0.2.1 release has preview and cursors only. Use v0.4.0 or newer for drag, key, text and UI reloads. Use v0.5.0 or newer for DevTools and session commands. Rebuild and replace the Studio plugin after upgrading. See the [upgrade instructions](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md#give-your-agent-the-project-guide) for earlier releases.

### Prepare the project

- Use the project’s package manager. These examples use Bun. Check for Node.js 20+, Rojo on `PATH` and Studio’s Rojo plugin. For a fresh Bun app, run `bun install` with permission.
- Reuse an existing dev session when possible. To stop one you started, run `bun run stop` if the project defines it as `hula stop`. Keep other sessions running. Before clearing stale files, [check for older processes](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#stop-and-restart).
- Check the preview entry. By default `src/client/App.tsx` exports a named `App`. Leave player access, the portal and the game provider in `main.client.tsx`. Edit mode has no local player. Use sample data and [migrate older apps](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md#upgrade-an-existing-app) as needed.

### Connect and verify

1. For a trusted project, enable `"studioPreview": true` in `hula.json` with the owner’s agreement. Preserve existing entry and presence settings.
2. Run `bun run hula studio-plugin` once per plugin version. Have the user move `HulaPreview.rbxm` into Studio’s **Plugins Folder** and restart Studio.
3. Run `bun dev` from the app root. Restart after config changes. Wait for a clean compile, connect Rojo to the printed address and open **Plugins → Hula → Preview** in Edit mode. This works without Play, a Cloud server or `loadstring`.
4. Save a visible change. CSS under `src/shared/styles` updates separately. Client TSX edits remount the UI and reset state. Reopen the same screen before comparing.
5. For stale output, check the compiler, Rojo connection and Studio Output. With the reload-enabled CLI and plugin, shared module edits refresh the full UI. Use `bun run hula reload full` if needed.

## Dock input and reloads

Click inside the dock before trying a shortcut. Use Hula’s input helpers and ignore processed keys while typing. Drag sliders and check that releasing or switching focus ends the drag. With the updated CLI, use `bun run hula reload client` to remount client modules or `bun run hula reload part hud` to reset a named `ReloadBoundary`. A part reset keeps sibling state and uses the currently loaded code.

## Change the game while it runs

Do not stop and start Play for each edit. With `"studioPreview": { "play": true }`, v0.7.0 or newer and the matching plugin, every save reaches the running game. Component state, the character and the server stay. Use `"play": "server"` to restart server code in place too.

With Roblox’s Studio MCP server, call Hula through `execute_luau` on the `Client`:

```lua
local live = game:GetService("ReplicatedStorage").HulaHot.Live
return game:GetService("HttpService"):JSONEncode(live:Invoke("find", "Buy"))
```

1. `Invoke("status")` gives `updates`. Edit the file in `src/`, then `Invoke("wait", updates)` until the change is in. Read `last.ok` and `last.message`.
2. `Invoke("find", "Buy")` or `Invoke("find", "#shop")` gives `x` and `y` for `user_mouse_input`, and the styles and CSS rules of the element.
3. Use the control, take a `screen_capture` and look at it. Read `get_console_output` after a failure.
4. `Invoke("restart")` starts the client code again.

Put connections and timers in effects or at the top of a module, where they are unloaded for you. Undo `BindAction` and `BindToRenderStep` with `onUnload` from `@hula/core`. See [what is unloaded](https://github.com/krno-net/Hula/blob/main/docs/LIVE_PLAY.md#what-is-unloaded).

## Verify UI changes

Start with the lab above. Use Studio for the last look when a person has it open.

For [typography](https://github.com/krno-net/Hula/blob/main/docs/TYPOGRAPHY.md), check the heading order, text size and line height. Test a long name on a narrow screen. If a label truncates, confirm the player can reveal its full value.

### Inspect the preview

- With local presence enabled, highlight an existing element by ID using `bun run hula cursor Reviewer welcome editing`. Replace `welcome` with a real target. Clear it with `bun run hula cursor Reviewer --clear`. A cursor only shows a selection.
- For live feedback, use the [Agent Update](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md) CLI and matching plugin. With explicit permission, set `"studioPreview": { "entry": "App", "agent": true }` (retain any custom entry), restart dev and reconnect. The user must click **Agent** in Preview and approve localhost access. Capture needs separate permission. Use test data. Visible text can be shared and input can trigger real callbacks.
- Run `bun run hula agent inspect` and `bun run hula agent audit` from a second terminal. Use `bun run hula agent screenshot` before and after the edit. Open both PNGs and check alignment, contrast, overflow and text fit at normal and narrow widths. Each image shows a viewport mirror. If capture is unavailable, `bun run hula agent snapshot` saves layout only.
- With [Studio DevTools](https://github.com/krno-net/Hula/blob/main/docs/DEVTOOLS.md), use `bun run hula agent snapshot` before an edit and `bun run hula agent verify` after sync. Look for computed styles and TSX hints in `agent inspect`. Run `bun run hula agent audit-devices` and check mobile, tablet and desktop issues. Use `bun run hula agent watch` for repeated layout comparisons. Get explicit permission before recording or replaying test actions.

### Test the interaction

Use `bun run hula agent compare` for the last two saved layouts. For approved interactions, append a command to `bun run hula agent`.

| Input | Arguments |
| --- | --- |
| Move or click | `hover x y` or `click x y` |
| Scroll | `scroll x y steps` |
| Drag a slider | `drag x y toX toY` |
| Press a key | `key Return` |
| Type into a focused field | `text "sample"` |

Use only non-sensitive test data. Take coordinates from inspection and verify the resulting state. Test long labels and empty, loading and error states where relevant. Close Agent when done. MCP clients can run `bun run hula agent mcp` over stdio in this directory.

### Report the result

Run `bun run build` for a place build. Report what compiled, what ran and what you saw. If Studio is unavailable, identify the missing check and request a screenshot for visual review. Verify gameplay separately in Play.
