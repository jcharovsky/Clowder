# Linear MCP bridge

The bridge sends one deterministic tool call through the installed Codex app-server and its existing Linear OAuth connection. It does not start a model turn or copy credentials. The configured `linear` MCP server must point to `https://mcp.linear.app/mcp`, with endpoint and authentication checks owned by doctor.

The CLI accepts one JSON object on stdin:

```json
{"tool":"list_teams","arguments":{"limit":1},"server":"linear"}
```

`server` defaults to `linear`, and `arguments` defaults to `{}`. The optional compatibility field `endpoint` accepts only the official endpoint. Unknown top-level fields are rejected. Success writes the raw MCP result as one JSON line, preserving `content`, optional `isError`, and `structuredContent`. The provider adapter owns parsing JSON strings inside text content. Failure writes a short diagnostic to stderr and exits nonzero, without upstream stderr, RPC bodies, or tool error content.

The process protocol is:

1. Start `codex app-server --stdio` without a shell.
2. Send `initialize` with `clientInfo: {name: "clowder", version: "0.1.0"}` and `capabilities: {experimentalApi: true}`.
3. Send the `initialized` notification.
4. Send `thread/start` with the current repository directory and `ephemeral: true`.
5. Send `mcpServer/tool/call` with `server`, the returned `threadId`, `tool`, and `arguments`.
6. Close and reap the child before returning the result or failure.

Input is capped at 1 MiB, and cumulative app-server stdout is capped at 4 MiB. Input collection and the complete protocol sequence each have a 30 second deadline. `CLOWDER_LINEAR_MCP_TIMEOUT_MS` accepts 250 through 120000 milliseconds. Cleanup sends SIGTERM and escalates after 250 milliseconds to SIGKILL, with a further one second reaping limit. SIGINT and SIGTERM interrupt the CLI through the same cleanup path. `CLOWDER_LINEAR_CODEX_BIN` overrides the trusted Codex executable for existing CLI integrations. Tests instead inject the process boundary without changing user configuration.

## Verification evidence

The implementation uses the protocol schemas generated from installed `codex-cli 0.167.2`. This experimental method can change between Codex versions. Protocol compatibility and authenticated access require fresh verification after runtime upgrades. The bridge trusts the externally configured server identity and never implements a separate HTTP or token path.

Focused verification on 2026-11-15 used Node `v26.7.0`:

- `node --check scripts/linear-mcp.mjs` and `node --check dev/tests/linear-mcp.test.mjs` passed.
- `node --test dev/tests/linear-mcp.test.mjs` passed 27 tests with a local JSONL fake app-server.
- `bash -n dev/scripts/validate.sh` and `git diff --check` passed.

Tests cover exact initialization and tool payloads, missing optional result flags, notifications, fragmented replies, malformed and unexpected messages, RPC and tool errors, spawn failure, early exit, input/output limits, the overall deadline, interruption, privacy, and child cleanup including SIGKILL escalation. Regression tests first reproduced false success after an unexpected response and cancellation that waited for timeout, then passed after repair. The standard validation script includes the Node checks, but the full repository suite was not run for this bounded slice. These offline tests do not establish live OAuth availability or verify remote mutations.
