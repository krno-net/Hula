# Working on this Hula module

This project exports a reusable Luau library. Read `hula.json`, `package.json` and `default.project.json`. Start at `src/shared/index.tsx` and the configured styles directory, normally `src/shared/styles`. Edit source under `src/` and leave compiler output alone.

## Build the library

- Check the [supported HTML and CSS](https://github.com/krno-net/Hula/blob/main/docs/WEB_PARITY_SPEC.md) before using browser features.
- Use the project’s package manager. In a fresh Bun project, run `bun install` with permission. Run `bun run export` to compile and bundle the library. Check the reported output and test the public API from a consuming app.

## See components without Studio

The [lab](https://github.com/krno-net/Hula/blob/main/packages/cli/lab/README.md) in Hula v0.6.0 or newer shows a component, clicks it and films its motion. Export an `App` that renders the component with sample data from any TSX file under `src`, then run `bun run hula lab open --entry src/shared/Example`. Read `bun run hula lab guide design` and the `pixels`, `motion` and `css` guides before you design.

## Test in a host app

- A module has no client preview entry. For hot reload, use a trusted Hula app that imports the library and renders a representative component. Follow the [Studio preview guide](https://github.com/krno-net/Hula/blob/main/docs/STUDIO_PREVIEW.md) in that app. Run `bun dev` there and connect Rojo. Rebuild the library as needed. Restart Studio if the shared module remains cached.
- Verify interaction, layout and [text fit](https://github.com/krno-net/Hula/blob/main/docs/TYPOGRAPHY.md) in the consuming app, including a narrow viewport and long labels. Report export success and visual checks separately. If no host app is available, say what remains unverified.
- If this project already uses [Hula Cloud hot reload](https://github.com/krno-net/Hula/blob/main/docs/AGENT_UPDATE.md#hula-cloud-hot-reload), use its MCP tools to inspect the running client’s latest layout. The loader requires a trusted runtime with `loadstring`. Use the host app workflow when that is unavailable. Publishing a build requires authorization.
