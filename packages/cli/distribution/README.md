# Distribution

## Export Luau

[bundle.mjs](bundle.mjs) builds the virtual Rojo tree. Use `hula export` for a single file or split the output with `--runtime` and `--app`.

## Update a project

[updater.mjs](updater.mjs) resolves GitHub release assets, compares versions and updates package pins. The standalone initializer ships the same module so generated projects use matching release URLs.
