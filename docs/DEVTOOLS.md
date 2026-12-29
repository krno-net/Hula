# Studio DevTools

Studio DevTools requires Hula v0.5.0 or newer. [Upgrade your app and replace the Studio plugin](STUDIO_PREVIEW.md#upgrade-an-existing-app). All preview tools run in Studio Edit mode unless stated otherwise.

## Try it in the starter

Build the core with `pnpm build` from the checkout. In `examples/starter`, keep the existing `styles` setting and merge these options into `hula.json`.

```json
{
  "dev": {
    "autoPort": true,
    "recoverStaleSessions": true,
    "errorOverlay": true
  },
  "studioPreview": {
    "enabled": true,
    "entry": "Playground",
    "device": "mobile",
    "inspector": true,
    "preserveState": true,
    "profile": true
  }
}
```

1. Build the matching plugin with `bun run hula studio-plugin`. Move the resulting file to Studio’s local Plugins Folder. Restart Studio.
2. Run `bun run doctor`, then `bun dev`. Connect Rojo to the printed port. Open **Plugins → Hula → Preview** in a trusted place.
3. Click **Next preview** to cycle between the inventory and three fixtures. **Empty**, **Loading** and **LongNames** use local data. The dock title identifies the active example.
4. Open **DevTools**. Click **Inspect element**, hover over the inventory button, then click to pin its details. Use **Clear selection** to start over.
5. In **Live CSS**, try `#inventory-toggle { padding: 18px; }`. Click **Apply CSS**. Clear the editor and apply again to remove the override. Edits stay in the preview session. Copy the final rules into your stylesheet to keep them.

For a generated app, use its own entry, usually `App`. The [starter playground](../examples/starter/src/client/Playground.tsx) is an example of a dedicated entry. Keep the [normal player bootstrap](STUDIO_PREVIEW.md#share-your-component-with-studio) separate.

> [!WARNING]
> Preview runs your app and its dependencies in Studio’s plugin context. Use test data. Rojo can share file locations and compiler error messages with collaborators. Disable `inspector` and `errorOverlay` if you do not want that metadata. Keep `agent` off until you need [local agent access](AGENT_UPDATE.md#connect-the-preview).

## Understand the inspector

### Find the source

Pin an element to see its native bounds in pixels, stacking order and colors. Hula also reports selected computed properties, matching author selectors, inline styles and render counts. The selector list can omit earlier rules. Check the cascade before deciding which rule won.

Source hints match a literal tag and ID, or a tag and exact class string when the ID is absent. Give ambiguous elements a unique literal `id`. Generated markup, dynamic props, duplicate IDs and missing files can prevent a match. Confirm the location in TSX before editing.

### Check text at different sizes

| Preset | Preview size in pixels |
| --- | --- |
| Fit | Current dock |
| Mobile | 390 × 844 |
| Tablet | 768 × 1024 |
| Desktop | 1280 × 720 |

Pan with the scrollbars when the frame exceeds the dock. Check [heading sizes and text fit](TYPOGRAPHY.md#check-the-result-in-studio) at each width. Presets resize the host and leave hardware capabilities and input type unchanged.

### Measure rendering work

Set `profile` to `true` for render counts, rendering time and style cache statistics in Studio Output. Interact with a control and check which elements render again. These counters measure only Hula’s contribution to the frame.

## Add a preview with mock data

Export `App` and a table called `Previews` from the preview entry. Each named function renders a component with your own typed fixture data. Use up to 64 names of 1–48 letters, digits, underscores or hyphens. Switching examples starts a fresh UI session.

```tsx
import { Hula } from "@hula/core";

function Balance({ coins }: { coins: number }) {
    return <p id="balance">{coins} coins</p>;
}

export function App() {
    return <Balance coins={25} />;
}

export const Previews = {
    Empty: () => <Balance coins={0} />,
    Large: () => <Balance coins={9999999} />,
};
```

## Keep selected state across edits

Use `studioPreview.preserveState` with `usePreviewState` for values you want to restore on client reload. Use a unique stable key for each piece of state.

```tsx
const [expanded, setExpanded] = usePreviewState<boolean>("inventory.expanded", true);
```

Import the hook from `@hula/core`. It behaves like local state in gameplay. Preview can restore values of the same type. [Live Play](LIVE_PLAY.md) keeps ordinary React state, so it does not need the hook.

- Store strings, numbers or booleans. Keep secrets out of the store.
- Each session holds up to 128 keys. Each key can use up to 80 bytes.
- Each string value can use up to 4,096 bytes.

Try **Collapse** and **Empty inventory** in the playground, then run `bun run hula reload client`. The expanded flag uses the hook and survives. Empty inventory uses ordinary React state and resets. A [full reload](STUDIO_PREVIEW.md#reload-the-ui), a runtime replacement after 12 client mounts, or closing Preview clears the store. A named boundary remount can still read the stored values.

## Manage a running project

New projects include scripts for these commands. In an existing app with this CLI, use `bun run hula status`, for example, or add `"status": "hula status"` to your scripts. Keep custom dev scripts intact.

| Command | Purpose |
| --- | --- |
| `bun run status` | Show the owner PID, port, preview state and compiler messages. |
| `bun run doctor` | Check settings, files, tools on `PATH` and idle port availability. |
| `bun run restart` | Stop the project and run its dev script in the foreground. |
| `bun run stop` | Close Rojo and release the preview files. |

Custom scripts use Bun. Reconnect Rojo if the port changes. A port number alone cannot confirm a Studio connection. See [legacy crash recovery](STUDIO_PREVIEW.md#stop-and-restart) if a session ended unexpectedly.

### Ports and compiler messages

Auto port selection is off by default. When enabled it probes up to 20 consecutive ports starting at the project port, normally 34872. Another process can still take the port before Rojo starts. Set `dev.recoverStaleSessions` to false to require manual cleanup with `hula stop` after a tracked owner exits unexpectedly.

After a successful first build, compiler errors appear in Preview while the watcher runs. The overlay clears on a clean compile. Check the terminal for initial build failures and complete diagnostics. Set `dev.errorOverlay` to false to keep compiler output in the terminal.

### Check the local Studio plugin

Set the optional `HULA_STUDIO_PLUGIN` environment variable to the path of your installed `HulaPreview.rbxm` to compare it with a fresh local build during doctor and preview startup. A difference can also come from a different Rojo build. Updates require an explicit command. Close Studio first.

```sh
bun run hula studio-plugin --check "$HULA_STUDIO_PLUGIN"
bun run hula studio-plugin --update "$HULA_STUDIO_PLUGIN"
```

An update keeps the old file as `HulaPreview.rbxm.bak`. Move an existing backup somewhere safe before another update. Restart Studio to load the replacement.
