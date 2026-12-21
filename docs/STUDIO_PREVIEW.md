# Preview Hula in Roblox Studio

Use the Hula dock to work on a menu or HUD without pressing Play. Rojo syncs compiled client modules and CSS. The Studio plugin runs your component inside the dock. The preview does not save a copy of the interface in StarterGui.

> [!WARNING]
> Preview runs code from your app and its dependencies in Studio's plugin context. Open it only in a trusted place. Keep `LoadStringEnabled` off.

You need Node.js 20+, Bun, Rojo on your PATH, the Rojo Studio plugin and a Hula **app**. Module libraries and custom Rojo layouts are outside this guide. A new v0.2.1 app already has a separate `App.tsx`. Go straight to [Enable the preview](#enable-the-preview).

## Upgrade an existing app

The v0.1.1 and v0.2.0 packages do not include Studio preview. For preview and agent access, upgrade to the [Agent Update](AGENT_UPDATE.md) from the project directory containing `hula.json` and `bun.lock`. If you already have v0.3.0 or newer, skip the package update.

```sh
bun run update:hula --check --to v0.3.0
bun run update:hula --to v0.3.0
bun run hula --version
```

Check for `hula v0.3.0`. The update changes the CLI and core package pins and runs the package manager. If installation stops after the pins change, run `bun install` and check the version again. Your source and `hula.json` stay intact.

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

2. Run `bun run hula studio-plugin` from the app. In Studio open **Plugins → Plugins Folder**, move the generated `HulaPreview.rbxm` there and restart Studio. Repeat this step when updating the plugin.
3. Run `bun dev`. Connect the Rojo plugin to the address it prints. In Edit mode open **Plugins → Hula → Preview**.
4. Save a label change in `src/client/App.tsx`. Client edits remount the UI and reset React state. Change a rule under `src/shared/styles` to update the styles independently.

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
| Unknown command | Run `bun run hula --version` in the app and confirm the local CLI is v0.2.1 or newer. |
| Missing preview module | Check the named `App` export, filename case and compiler output. Restart `bun dev` after changing settings. |
| Dock closes immediately | Connect Rojo first. Use Edit mode and check Studio's Output for the load error. |
| Loading times out | Check every import for code that waits for a player or game state. |
| Shared module edits do not appear | Restart Studio to clear cached shared modules. |

To disable preview, close the dock, stop the dev command, set `studioPreview` to `false` and restart `bun dev`. The game still uses `main.client.tsx`. Normal builds and exports use the original Rojo project.
