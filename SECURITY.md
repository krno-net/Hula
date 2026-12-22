# Security policy

## Supported versions

Security fixes are provided for the latest release on `main`.

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a vulnerability

Please do not open a public GitHub issue for security vulnerabilities.

Report vulnerabilities privately using GitHub Security Advisories (**Security → Advisories → Report a vulnerability**) in this repository.

Include as many of these details as you can.

- The affected package (`packages/core`, `packages/cli`, or `packages/cloud`) and version or commit SHA.
- Clear reproduction steps or a minimal proof of concept.
- Expected impact and any suggested mitigation.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.

## Scope and deployment boundaries

The reporting scope includes the following areas.

- **Core** · CSS and HTML parsing and runtime safety in `@hula/core`
- **CLI** · Path handling and Luau bundler output in `packages/cli`
- **Dependencies** · Security of bundled dependencies

### Local development only

[Hula Cloud](packages/cloud/README.md) runs on a developer workstation. Both `pnpm cloud` and `pnpm cloud:mcp` are local development tools. Keep the listener on `127.0.0.1`. Public interfaces, multi-tenant hosting and internet exposure are unsupported.
