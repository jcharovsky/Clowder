#!/usr/bin/env node

/* One deterministic MCP call using Codex's installed authentication, without a model turn. */
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_INPUT_BYTES = 1_048_576;
const MAX_OUTPUT_BYTES = 4 * 1_048_576;

// The injectable process boundary lets protocol tests use a local JSONL server.
export async function callLinearTool(request, {
  spawnProcess = spawn,
  command = "codex",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  cwd = process.cwd(),
  signal,
} = {}) {
  validateRequest(request);
  validateTimeout(timeoutMs);
  if (signal?.aborted) throw new Error("bridge interrupted");
  let child;
  let protocol;
  try {
    try {
      child = spawnProcess(command, ["app-server", "--stdio"], {
        cwd,
        stdio: ["pipe", "pipe", "ignore"],
        shell: false,
      });
    } catch {
      throw new Error("app-server could not be started");
    }
    protocol = new AppServer(child, timeoutMs, signal);
    await protocol.call("initialize", {
      clientInfo: { name: "clowder", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    });
    protocol.write({ method: "initialized" });
    const started = await protocol.call("thread/start", { cwd, ephemeral: true });
    const threadId = started?.thread?.id;
    if (typeof threadId !== "string" || !threadId) throw new Error("app-server did not return an ephemeral thread ID");
    const result = await protocol.call("mcpServer/tool/call", {
      server: request.server ?? "linear",
      threadId,
      tool: request.tool,
      arguments: request.arguments ?? {},
    });
    if (protocol.failure) throw protocol.failure;
    if (!isObject(result) || !Array.isArray(result.content)
      || (result.isError !== undefined && result.isError !== null && typeof result.isError !== "boolean")) {
      throw new Error("Linear MCP returned a malformed result");
    }
    if (result.isError === true) throw new Error("Linear MCP tool returned isError=true");
    return result;
  } finally {
    if (protocol) await protocol.close();
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateRequest(request) {
  if (!isObject(request)) throw new Error("request must be a JSON object");
  if (Object.keys(request).some((key) => !["tool", "arguments", "server", "endpoint"].includes(key))) {
    throw new Error("request contains unsupported fields");
  }
  if (request.server !== undefined && request.server !== "linear") throw new Error("Linear MCP bridge only accepts the configured linear server");
  if (request.endpoint !== undefined && request.endpoint !== "https://mcp.linear.app/mcp") throw new Error("Linear MCP endpoint must be https://mcp.linear.app/mcp");
  if (typeof request.tool !== "string" || !/^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(request.tool)) throw new Error("request must contain a valid Linear MCP tool name");
  if (request.arguments !== undefined && !isObject(request.arguments)) throw new Error("request.arguments must be an object");
  let serialized;
  try { serialized = JSON.stringify(request); } catch { throw new Error("request must be JSON serializable"); }
  if (Buffer.byteLength(serialized) > MAX_INPUT_BYTES) throw new Error("request exceeds the 1 MiB input limit");
}

function validateTimeout(value) {
  if (!Number.isInteger(value) || value < 250 || value > 120_000) {
    throw new Error("CLOWDER_LINEAR_MCP_TIMEOUT_MS must be an integer between 250 and 120000");
  }
}

class AppServer {
  constructor(child, timeoutMs, signal) {
    this.child = child;
    this.signal = signal;
    this.onAbort = () => this.fail(new Error("bridge interrupted"));
    this.pending = null;
    this.nextId = 1;
    this.buffer = "";
    this.outputBytes = 0;
    this.failure = null;
    this.closed = false;
    this.onData = (chunk) => this.receive(chunk);
    this.onError = () => this.fail(new Error("app-server process or stream failed"));
    this.onExit = () => this.fail(new Error("app-server exited before replying"));
    this.onClose = () => { this.closed = true; this.resolveClosed(); };
    this.closedPromise = new Promise((resolve) => { this.resolveClosed = resolve; });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", this.onData);
    child.stdout.on("error", this.onError);
    child.stdin.on("error", this.onError);
    child.on("error", this.onError);
    child.on("exit", this.onExit);
    child.on("close", this.onClose);
    this.timer = setTimeout(() => this.fail(new Error("app-server operation timed out")), timeoutMs);
    signal?.addEventListener("abort", this.onAbort, { once: true });
    if (signal?.aborted) this.onAbort();
  }

  call(method, params) {
    if (this.failure) return Promise.reject(this.failure);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending = { id, resolve, reject };
      this.write({ id, method, params });
    });
  }

  write(message) {
    if (this.failure) throw this.failure;
    if (!this.child.stdin.writable) throw new Error("app-server stdin is not writable");
    try {
      this.child.stdin.write(`${JSON.stringify(message)}\n`, (error) => {
        if (error) this.onError();
      });
    } catch {
      this.onError();
    }
  }

  receive(chunk) {
    if (this.failure) return;
    this.outputBytes += Buffer.byteLength(chunk);
    if (this.outputBytes > MAX_OUTPUT_BYTES) {
      this.fail(new Error("app-server output exceeds the 4 MiB limit"));
      return;
    }
    this.buffer += chunk;
    let newline;
    while ((newline = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch {
        this.fail(new Error("app-server emitted malformed JSON"));
        return;
      }
      if (!isObject(message)) {
        this.fail(new Error("app-server emitted a malformed message"));
        return;
      }
      if (!Object.hasOwn(message, "id") && typeof message.method === "string") continue;
      if (!this.pending || message.id !== this.pending.id || Object.hasOwn(message, "method")
        || Object.hasOwn(message, "result") === Object.hasOwn(message, "error")) {
        this.fail(new Error("app-server emitted an unexpected message"));
        return;
      }
      if (Object.hasOwn(message, "error")) {
        this.fail(new Error("app-server RPC request failed"));
        return;
      }
      const pending = this.pending;
      this.pending = null;
      pending.resolve(message.result);
    }
  }

  fail(error) {
    this.failure ??= error;
    this.pending?.reject(this.failure);
    this.pending = null;
  }

  async close() {
    clearTimeout(this.timer);
    this.signal?.removeEventListener("abort", this.onAbort);
    this.fail(new Error("app-server is closing"));
    if (!this.closed) {
      this.child.stdin.destroy();
      this.child.kill("SIGTERM");
      if (!await this.waitForClose(250)) {
        this.child.kill("SIGKILL");
        if (!await this.waitForClose(1_000)) throw new Error("app-server cleanup timed out");
      }
    }
    this.child.stdout.removeListener("data", this.onData);
    this.child.stdout.removeListener("error", this.onError);
    this.child.stdin.removeListener("error", this.onError);
    this.child.removeListener("error", this.onError);
    this.child.removeListener("exit", this.onExit);
    this.child.removeListener("close", this.onClose);
  }

  async waitForClose(ms) {
    let timer;
    try {
      return await Promise.race([
        this.closedPromise.then(() => true),
        new Promise((resolve) => { timer = setTimeout(() => resolve(false), ms); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}

async function readRequest(timeoutMs, signal) {
  let timer;
  const chunks = [];
  let size = 0;
  const onAbort = () => process.stdin.destroy(new Error("bridge interrupted"));
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    if (signal.aborted) throw new Error("bridge interrupted");
    timer = setTimeout(() => process.stdin.destroy(new Error("request input timed out")), timeoutMs);
    for await (const chunk of process.stdin) {
      size += Buffer.byteLength(chunk);
      if (size > MAX_INPUT_BYTES) throw new Error("request exceeds the 1 MiB input limit");
      chunks.push(chunk);
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
  const input = Buffer.concat(chunks).toString("utf8").trim();
  if (!input) throw new Error("request is empty");
  try { return JSON.parse(input); } catch { throw new Error("request is not valid JSON"); }
}

async function main() {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    const configuredTimeout = process.env.CLOWDER_LINEAR_MCP_TIMEOUT_MS;
    const timeoutMs = configuredTimeout === undefined || configuredTimeout === "" ? DEFAULT_TIMEOUT_MS : Number(configuredTimeout);
    validateTimeout(timeoutMs);
    const request = await readRequest(timeoutMs, controller.signal);
    const result = await callLinearTool(request, {
      command: process.env.CLOWDER_LINEAR_CODEX_BIN || "codex",
      timeoutMs,
      signal: controller.signal,
    });
    await new Promise((resolve, reject) => {
      process.stdout.write(`${JSON.stringify(result)}\n`, (error) => error ? reject(new Error("could not write bridge result")) : resolve());
    });
  } catch (error) {
    process.stderr.write(`clowder: Linear MCP bridge: ${error.message}\n`);
    process.exitCode = 1;
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
