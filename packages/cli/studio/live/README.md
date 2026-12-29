# Live runtime

These modules run inside a Studio playtest and replace game code while it runs. `hula dev` serves them as `ReplicatedStorage.HulaHot` when `studioPreview.play` is on. The [guide](../../../../docs/LIVE_PLAY.md) explains the behavior. Outside a playtest, [init.luau](init.luau) runs each module once and does nothing else.

| Module | Owns |
| --- | --- |
| [init.luau](init.luau) | Loading, staged reloads, restarts and the `Live` channel |
| [Plan.luau](Plan.luau) | Which modules run again, in which order. Pure |
| [Scopes.luau](Scopes.luau) | One script per module and everything that ends with it |
| [Refresh.luau](Refresh.luau) | Component identity and React state |
| [Look.luau](Look.luau) | Finding and explaining elements for agents |
| [ClientScope](ClientScope.client.luau), [ServerScope](ServerScope.server.luau) | The script each scope is cloned from |

## How a module becomes replaceable

[live-source.mjs](../bridge/live-source.mjs) wraps each compiled module in a function and names its components. The copy lives in the temporary dev project, so `out/` stays as compiled.

- **Unloading uses the engine.** Roblox stops all connections and threads that a script’s thread started when the script is destroyed. Work started during `require` is the exception, because `require` runs on a thread of its own. That is why module bodies run on the thread of a scope script instead.
- **React lives longer than modules.** Its scheduler starts timers on the calling thread. `keepAlive` moves that work to a thread that only a restart ends. Without it, unloading a module could stop React.
- **New code runs before old code goes.** A reload loads all new versions first. If one fails, they are unloaded and nothing changes.
- **A restart gets its own packages.** It clones `rbxts_include`, so React and Hula start clean.

Run `pnpm check:studio` for the headless tests. Check loading, unloading and restarts in a real playtest after a change here.
