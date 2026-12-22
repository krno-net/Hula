# Contributing to Hula

Thank you for your interest in Hula.

## License Notice

Hula is source-available under an All Rights Reserved license (see [LICENSE](LICENSE)). Downloading and running unmodified Hula to build your own Roblox projects is permitted, while copying, modifying, redistributing, creating derivative works, or publishing modified forks requires prior written permission.

Please open an issue first to discuss bug reports, feature requests, or proposed changes before investing time in a patch. Any contribution submitted and accepted by the maintainers is licensed to the copyright holder under the terms of [LICENSE](LICENSE).

## Reporting Bugs

When opening an issue, include:

- Hula version or commit SHA.
- Tool versions (`node`, `pnpm`, `bun`, `rojo`, and Roblox Studio where applicable).
- A minimal TSX + CSS reproduction.
- Expected behavior versus actual behavior (including Studio Output or headless test logs).

## Local Development and Verification

If you have permission to work on Hula source locally:

1. Install dependencies and build:
   ```sh
   pnpm install
   pnpm build
   ```
2. Run the [architecture and Studio checks](docs/ARCHITECTURE.md#verification) and the test suite. Put `luau-compile`, `luau` and `rojo` on your PATH first.
   ```sh
   pnpm check:architecture
   pnpm check:studio
   pnpm test
   ```
3. Run the local dev server tests when touching `packages/cloud`:
   ```sh
   pnpm test:cloud
   ```
4. Keep HTML, CSS, attribute, and icon behavior aligned with [docs/WEB_PARITY_SPEC.md](docs/WEB_PARITY_SPEC.md).
5. Keep changes focused, avoid breaking Roblox GUI invariants (such as placing scale-sized children inside `AutomaticSize` parents or relying on `setfenv`), and include regression tests for bug fixes.
6. For UI changes, review the rendered result before reporting visual success. Follow the [Agent Update review workflow](docs/AGENT_UPDATE.md#review-an-edit), including a narrow viewport and the affected interactive states. Identify whether evidence came from Studio, a viewport mirror or the emulator. If visual review was unavailable, report that gap.
