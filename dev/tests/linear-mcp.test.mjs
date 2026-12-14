#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import test from "node:test";

const fixturePath = fileURLToPath(import.meta.url);
const request = { tool: "list_teams", arguments: { limit: 1 } };
const result = { content: [{ type: "text", text: '{"teams":[]}' }], isError: false, structuredContent: { teams: [] } };

if (["--fake-app-server", "app-server"].includes(process.argv[2])) {
  await fakeServer(process.argv[3] === "--stdio" ? "success" : process.argv[3]);
} else {
  const { callLinearTool } = await import("../../scripts/linear-mcp.mjs");

  test("returns the raw tool result through an initialized ephemeral thread and closes its child", async () => {
    const transport = fakeTransport("success");
    assert.deepEqual(await callLinearTool(request, transport.options), result);
    transport.assertClosed();
  });

  test("accepts the runtime response with no isError flag", async () => {
    const transport = fakeTransport("no-error-flag");
    const { isError, ...expected } = result;
    assert.deepEqual(await callLinearTool(request, transport.options), expected);
    transport.assertClosed();
  });

  test("defaults missing arguments and accepts the official endpoint compatibility field", async () => {
    const transport = fakeTransport("default-arguments");
    assert.deepEqual(await callLinearTool({ tool: "list_teams", server: "linear", endpoint: "https://mcp.linear.app/mcp" }, transport.options), result);
    transport.assertClosed();
  });

  test("rejects invalid requests before spawning a process", async () => {
    const invalid = [
      null, [], {}, { tool: "bad tool" }, { tool: "list_teams", arguments: [] },
      { tool: "list_teams", arguments: null }, { ...request, server: "other" },
      { ...request, endpoint: "https://example.invalid" }, { ...request, token: "PRIVATE" },
      { tool: "list_teams", arguments: { value: "a".repeat(1_048_576) } },
    ];
    for (const value of invalid) {
      let spawned = false;
      await assert.rejects(callLinearTool(value, { spawnProcess() { spawned = true; throw new Error("unexpected spawn"); } }));
      assert.equal(spawned, false, "invalid input must fail before spawning");
    }
    for (const timeoutMs of [0, 249, 120_001, NaN]) {
      let spawned = false;
      await assert.rejects(callLinearTool(request, { timeoutMs, spawnProcess() { spawned = true; throw new Error("unexpected spawn"); } }), /must be an integer/);
      assert.equal(spawned, false, "invalid timeout must fail before spawning");
    }
  });

  test("suppresses synchronous and asynchronous spawn error details", async () => {
    await assert.rejects(callLinearTool(request, { spawnProcess() { throw new Error("PRIVATE"); } }), /^Error: app-server could not be started$/);
    await assert.rejects(callLinearTool(request, { command: "/nonexistent/PRIVATE/codex" }), /^Error: app-server process or stream failed$/);
  });

  for (const [mode, expected] of [
    ["malformed-json", /malformed JSON/],
    ["malformed-message", /malformed message/],
    ["unexpected-id", /unexpected message/],
    ["server-request", /unexpected message/],
    ["both-result-error", /unexpected message/],
    ["rpc-error", /^Error: app-server RPC request failed$/],
    ["tool-error", /^Error: Linear MCP tool returned isError=true$/],
    ["malformed-result", /malformed result/],
    ["bad-error-flag", /malformed result/],
    ["missing-thread", /ephemeral thread ID/],
    ["early-exit", /exited before replying/],
    ["oversized-output", /4 MiB limit/],
    ["many-notifications", /4 MiB limit/],
    ["timeout", /timed out/],
    ["slow-handshake", /timed out/],
    ["ignore-term", /timed out/],
  ]) {
    test(`fails safely and closes the child on ${mode}`, async () => {
      const transport = fakeTransport(mode, ["timeout", "slow-handshake", "ignore-term"].includes(mode) ? 250 : 2_000);
      await assert.rejects(callLinearTool(request, transport.options), expected);
      transport.assertClosed();
    });
  }

  test("accepts notifications and fragmented replies while discarding private upstream stderr", async () => {
    const transport = fakeTransport("notifications");
    assert.deepEqual(await callLinearTool(request, transport.options), result);
    transport.assertClosed();
  });

  test("CLI returns raw JSON and exits promptly with the executable override", async () => {
    const output = await runCli(JSON.stringify(request), { CLOWDER_LINEAR_CODEX_BIN: fixturePath });
    assert.equal(output.code, 0);
    assert.equal(output.stderr, "");
    assert.deepEqual(JSON.parse(output.stdout), result);
  });

  test("CLI validation and process failures use nonzero status without private input or command details", async () => {
    for (const input of ['{"tool":"PRIVATE",', '{"arguments":{}}', "a".repeat(1_048_577), ""]) {
      const output = await runCli(input, { CLOWDER_LINEAR_CODEX_BIN: "/nonexistent/PRIVATE/codex" });
      assert.equal(output.code, 1);
      assert.equal(output.stdout, "");
      assert.doesNotMatch(output.stderr, /PRIVATE/);
    }
    const output = await runCli(JSON.stringify(request), { CLOWDER_LINEAR_CODEX_BIN: "/nonexistent/PRIVATE/codex" });
    assert.equal(output.code, 1);
    assert.doesNotMatch(output.stderr, /PRIVATE/);
  });

  test("CLI bounds waiting for input EOF", async () => {
    const output = await runCli("", { CLOWDER_LINEAR_MCP_TIMEOUT_MS: "250" }, false);
    assert.equal(output.code, 1);
    assert.match(output.stderr, /request input timed out/);
  });

  test("aborting a call closes its child and clears its deadline", async () => {
    const controller = new AbortController();
    const transport = fakeTransport("timeout");
    const pending = callLinearTool(request, { ...transport.options, signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, /interrupted/);
    transport.assertClosed();
  });

  test("rejects unexpected output after a tool response instead of reporting success", async () => {
    const transport = fakeTransport("trailing-message");
    await assert.rejects(callLinearTool(request, transport.options), /unexpected message/);
    transport.assertClosed();
  });
}

function fakeTransport(mode, timeoutMs = 2_000) {
  let child;
  return {
    options: {
      timeoutMs,
      spawnProcess(command, args, options) {
        assert.equal(command, "codex");
        assert.deepEqual(args, ["app-server", "--stdio"]);
        assert.equal(options.shell, false);
        assert.deepEqual(options.stdio, ["pipe", "pipe", "ignore"]);
        child = spawn(process.execPath, [fixturePath, "--fake-app-server", mode], options);
        return child;
      },
    },
    assertClosed() {
      assert.ok(child);
      assert.ok(child.exitCode !== null || child.signalCode !== null, "app-server child must be reaped before returning");
    },
  };
}

async function fakeServer(mode) {
  if (mode === "early-exit") process.exit(7);
  if (mode === "ignore-term") {
    process.on("SIGTERM", () => {});
    setInterval(() => {}, 10_000);
  }
  let step = 0;
  const input = createInterface({ input: process.stdin });
  for await (const line of input) {
    const message = JSON.parse(line);
    if (step === 0) {
      assert.equal(message.method, "initialize");
      assert.deepEqual(message.params, { clientInfo: { name: "clowder", version: "0.1.0" }, capabilities: { experimentalApi: true } });
      if (["timeout", "ignore-term"].includes(mode)) continue;
      if (mode === "notifications") {
        writeSync(2, "PRIVATE".repeat(1_048_576));
        process.stdout.write('{"method":"mcpServer/statusUpdated","params":{}}\n');
      }
      if (mode === "slow-handshake") await new Promise((resolve) => setTimeout(resolve, 150));
      reply(message.id, {});
    } else if (step === 1) {
      assert.deepEqual(message, { method: "initialized" });
    } else if (step === 2) {
      assert.equal(message.method, "thread/start");
      assert.deepEqual(message.params, { cwd: process.cwd(), ephemeral: true });
      if (mode === "slow-handshake") await new Promise((resolve) => setTimeout(resolve, 150));
      reply(message.id, mode === "missing-thread" ? {} : { thread: { id: "fake-thread" } });
    } else if (step === 3) {
      assert.equal(message.method, "mcpServer/tool/call");
      assert.deepEqual(message.params, { server: "linear", threadId: "fake-thread", tool: "list_teams", arguments: mode === "default-arguments" ? {} : { limit: 1 } });
      if (mode === "malformed-json") process.stdout.write("PRIVATE invalid json\n");
      else if (mode === "malformed-message") process.stdout.write("null\n");
      else if (mode === "unexpected-id") reply(999, {});
      else if (mode === "server-request") process.stdout.write(JSON.stringify({ id: message.id, method: "item/tool/requestUserInput", params: { text: "PRIVATE" } }) + "\n");
      else if (mode === "both-result-error") process.stdout.write(JSON.stringify({ id: message.id, result, error: { message: "PRIVATE" } }) + "\n");
      else if (mode === "rpc-error") process.stdout.write(JSON.stringify({ id: message.id, error: { code: -32000, message: "PRIVATE", data: "PRIVATE" } }) + "\n");
      else if (mode === "no-error-flag") {
        const { isError, ...withoutFlag } = result;
        reply(message.id, withoutFlag);
      }
      else if (mode === "tool-error") reply(message.id, { content: [{ type: "text", text: "PRIVATE" }], isError: true });
      else if (mode === "malformed-result") reply(message.id, { structuredContent: {} });
      else if (mode === "bad-error-flag") reply(message.id, { content: [], isError: "PRIVATE" });
      else if (mode === "oversized-output") process.stdout.write("a".repeat(4 * 1_048_576 + 1));
      else if (mode === "many-notifications") {
        for (let index = 0; index < 5; index += 1) {
          process.stdout.write(JSON.stringify({ method: "notification", params: "a".repeat(1_048_576) }) + "\n");
        }
      } else if (mode === "notifications") {
        const line = JSON.stringify({ id: message.id, result });
        process.stdout.write(line.slice(0, 10));
        await new Promise((resolve) => setTimeout(resolve, 10));
        process.stdout.write(line.slice(10) + "\n");
      } else if (mode === "trailing-message") {
        process.stdout.write(`${JSON.stringify({ id: message.id, result })}\n${JSON.stringify({ id: 999, result: {} })}\n`);
      } else {
        reply(message.id, result);
      }
    } else {
      assert.fail("bridge must not start a model turn or make additional calls");
    }
    step += 1;
  }
}

function reply(id, value) {
  process.stdout.write(`${JSON.stringify({ id, result: value })}\n`);
}

async function runCli(input, overrides, end = true) {
  const cli = spawn(process.execPath, [fileURLToPath(new URL("../../scripts/linear-mcp.mjs", import.meta.url))], {
    env: { ...process.env, CLOWDER_LINEAR_MCP_TIMEOUT_MS: "2000", ...overrides },
    stdio: ["pipe", "pipe", "pipe"],
    timeout: 3_000,
  });
  let stdout = "";
  let stderr = "";
  cli.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  cli.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  cli.stdin.on("error", () => {});
  const closed = new Promise((resolve, reject) => {
    cli.on("error", reject);
    cli.on("close", (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
  if (end) cli.stdin.end(input);
  else cli.stdin.write(input);
  return closed;
}
