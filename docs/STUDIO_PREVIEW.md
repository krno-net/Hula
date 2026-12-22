# Preview Hula in Roblox Studio

Use the Hula dock to work on a menu or HUD without pressing Play. Rojo syncs compiled client modules and CSS. The Studio plugin runs your component inside the dock. The preview does not save a copy of the interface in StarterGui.

> [!WARNING]
> Preview runs code from your app and its dependencies in Studio's plugin context. Open it only in a trusted place. Keep `LoadStringEnabled` off.

You need Node.js 20+, Bun, Rojo on your PATH, the Rojo Studio plugin and a Hula **app**. Module libraries and custom Rojo layouts are outside this guide. New v0.5.1 apps already have a separate `App.tsx`. Go straight to [Enable the preview](#enable-the-preview).

## Upgrade an existing app

For a release-pinned Bun app on v0.5.0 or earlier, stop `bun dev` and run the following from the folder containing `hula.json` and `bun.lock`. If the project already uses v0.5.1 or newer, keep its version and use the matching plugin.

```sh
bun run update:hula --check --to v0.5.1
bun run update:hula --to v0.5.1
bun run hula --version
```

Check for `hula v0.5.1`. The update changes the CLI and core package pins and runs the package manager. If installation stops after the pins change, run `bun install` and check the version again. Your source and `hula.json` stay intact.

Already exporting a named `App` from `src/client/App.tsx`? Skip the component split and [replace the plugin](#enable-the-preview). To review the new agent instructions without overwriting an existing guide, run `bun run hula agent setup --print`.

### Share your component with Studio

1. Move the existing `App` function and its UI imports from `src/client/main.client.tsx` to `src/client/App.tsx`. Export it by name. Keep your own markup. Here is a minimal example.

```tsx
import { Hula } from "@hula/core";

export function App() {
    return (
        <div class="card" id="welcome">
            <h3 class="card-title">Hello Hula</h3>
            <button class="btn" id="action">Continue</button>
        </div>
    );
}
```

2. In `main.client.tsx`, replace the old function definition with an import alongside the other imports.

```tsx
import { App } from "./App";
```

3. Keep the existing `Players.LocalPlayer` lookup, `PlayerGui`, styles, portal, `ScreenGui` and `HulaProvider` in `main.client.tsx`. Edit mode has no local player. The dock supplies its own provider. If your UI needs game data, pass it through props with preview defaults or export a separate [preview entry](../packages/cli/studio/README.md#existing-apps).

## Enable the preview

1. Add `"studioPreview": true` to the top level of `hula.json`. Keep your existing settings. The default app file looks like this.

```json
{
  "mode": "app",
  "styles": "shared/styles",
  "studioPreview": true
}
```

2. Run `bun run hula studio-plugin` from the app. The command refuses to overwrite an existing `HulaPreview.rbxm` in that folder. Move any previous build aside first. Open **Plugins → Plugins Folder** in Studio, replace the previous plugin with the matching build and restart Studio. Keep only one copy installed.
3. Run `bun dev`. Connect the Rojo plugin to the address it prints. In Edit mode open **Plugins → Hula → Preview**.
4. Save a label change in `src/client/App.tsx`. Client edits remount the UI and reset React state. Change a rule under `src/shared/styles` to update the styles independently.

See [Studio DevTools](DEVTOOLS.md) for the inspector, live CSS editor, device presets, compiler overlay and optional state retention.

## Stop and restart

The stop command requires v0.5.0 or newer. In a new project, open another terminal in the same project folder and run `bun run stop`. Hula asks that project's dev process to close the TypeScript watcher, Rojo and preview. Run `bun dev` again and reconnect Rojo. The Studio plugin stays installed.

For an existing app with the updated CLI, use `bun run hula stop` directly or add `"stop": "hula stop"` to the `scripts` object in `package.json`. Keep your existing `dev` command, including any Node preload. An existing custom `stop` script takes precedence.

After a crash, the next start recovers preview files if the recorded owner has exited. Older CLIs left no owner record. If you see **Local cursors already active**, first close any older dev, agent and cursor commands for this project. Then run the following with the updated CLI.

```sh
bun run hula stop --stale
bun dev
```

Use `--stale` only after checking those commands have stopped. It clears the local cursor, agent request and reload files and empty writer locks. It refuses to clear an active tracked session. Saved screenshots and other cache files stay in place. If a crash left a separate Rojo process running, close it from its original terminal.

## Reload the UI

These controls require the v0.4.0 CLI, core and plugin or newer. After [upgrading](#upgrade-an-existing-app), restart `bun dev` and reconnect Rojo.

| What you want to test | What to do | What resets |
|---|---|---|
| A style change | Save the CSS | Styles update while React state stays mounted |
| One panel's initial state | `bun run hula reload part hud` | Children of the named boundary |
| Client logic | Save a client module or run `bun run hula reload client` | Client modules and mounted UI state |
| Shared code or a stale UI | Save a shared module, click **Plugins → Hula → Reload** in the dock or run `bun run hula reload full` | The UI root, client, shared modules, Hula and React |

Run commands in a second terminal at the project root. The toolbar button affects the open dock. The CLI writes a request through Rojo. Check the result in Studio. Client reloads reuse shared modules until a full refresh or the cache limit of 12 mounts. A full reload leaves server state, the player and other game scripts alone. Put app listeners and timers in effects with cleanup. Hula cannot undo arbitrary module-level side effects.

To reset one panel, give it a unique name of 1–64 letters, digits, underscores or hyphens. The example uses components from your app.

```tsx
import { Hula, ReloadBoundary } from "@hula/core";

export function App() {
    return (
        <>
            <ReloadBoundary name="hud"><PlayerHud /></ReloadBoundary>
            <MainMenu />
        </>
    );
}
```

`bun run hula reload part hud` remounts `PlayerHud` with the current code. State owned by `App` and `MainMenu` survives. Editing the client source still reloads the client tree. An unknown panel name produces a warning in Studio Output.

## Test input in the dock

With the v0.5.0 plugin, releasing over another control ends a mouse drag. Moving outside the preview or losing dock focus cancels it. Move back over the control without pressing to check that the value stays put.

Click inside Preview to give it keyboard focus. Try a slider drag, release outside the thumb and type in a text box. Use `onInputBegan`, `onInputChanged`, `onInputEnded`, `isKeyDown`, `isCtrlDown`, `getMouseLocation` and `getFocusedTextBox` from `@hula/core`. Disconnect subscriptions on unmount. Ignore processed keys when a text box has focus.

The [Studio widget input guide](https://create.roblox.com/docs/studio/build-studio-widgets#gather-user-input) explains why game-window input can miss dock events. The dock redirects common `@rbxts/services` input signals and queries in its isolated copy. Direct `game.GetService("UserInputService")` calls, Studio-reserved shortcuts and game-only controls can behave differently. Check those in Play.

## Reload during Play

This experimental mode requires a live Rojo connection to the running test session. Leave `play` off for the normal Edit dock.

> [!WARNING]
> Use a disposable test place with the starter Rojo layout. In Studio Play this option launches the named `App` in PlayerGui **instead of running your usual main.client startup**. Leave it off when testing custom initialization, game boot logic or the shipping place. Never publish a place synced from this development mapping.

Set `play` in the preview object, preserving your other settings.

```json
{ "studioPreview": { "entry": "App", "play": true } }
```

Restart `bun dev`, connect Rojo and start Play once. Keep Rojo syncing to the running test session. Change a visible label, then try `bun run hula reload full`. If only the Edit copy receives changes, the running client cannot see them. Check for `ReplicatedStorage.HulaLive.Revision` changing in the running session. The Agent button and remote test input remain exclusive to the Edit dock.

The dev server prepares temporary copies of compiled client and shared ModuleScripts. Imports made by the starter's roblox-ts runtime use a fresh module tree. Direct absolute `require` calls and custom Rojo paths can bypass that tree. Normal builds and exports use the original project. To exit the harness, stop Play, turn off `play`, restart dev and reconnect the original mapping.

## Highlight an element

With the preview running, use another terminal in the app directory. The first command targets `id="welcome"`. The second moves the same cursor to `id="action"`. The third removes it.

```sh
bun run hula cursor Lead welcome editing
bun run hula cursor Lead action looking
bun run hula cursor Lead --clear
```

The v0.1.1 and v0.2.0 starters had no target IDs. Add them or use an existing `id`, `data-component` or `data-hula-id`. An agent must send its selection explicitly. Local cursors expire after 20 seconds. See [cursor sources and limits](../packages/cli/studio/README.md#show-a-selection) for Hula Cloud.

## Let an agent review the preview

[Add the project guide](AGENT_UPDATE.md#give-your-agent-the-project-guide) so an agent can find hot reload instructions in your app. The [Agent Update](AGENT_UPDATE.md) provides separate opt-in access to inspect the open dock, capture a viewport mirror and send test input. A cursor alone does not grant this access.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Unknown command | Run `bun run hula --version` in the app and confirm the local CLI is v0.4.0 or newer for input and reload commands, or v0.5.0 for DevTools. |
| Missing preview module | Check the named `App` export, filename case and compiler output. Restart `bun dev` after changing settings. |
| Dock closes immediately | Connect Rojo first. Use Edit mode and check Studio's Output for the load error. |
| Loading times out | Check every import for code that waits for a player or game state. |
| Shared module edits do not appear | Check Rojo and try `bun run hula reload full`. Older versions can require a Studio restart. |
| Preview or local cursors already active | [Stop the project or recover stale files](#stop-and-restart) before starting a second dev server. |

To disable preview, close the dock, stop the dev command, set `studioPreview` to `false` and restart `bun dev`. The game still uses `main.client.tsx`. Normal builds and exports use the original Rojo project.
