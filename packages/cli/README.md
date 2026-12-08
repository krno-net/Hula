# `@hula/cli`

Command-line scaffolding, component registry, and single-file Luau bundler for Hula projects.

## Layout

| Path | What it holds |
|---|---|
| [hula.mjs](hula.mjs) | CLI entry point (`init`, `add`, `export`, `dev`) |
| [scaffold.mjs](scaffold.mjs) | Project scaffolding templates (`package.json`, `tsconfig.json`, `default.project.json`, `hula.json`, starter TSX/CSS) |
| [bundle.mjs](bundle.mjs) | Rojo-compatible virtual tree walker emitting single-file, runtime-only, or user-chunk Luau bundles (`exportBundle`, `exportRuntimeBundle`, `exportUserAppBundle`) |
| [registry/](registry/theme.css) | Base `theme.css`, component CSS sheets (`registry/components/`), and interactive TSX components (`registry/ui/`) |
