# Agent commands

[agent.mjs](agent.mjs) and [agent-mcp.mjs](agent-mcp.mjs) validate commands using the same [protocol](../protocol.json). [agent-flows.mjs](agent-flows.mjs) owns recording and playback. [watch.mjs](watch.mjs) schedules comparisons. [agent-report.mjs](agent-report.mjs) validates and compares layouts, and [agent-image.mjs](agent-image.mjs) encodes screenshots. Only the [bridge](../bridge/README.md) handles Studio transport.
