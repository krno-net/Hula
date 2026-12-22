# Hula starter

What a new Hula project looks like: Tickline, a day trading practice site, plus a Components page with every shadcn-html component. It runs in Studio; see the root [README](../../README.md) and [WEB_PARITY_SPEC.md](../../docs/WEB_PARITY_SPEC.md) for current coverage.

## Run it

```sh
pnpm --dir ../../packages/core install --ignore-scripts && pnpm --dir ../../packages/core build
pnpm install --ignore-scripts
pnpm exec hula add --all         # every component; already done, prints "skipped"
pnpm dev                         # rbxtsc -w + rojo serve, needs rojo on PATH
```

Then connect the Rojo plugin in Studio and press Play. Run `bun run stop` or `pnpm run stop` from another terminal in this folder to stop both watchers.

## Studio playground

[Preview the inventory](../../docs/DEVTOOLS.md#try-it-in-the-starter) with local sample data and switch between empty, loading and long-name fixtures.

## Components

`hula add <name>` copies shadcn-html's CSS for that component into `src/shared/styles/components`. Write the markup from shadcn-html's docs and it works: Hula runs what shadcn-html's scripts do (tabs, toggles, toggle groups, dropdown and context menus, tooltips, dialogs, sheets, alert dialogs, popovers, accordions, tree views, sidebars, number inputs), plus the native `popovertarget`, `command`/`commandfor` and `<details name>`.

Where shadcn-html's script builds the elements itself, `hula add` also copies a React component into `src/client/ui`, which you own and edit:

| Name | Use |
| --- | --- |
| `toast` | `toast("Saved")`, `toast.success(...)`, `toast.error(...)`; render `<Toaster />` once |
| `combobox` | `<Combobox items={...} onChange={...} />` |
| `command` | `<CommandDialog id="cmd" items={...} />`, opened by `command="show-modal" commandfor="cmd"` or Ctrl+K |
| `calendar` | `<Calendar value="2026-11-21" onChange={...} />` |
| `date-picker` | `<DatePicker onChange={...} />` (Roblox has no native date input) |
| `carousel` | `<Carousel slides={[...]} indicator="dots" />` |

Not available in Roblox: `file-input` (no file system), `color-picker` (no native color input), `icon` (Lucide's icons are not shipped). `sortable` is not ported yet. Their CSS is still in the registry.

## Files

| File | What it is |
| --- | --- |
| `hula.json` | where `hula add` puts CSS (`styles`) and React components (`ui`, default `client/ui`) |
| `src/shared/styles/` | theme, component CSS and the site's own `site.css` |
| `src/client/ui/*` | React components copied in by `hula add` |
| `src/client/site/` | Tickline and the Components page |
| `src/client/main.client.tsx` | mounts React into PlayerGui |
| `pnpm-workspace.yaml` | hoists `@rbxts-js`, which `@rbxts/react` needs (its README, "Usage with PNPM") |

## Monorepo-only detail

`default.project.json` syncs only `@hula/core/out`, not the whole linked package. The linked folder also has its own `node_modules` with a second React, and roblox-ts would find that one first, which breaks hooks. A published `@hula/core` ships only `out/`, so real projects can map `node_modules/@hula` whole.
