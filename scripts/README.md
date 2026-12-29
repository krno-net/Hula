# Repository scripts

See [verification](../docs/ARCHITECTURE.md#verification) for commands and required tools.

## Check the source and build the plugin

- [check-architecture.mjs](check-architecture.mjs) runs the [package rules](architecture.mjs). [architecture.test.mjs](architecture.test.mjs) exercises invalid dependency graphs in memory.
- [ci-studio.sh](ci-studio.sh) verifies and unpacks pinned Linux tools for the Studio check on CI. Local checks use the tools on your PATH.
- [check-studio.mjs](check-studio.mjs) compiles the Luau sources, runs the headless harness and builds the plugin.
- [studio-project.mjs](studio-project.mjs) checks the Rojo sourcemap against the dock scripts and shared protocol. [studio-project.test.mjs](studio-project.test.mjs) covers missing and misnamed modules.

## Run an interactive preview

- [studio-test.mjs](studio-test.mjs) uses a connected Studio session for Play tests.
- [browser-proxy.ts](browser-proxy.ts) runs the browser demo proxy.

## Publish icon sets

[icon-library.mjs](icon-library.mjs) packs [Iconify](https://iconify.design) sets into 1024px sprite sheets and uploads them once for every Hula app to share. It needs `resvg` and ImageMagick on your PATH. [icon-library.test.mjs](icon-library.test.mjs) covers the layout and the upload flow without contacting Roblox.

```sh
node scripts/icon-library.mjs pack lucide tabler
node scripts/icon-library.mjs quota --user <id>
node scripts/icon-library.mjs upload lucide tabler --group <id>
```

`quota` and `upload` read an Open Cloud key from `ROBLOX_API_KEY`. Give the key `asset:read`, `asset:write` and `asset-permissions:write`. Use `--user` or `--group` to choose the owner.

To upload without a key, open a published game in Studio and add `--studio "<place name>"`. Set `STUDIO_MCP` to the path of the [Studio MCP server](https://create.roblox.com/docs/studio/mcp). In Studio's MCP Permissions, allow the same three scopes and share the folder with the packed sets. If Studio lists that folder under another path, as it does under Wine, set `STUDIO_FILES` to the listed path.

- **Everyone can use the images.** Each sheet starts as a draft. Once the whole set is approved, the tool sets it to Open Use, which publishes it, and writes the set only after Roblox confirms access for all. Roblox does not let you undo Open Use.
- **Uploads can continue later.** Progress is kept in `dist/icons/uploads.json`. Keep that file until a set is finished, or its sheets upload again.
- **No Robux are spent.** The tool tells Roblox to refuse an upload that has a fee.
- **Some icons are left out.** This covers animated icons and sets with non-commercial or GPL licenses. It also covers drugs, alcohol, tobacco, adult content, religion, culture, nationality, gender and politics. Flag, emoji and holiday sets are skipped whole. The filter reads English names, so look through a set with `pnpm icons` before you upload it.
- **Uploads go one sheet at a time.** The tool waits for Roblox to approve each sheet before it sends the next, and stops at the first rejection. A rejected sheet can put a warning on your account.
- **Turn on Draft Status first.** Enable [Asset Privacy and Draft Status](https://create.roblox.com/docs/projects/assets/draft-status) for the account or group that owns the images. Only a group's owner can do this for a group. The tool stops after one image if Roblox publishes it straight away.
- **Pack again after the filter changes.** Then replace any copy of the folder you shared with Studio. Sheet names change with their content, so an old copy cannot be uploaded by mistake.

Run `pnpm icons` to see every packed set at `http://localhost:4185`. [icon-browser.mjs](icon-browser.mjs) serves [icon-browser.html](icon-browser.html) to this computer only. Search one set or all of them, pick an icon and copy its Hula code. Choose On Roblox to see only finished uploads. [icon-browser.test.mjs](icon-browser.test.mjs) covers search and the server. Set `PORT` to use another port.

A finished set is written to `packages/cli/registry/icons/<set>` with its author and license. Apps copy it with `hula add icons/lucide` and register it.

```tsx
const icons = new IconRegistry();
icons.registerSet(lucideIcons);
// <HulaProvider icons={icons}> then <svg data-icon="settings" /> or <svg data-icon="tabler:home" />
```
