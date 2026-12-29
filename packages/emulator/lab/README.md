# Lab runtime

One emulated Roblox client that a host drives with messages. The [agent lab](../../cli/lab/README.md) starts it in a worker thread.

- [runtime.ts](runtime.ts) opens a project, plays steps, records films and answers with nodes and HTML.
- [project.ts](project.ts) evaluates compiled modules and mounts stylesheets. An edit updates them in place.
- [promise.ts](promise.ts) is the `Promise` that project code and `async` functions use, on virtual time. It also runs the calls that can pause.
- [input.ts](input.ts) turns steps into the pointer and keyboard events Roblox sends. Clipping, stacking order and input sinking decide what a click reaches.
- [read.ts](read.ts) records each visible object with its element name, position, paint and drawing order.
- [fonts.ts](fonts.ts) measures text with the font files the host passes in.
- [build.ts](build.ts) bundles everything into `packages/cli/lab/out/runtime.mjs`. Run it with `pnpm build:lab`.

Time is virtual. A film steps the [scheduler](../src/scheduler.ts) and the [tweens](../src/tween.ts) one frame at a time, so the same steps give the same frames on every computer.
