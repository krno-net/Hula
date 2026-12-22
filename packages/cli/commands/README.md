# CLI commands

The [entry point](../hula.mjs) loads project settings and supplies update notices. Follow the command to the module that performs the work.

- [add.mjs](add.mjs) validates registry entries before copying styles and components.
- [dev.mjs](dev.mjs) coordinates `dev`, `stop`, `restart`, `status` and `doctor`. It preserves custom app scripts.

See [development sessions](../dev/README.md) for process ownership and crash recovery.
