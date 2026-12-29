# Update the game while you play

Start Play once and keep working. Save a TSX, TypeScript or CSS file and the running game takes the change. Your character, the server and the open screen stay as they are.

Live Play requires v0.7.0 or newer and its matching [Studio plugin](STUDIO_PREVIEW.md#enable-the-preview). It is new and off by default. Restart Studio after you replace the plugin.

## Turn it on

1. Set `play` in `hula.json`. Keep your other preview settings.

   ```json
   { "studioPreview": { "entry": "App", "play": true } }
   ```

2. Restart `bun dev` and connect Rojo to the printed address.
3. Press **Play** and change a label in one of your components. The Output shows `[Hula] Updated client/App. (12 ms)`.

In Studio’s settings, keep the option that loads user plugins in run modes turned on. The plugin carries changes from Edit into the playtest.

## What happens when you save

| You change | The game |
| --- | --- |
| A stylesheet | Restyles. Everything else stays. |
| A module that exports only components | Swaps the components. Their state stays. |
| The hooks a component uses, or a starting value in `useState` | Swaps the component and starts its state again. |
| Any other module | Runs the modules that import it again, up to the nearest components. |
| `main.client.tsx`, or a module only it imports | Restarts the client code in place. The player and the server stay. |
| Server code, with `"play": "server"` | Restarts the server code, then the client code. Players and their characters stay. |

A module that does not compile or throws while loading is not used. The old version keeps running and the Output names the file and line. If a component throws while drawing, fix it and save. The client code then starts again.

Shared modules reach the client. The server keeps the old version unless `play` is `"server"`.

## What is unloaded

Before a new version takes over, Hula removes what the old one started while it loaded: connections, loops, delayed calls, instances made with `new Instance` and UI mounted with `createRoot` or `mount`. A restart also removes what the code started later, such as in a click handler.

Some things belong to the engine rather than to a script. Undo those yourself.

```ts
import { onUnload } from "@hula/core";
import { ContextActionService } from "@rbxts/services";

ContextActionService.BindAction("dash", dash, false, Enum.KeyCode.Q);
onUnload(() => ContextActionService.UnbindAction("dash"));
```

- Undo `BindToRenderStep`, `BindAction`, changed properties of existing instances and anything handed to another service. `onUnload` does nothing in a published game.
- `PlayerAdded` does not fire again for players who are already there. Loop over `Players.GetPlayers()` as well, which a normal server start needs too.
- Data a server module kept in memory is gone after a server restart. Save it in `onUnload` or leave `play` at `true`.

## In production

Nothing of this ships. `hula build`, `hula export` and `rojo build` use the compiled output as it is. Live Play exists only in the temporary project that `bun dev` serves. If you publish a place while it is still synced with `bun dev`, the added runtime sees that it is not in a Studio playtest and runs every module once, unchanged.

To publish from Studio instead of a `hula build` file, set `play` to `false`, restart `bun dev`, reconnect Rojo and delete `ReplicatedStorage.HulaHot` if it is still there. Rojo may leave it behind. It cannot run on its own, but it holds the names of your source files.

## Work on the running game as an agent

Roblox’s Studio MCP server can take pictures, click and run Luau in the playtest. Hula adds what those tools cannot see. Call it with `execute_luau` on the `Client`.

```lua
local live = game:GetService("ReplicatedStorage").HulaHot.Live
return game:GetService("HttpService"):JSONEncode(live:Invoke("find", "Buy"))
```

| Call | Answer |
| --- | --- |
| `Invoke("find", "Buy")` | Elements with that text. `x` and `y` are ready for `user_mouse_input`. |
| `Invoke("find", "#shop")` | The element with that `id`. |
| `Invoke("find")` | Up to 40 elements that have text or an `id`, with the total. |
| `Invoke("status")` | The number of updates and the result of the last one. |
| `Invoke("wait", 3)` | Waits up to 15 seconds for an update after number 3. |
| `Invoke("restart")` | Starts the client code again. |

With three matches or fewer, `details` holds the computed styles, the CSS rules that matched and the source line when the element has a unique `id` or class. `onScreen` is false for elements that are scrolled out of view.

A good loop takes seconds:

1. Read `status` and remember `updates`.
2. Edit the file in `src/` and call `wait` with that number. Read `last.ok` and `last.message`.
3. Use `find` and click the result. Take a `screen_capture` and look at it.
4. Read `get_console_output` when `last.ok` is false.

If a call to Studio gets no answer, its connection dropped. Call `status` instead of saving again. The running game keeps the count and the last result.

Edit files, not scripts in Studio. Rojo overwrites a script the next time its file changes.
