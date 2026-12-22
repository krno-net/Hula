# Agent commands

## Route a command

[agent.mjs](agent.mjs) reads CLI arguments. [agent-mcp.mjs](agent-mcp.mjs) accepts named MCP fields. The [protocol adapter](../protocol.mjs) validates both against the same [command definitions](../protocol.json).

Local handlers run in Node. Only declared Studio actions can cross the [bridge](../bridge/README.md).

## Review a result

- [agent-report.mjs](agent-report.mjs) validates layouts and checks text fit, clipping and layout changes.
- [agent-image.mjs](agent-image.mjs) encodes screenshots.
- [evidence.mjs](evidence.mjs) validates saved layouts and pairs them with optional PNGs. It stages a capture in a spare slot and replaces `history.json` only after writing all the files. The index names the two retained slots.
- [watch.mjs](watch.mjs) schedules comparisons after local edits.
- [agent-flows.mjs](agent-flows.mjs) owns recording and playback.
