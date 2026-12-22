# Contributing to Hula

Open an issue to discuss a bug, feature request or proposed change before investing time in a patch. For vulnerabilities, follow the [private reporting process](SECURITY.md#reporting-a-vulnerability).

## License notice

Hula is source-available under an All Rights Reserved license (see [LICENSE](LICENSE)). Downloading and running unmodified Hula to build your own Roblox projects is permitted, while copying, modifying, redistributing, creating derivative works, or publishing modified forks requires prior written permission.

Any contribution submitted and accepted by the maintainers is licensed to the copyright holder under the terms of [LICENSE](LICENSE).

## Reporting bugs

Include the following details so others can reproduce the problem.

- Hula version or commit SHA.
- Tool versions (`node`, `pnpm`, `bun`, `rojo`, and Roblox Studio where applicable).
- A minimal TSX + CSS reproduction.
- Expected behavior versus actual behavior (including Studio Output or headless test logs).

## Local development and verification

If you have permission to work on Hula source locally, run the checks from the repository root. Put `luau-compile`, `luau` and `rojo` on `PATH` first.

```sh
pnpm install
pnpm build
pnpm check:architecture
pnpm check:studio
pnpm test
```

Run `pnpm test:cloud` for changes to `packages/cloud`. See the [verification guide](docs/ARCHITECTURE.md#verification) for the scope of each check.

## Review a change

- Keep HTML, CSS, attributes and icons aligned with the [web parity specification](docs/WEB_PARITY_SPEC.md).
- Include a regression test for each bug fix. Avoid scale-sized children inside `AutomaticSize` parents and dependencies on `setfenv`.
- Follow the [Agent Update review workflow](docs/AGENT_UPDATE.md#review-an-edit) for UI changes. Check [text fit](docs/TYPOGRAPHY.md#check-the-result-in-studio), a narrow viewport and the affected interactive states.
- Report whether you checked Studio, a viewport mirror or the emulator. Identify any missing visual checks.
