# Security Policy

## Supported Versions

Security fixes are provided for the latest release on `main`:

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a Vulnerability

Please do not open a public GitHub issue for security vulnerabilities.

Report vulnerabilities privately using GitHub Security Advisories (**Security -> Advisories -> Report a vulnerability**) in this repository.

Include as much of the following as you can:

- The affected package (`packages/core`, `packages/cli`, or `packages/cloud`) and version or commit SHA.
- Clear reproduction steps or a minimal proof of concept.
- Expected impact and any suggested mitigation.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.

## Scope and Deployment Boundaries

- **In scope:** `@hula/core` CSS/HTML parsing and runtime safety, `hula` CLI path handling and Luau bundler output (`packages/cli`), and bundled dependency security.
- **Local development only (`packages/cloud`):** `@hula/cloud` (`pnpm cloud`, `pnpm cloud:mcp`) is strictly a local development tool designed to bind to `127.0.0.1` on a developer workstation. It is not hardened for multi-tenant hosting or public internet exposure, and running it on a public interface is unsupported.
