# CLI commands

The [entry point](../hula.mjs) loads project settings and supplies update notices. Follow the command to the module that performs the work.

- [add.mjs](add.mjs) pairs CSS and TSX files by name and validates [registry](../registry/README.md) entries before copying styles and components. It copies an icon set when you name it, as in `icons/lucide`. `--all` leaves icon sets out.
- [dev.mjs](dev.mjs) coordinates `dev`, `stop`, `restart`, `status` and `doctor`. It preserves custom app scripts.
- [lab.mjs](lab.mjs) reads `hula lab` options, runs one call of the [agent lab](../lab/README.md) and saves its picture.

See [development sessions](../dev/README.md) for process ownership and crash recovery.
