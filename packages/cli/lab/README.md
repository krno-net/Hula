# Agent lab

The lab lets an agent see and test a Hula project without Studio. It compiles the project in memory, runs it in the [emulator](https://github.com/krno-net/Hula/blob/main/packages/emulator/README.md), and returns pictures with measurements. Use it through `hula lab` or the `lab_` tools of `hula agent mcp`.

```sh
bun run hula lab film --do "click #open" --ms 600
```

Run `bun run hula lab` for every option.

## Commands

| Command | Shows |
| --- | --- |
| `open` | The first screen, printed output, findings and CSS without an effect |
| `act` | The screen, or one element, after pointer and keyboard steps, with what appeared or left |
| `look` | A picture, zoomed up to 8 times, with findings marked on request |
| `film` | Labelled frames, measured curves and motion faults, for 50 to 5000 ms and 2 to 24 frames |
| `inspect` | The layout as a tree, with fractional positions, colors and type |
| `check` | One picture with every size, findings for each and the values in use |
| `guide` | [design](guide/design.md), [pixels](guide/pixels.md), [motion](guide/motion.md) or [css](guide/css.md) |

The interface settles after each step. A `wait` is exact: nothing settles before or after it. So `click #buy; wait 100; click #tires` tests an interruption, and `click #buy; wait 100` pictures that moment.

## Follow a call

1. [lab.mjs](lab.mjs) holds one open preview. The [command](../commands/lab.mjs) and the [MCP tools](tools.mjs) share it. It restyles after a CSS edit and reopens after a code edit.
2. [project.mjs](project.mjs) finds the entry and compiles it with the project’s own TypeScript. It writes nothing to the project. [pausable.mjs](pausable.mjs) lets functions that wait pause and continue on the lab’s clock, also through props, other files and `pcall`. [css.mjs](css.mjs) lists CSS that Hula ignores.
3. `out/runtime.mjs` runs the client in a worker thread. `pnpm build:lab` builds it from the [emulator lab](https://github.com/krno-net/Hula/blob/main/packages/emulator/lab/README.md).
4. [steps.mjs](steps.mjs) reads input steps. [motion.mjs](motion.mjs) measures films. [review.mjs](review.mjs) checks still screens. All three are pure.
5. [sheet.mjs](sheet.mjs) lays out the frames, and [browser.mjs](browser.mjs) takes the picture with a local Chromium.

## Limits and safety

- **Project code runs on your computer.** It runs in a worker with an empty environment and is stopped after a minute without an answer. A worker is not a security boundary, so open only projects you trust.
- **Pictures need Chromium, Chrome, Edge or Brave.** Set `CHROMIUM_BIN` to choose one. Without a browser, every command still returns text. The page runs no project code and loads nothing from the network. Its profile folder is removed when the lab closes.
- **Images** come from Roblox’s public thumbnail service by asset ID and are cached in `node_modules/.cache/hula/lab`. Set `HULA_LAB_OFFLINE=1` to skip them.
- **Fonts** come from an installed Roblox Studio, or from the system when there is none. Set `HULA_FONTS` to another folder. Hula ships no fonts.
- **Findings are hints.** They skip what they cannot judge, such as text over a photo. Put `aria-hidden="true"` on decoration to leave it out of the motion, spacing and pixel findings. Fractions are reported at whole scales only.
- **Waits** cannot be resumed in a component body, a method or a default export. The output says when that happened. A callback given to an array method such as `forEach` pauses by itself, so the loop does not wait for it as Luau would.
- **Not covered.** Frame rate, final letter shapes, 3D content, sounds and server code need Studio.

Test with `node --test packages/cli/lab.test.mjs` after `pnpm build:lab`.
