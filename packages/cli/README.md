# Hula CLI and Bun initializer

Command-line scaffolding, component registry, and single-file Luau bundler for Hula projects.

## Create a project

With the published initializer and matching GitHub Release, use a new or empty directory.

```sh
bun create hula@latest my-game
cd my-game
bun install
bun dev
```

Install Node.js 20+ and put Rojo on your PATH for live sync. Use `bun run build` to build a place. For a library, add `--module` to the creation command and use `bun run export`.

In the source checkout, build the core and run `bun run create-hula ../my-game` from the repository root. This uses local links. Run `bun run pack:create` to build `dist/create-hula.tgz` without publishing it.

## Source layout

| Path | What it holds |
|---|---|
| [hula.mjs](hula.mjs) | CLI entry point (`init`/`create`, `add`, `update`, `dev`, `build`, `export`, `--version`) |
| [dev.mjs](dev.mjs) | Compile missing output before starting the TypeScript watcher and Rojo server |
| [create-hula.mjs](create-hula.mjs) | Bun entry point, destination checks and next steps for apps and modules |
| [pack-create.mjs](pack-create.mjs) | Build the standalone initializer from the CLI version, starter styles, licenses and shared scaffolder |
| [create-hula.test.mjs](create-hula.test.mjs) | Run Bun against a temporary loopback registry serving only the locally packed initializer |
| [scaffold.mjs](scaffold.mjs) | Project scaffolding templates (`package.json` pinned to GitHub Release tarballs or `--local` links, `tsconfig.json`, `default.project.json`, `hula.json`, starter TSX/CSS) |
| [updater.mjs](updater.mjs) | Semver comparison, 24h cached GitHub Releases update check, and pinned tarball project updater (`krno-net/Hula`) |
| [bundle.mjs](bundle.mjs) | Rojo-compatible virtual tree walker emitting single-file, runtime-only, or user-chunk Luau bundles (`exportBundle`, `exportRuntimeBundle`, `exportUserAppBundle`) |
| [cli.test.mjs](cli.test.mjs) | Unit and integration tests for `init`, `--local`, `--version`, cached update checks, and `hula update` |
| [registry/](registry/theme.css) | Base `theme.css`, component CSS sheets (`registry/components/`), and interactive TSX components (`registry/ui/`) |
