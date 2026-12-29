# Component registry

The [theme](theme.css) defines the light palette at the root. Apply `.dark` or `.light` to change the palette for a subtree, including inside a dark Studio preview.

Run `bun run add theme sidebar` in a Hula app to copy the [theme](theme.css), [sidebar styles](components/sidebar.css) and [sidebar controls](ui/sidebar.tsx). The [add command](../commands/add.mjs) pairs CSS and TSX by filename. It preserves existing files unless you pass `--overwrite`.

[Styles](components/README.md) include shadcn-html CSS and Hula-specific rules. See the upstream [revision](SOURCE) and [license](LICENSE-shadcn-html). [Interactive parts](ui/README.md) use Hula and Roblox React. Each item can be copied independently.

Run `node --test --test-name-pattern='^hula add ' packages/cli/cli.test.mjs` from the source root to check the copied files.
