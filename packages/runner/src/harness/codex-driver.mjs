#!/usr/bin/env node
// Codex driver child (the isolated process the runner spawns for a Codex
// attempt). It is NOT a pure module: it spawns the ghost MCP server and the
// `codex app-server`, and bridges their JSON-RPC conversations. The runner
// captures this process's stdout as the Raw_Log, so everything the driver
// prints to stdout is a structured JSONL record parseCodexLog reads back.
//
// The driver imports the pure helpers from the built runner dist (sibling .js
// files), so `npm --workspace @ghost-exam/runner run build` must have run
// before a live attempt. It fails closed if a required dependency (the MCP
// SDK, bwrap, the codex CLI, or a seven-tool listTools) is unavailable, and it
// never reads, copies or inspects a credential.
//
// Isolation: `codex app-server` has no --ignore-user-config, so the app-server
// runs inside a bwrap mask that overlays empty scratch over the operator's
// personal config.toml / AGENTS / skills / plugins / rules / hooks while
// leaving the subscription HOME auth untouched (never accessed).
//
// All structured stdout records use {"kind": "..."}:
//   {"kind":"model","model":...}
//   {"kind":"usage",inputTokens,cachedInputTokens,outputTokens,reasoningTokens}
//   {"kind":"tool_call",namespace,name,forwarded}
//   {"kind":"info"|"error","message":...}
//
// Exit codes: 0 only on a clean turn/completed success. A rejected request, a
// failed/nonzero turn status, a child termination or error, or a protocol
// violation exits nonzero (fail closed), after emitting a safe, actionable
// error record. The runner still captures this stdout as the Raw_Log so a
// Receipt is preserved for every attempt; the driver never hangs silently.

import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import process from "node:process";

import {
  buildDynamicToolNamespace,
  buildThreadStartParams,
  buildTurnStartParams,
  threadIdFromStartResult,
  reportedModelFromStartResult,
  readTokenUsageParams,
  interpretUnexpectedToolEvent,
  interpretTurnCompleted,
  decideToolCall,
  toToolCallResponse,
  extractCallToolText,
  CODEX_INITIALIZE_PARAMS,
} from "./codex-protocol.js";
import { buildModelCatalogFile, selectBundledModel } from "./codex-catalog.js";
import { buildCodexIsolationPlan } from "./codex-isolation.js";
import { buildCodexAppServerArgs } from "./codex-launch.js";

/** Emit one structured JSONL record to stdout (the Raw_Log). */
function emit(record) {
  process.stdout.write(JSON.stringify(record) + "\n");
}

/** Emit a fail-closed error record and exit non-zero, never leaking secrets. */
function failClosed(message) {
  emit({ kind: "error", message });
  process.exit(3);
}

function readConfig() {
  const idx = process.argv.indexOf("--config");
  if (idx < 0 || idx + 1 >= process.argv.length) {
    failClosed("codex driver requires --config <path to driver config json>");
  }
  try {
    return JSON.parse(readFileSync(process.argv[idx + 1], "utf8"));
  } catch (err) {
    failClosed(`codex driver could not read its config: ${String(err?.message ?? err)}`);
  }
}

/** Resolve bwrap, failing closed if absent (we must not expose personal config). */
function resolveBwrap() {
  const probe = spawnSync("bwrap", ["--version"], { stdio: "ignore" });
  if (probe.error || probe.status !== 0) {
    failClosed(
      "bwrap (bubblewrap) is required to mask personal Codex config (app-server has no --ignore-user-config) and was not found; refusing to launch.",
    );
  }
  return "bwrap";
}

/** Read `codex debug models --bundled` for the requested model (no credentials). */
function readBundledModels(codexCliPath) {
  const res = spawnSync(codexCliPath, ["debug", "models", "--bundled"], {
    encoding: "utf8",
    // The bundled catalog can be large; allow up to 32 MiB of debug stdout so a
    // full catalog is not truncated into an unparseable blob.
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) {
    failClosed(
      `codex debug models --bundled failed: ${String(res.error?.message ?? res.stderr ?? res.status)}`,
    );
  }
  try {
    return JSON.parse(res.stdout);
  } catch (err) {
    failClosed(`could not parse codex debug models --bundled output: ${String(err?.message ?? err)}`);
  }
}

async function main() {
  const config = readConfig();
  const scratchRoot = mkdtempSync(path.join(tmpdir(), "codex-driver-"));
  const scratchFilePath = path.join(scratchRoot, "empty");
  const scratchDirPath = path.join(scratchRoot, "emptydir");
  writeFileSync(scratchFilePath, "");
  mkdirSync(scratchDirPath, { recursive: true });

  // 1. Model catalog from the bundled metadata (tool-isolation overrides only).
  // `codex debug models --bundled` returns {models:[...]}; the catalog file must
  // be written in the same shape, {models:[<the one transformed entry>]}, NOT an
  // object keyed by the requested model id (app-server rejects the keyed shape).
  const bundled = readBundledModels(config.codexCliPath);
  const entry = selectBundledModel(config.requestedModel, bundled);
  const catalog = buildModelCatalogFile(config.requestedModel, entry, {
    fixReasoningEffort: config.fixReasoningEffort === true,
  });
  const catalogPath = path.join(scratchRoot, "model_catalog.json");
  writeFileSync(catalogPath, JSON.stringify(catalog));

  // 2. Connect the MCP client to the ghost server and assert the seven tools.
  const { client, closeMcp } = await connectMcp(config.mcpServer);
  let namespace;
  try {
    const listed = await client.listTools();
    namespace = buildDynamicToolNamespace(normalizeToolList(listed));
  } catch (err) {
    await closeMcp();
    failClosed(`ghost_exam MCP server tool check failed: ${String(err?.message ?? err)}`);
  }

  // 3. Spawn codex app-server inside the bwrap mask.
  const bwrapPath = resolveBwrap();
  const codexConfigDir =
    process.env.CODEX_HOME ?? path.join(homedir(), ".codex");
  const appServerArgs = buildCodexAppServerArgs(
    catalogPath,
    config.cliFeatureOverrides,
  );
  const plan = buildCodexIsolationPlan({
    codexConfigDir,
    instructionAncestorDirs: ancestorDirs(config.workspaceDir),
    scratchFilePath,
    scratchDirPath,
    bwrapPath,
    innerCommand: config.codexCliPath,
    innerArgs: appServerArgs,
  });
  emit({ kind: "info", message: `isolation masks: ${plan.maskedPaths.length} paths` });

  const appServer = spawn(plan.command, plan.args, {
    cwd: config.workspaceDir,
    stdio: ["pipe", "pipe", "pipe"],
    env: process.env,
  });

  const result = await driveAppServer({ appServer, namespace, client, config });

  appServer.kill("SIGTERM");
  await closeMcp();

  // Fail closed: a rejected request, a failed/nonzero turn, or a child
  // termination/error must exit nonzero so the attempt is never scored OK on a
  // silent error. The Raw_Log is already captured by the runner.
  if (!result.ok) {
    if (result.message) {
      emit({ kind: "error", message: result.message });
    }
    process.exit(result.code ?? 3);
  }
}

/** Connect an MCP client to the ghost server, failing closed if the SDK is absent. */
async function connectMcp(server) {
  let ClientMod;
  let StdioMod;
  try {
    ClientMod = await import("@modelcontextprotocol/sdk/client/index.js");
    StdioMod = await import("@modelcontextprotocol/sdk/client/stdio.js");
  } catch {
    failClosed(
      "@modelcontextprotocol/sdk is not installed in the runner; the Codex driver needs it to speak to the ghost_exam MCP server. Add it as a runner dependency (contracts stream) before a live Codex run.",
    );
  }
  const client = new ClientMod.Client({ name: "ghost-exam-codex-driver", version: "1" });
  const transport = new StdioMod.StdioClientTransport({
    command: server.command,
    args: [...server.args],
    env: { ...process.env, ...server.env },
  });
  await client.connect(transport);
  return {
    client,
    closeMcp: async () => {
      try {
        await client.close();
      } catch {
        /* already gone */
      }
    },
  };
}

/** Normalize a listTools result into {name,description,inputSchema}[]. */
function normalizeToolList(listed) {
  const tools = Array.isArray(listed?.tools) ? listed.tools : [];
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

/** Instruction-ancestor dirs: the cwd and its parents up to the root. */
function ancestorDirs(dir) {
  const out = [];
  let cur = path.resolve(dir);
  for (;;) {
    out.push(cur);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return out;
}

/**
 * Drive the app-server JSON-RPC conversation over its stdio: initialize,
 * initialized, thread/start, turn/start; answer item/tool/call requests for the
 * seven ghost_exam tools only; record model, usage, and every tool call; end on
 * turn/completed. Rejected/foreign calls are recorded (forwarded:false) and
 * answered with a failure so the attempt is disqualified by the audit.
 *
 * Fails closed. Resolves to {ok,code,message}:
 *   - ok:false on a rejected request, a failed/nonzero turn status, a child
 *     termination/error, or a protocol violation (e.g. a thread/start result
 *     with no thread id);
 *   - ok:true only on a clean turn/completed success.
 * The caller exits nonzero on ok:false, never hanging silently and never
 * reporting OK on a silent error. Error messages are safe and actionable; they
 * never include env or personal diagnostics.
 */
function driveAppServer({ appServer, namespace, client, config }) {
  return new Promise((resolve) => {
    let nextId = 1;
    const pending = new Map();
    let buffer = "";
    // Record each unexpected (built-in/native) tool item at most once per id.
    const recordedUnexpectedItems = new Set();
    let outcome = null; // set once; the first terminal signal wins.

    const send = (method, params) => {
      const id = nextId++;
      appServer.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      return new Promise((res) => pending.set(id, res));
    };
    const notify = (method, params) => {
      appServer.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
    };
    const respond = (id, result) => {
      appServer.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
    };

    const handleRequest = async (msg) => {
      // Codex asks us to run a tool.
      if (msg.method === "item/tool/call") {
        const decision = decideToolCall(msg.params ?? {});
        emit({
          kind: "tool_call",
          namespace: decision.audit.server,
          name: decision.audit.leaf,
          forwarded: decision.kind === "forward",
        });
        if (decision.kind === "reject") {
          // dynamicToolCall success:false rejects the call at the app-server.
          respond(msg.id, {
            contentItems: [{ type: "inputText", text: `rejected: ${decision.reason}` }],
            success: false,
          });
          // A foreign/built-in tool call is a hard isolation failure: fail closed.
          setOutcome({
            ok: false,
            code: 4,
            message: `codex requested a non-ghost-exam tool and was rejected: ${decision.reason}`,
          });
          finish();
          return;
        }
        try {
          const result = await client.callTool({
            name: decision.toolName,
            arguments: decision.arguments ?? {},
          });
          const { text, isError } = extractCallToolText(result);
          respond(msg.id, toToolCallResponse(text, isError));
        } catch (err) {
          respond(msg.id, {
            contentItems: [{ type: "inputText", text: `tool error: ${String(err?.message ?? err)}` }],
            success: false,
          });
        }
        return;
      }
      // Unknown request: answer with an empty result so app-server proceeds.
      if (typeof msg.id !== "undefined") {
        respond(msg.id, {});
      }
    };

    const handleNotification = (msg) => {
      if (msg.method === "thread/tokenUsage/updated") {
        // Valid payload: params.tokenUsage.total.{inputTokens,
        // cachedInputTokens,outputTokens,reasoningOutputTokens}.
        const usage = readTokenUsageParams(msg.params);
        if (usage !== null) {
          emit({
            kind: "usage",
            inputTokens: usage.inputTokens,
            cachedInputTokens: usage.cachedInputTokens,
            outputTokens: usage.outputTokens,
            reasoningTokens: usage.reasoningOutputTokens,
          });
        }
        return;
      }
      // Record unexpected built-in/native tool items once per id, even though
      // the expected surface excludes them (point 6): a native tool invocation
      // must still reach the audit so it cannot slip past as "not reported".
      const unexpected = interpretUnexpectedToolEvent(msg.method, msg.params);
      if (unexpected !== null) {
        const key = unexpected.itemId ?? `${msg.method}:${unexpected.audit.qualifiedName}`;
        if (!recordedUnexpectedItems.has(key)) {
          recordedUnexpectedItems.add(key);
          emit({
            kind: "tool_call",
            namespace: unexpected.audit.server,
            name: unexpected.audit.leaf,
            forwarded: false,
          });
        }
      }
    };

    const onMessage = (msg) => {
      if (typeof msg.id !== "undefined" && pending.has(msg.id)) {
        const res = pending.get(msg.id);
        pending.delete(msg.id);
        res(msg);
        return;
      }
      if (msg.method && typeof msg.id !== "undefined") {
        void handleRequest(msg);
        return;
      }
      if (msg.method) {
        if (msg.method === "turn/completed") {
          const completion = interpretTurnCompleted(msg.params);
          if (completion.ok) {
            setOutcome({ ok: true });
          } else {
            setOutcome({
              ok: false,
              code: 5,
              message: `codex turn did not complete successfully (status: ${completion.status}).`,
            });
          }
          finish();
          return;
        }
        if (msg.method === "turn/failed" || msg.method === "turn/error") {
          setOutcome({
            ok: false,
            code: 5,
            message: "codex reported the turn failed before completion.",
          });
          finish();
          return;
        }
        handleNotification(msg);
      }
    };

    let finished = false;
    const setOutcome = (value) => {
      if (outcome === null) outcome = value;
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      // Default to a fail-closed outcome if nothing set one (e.g. the child
      // exited before turn/completed): never resolve OK on a silent end.
      resolve(
        outcome ?? {
          ok: false,
          code: 6,
          message: "codex app-server ended before the turn completed.",
        },
      );
    };

    appServer.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line.length === 0) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        onMessage(msg);
      }
    });
    appServer.stderr.on("data", (chunk) => {
      // app-server diagnostics go to our stderr, captured but not parsed.
      process.stderr.write(chunk);
    });
    appServer.on("exit", (code, signal) => {
      // A nonzero/terminated child is a fail-closed outcome unless the turn
      // already completed successfully.
      if (code !== 0 && code !== null) {
        setOutcome({
          ok: false,
          code: 6,
          message: `codex app-server exited with code ${code}.`,
        });
      } else if (signal) {
        setOutcome({
          ok: false,
          code: 6,
          message: `codex app-server was terminated by signal ${signal}.`,
        });
      }
      finish();
    });
    appServer.on("error", (err) => {
      setOutcome({
        ok: false,
        code: 6,
        message: `codex app-server failed to start: ${String(err?.message ?? err)}`,
      });
      finish();
    });

    // Run the conversation.
    (async () => {
      await send("initialize", CODEX_INITIALIZE_PARAMS);
      notify("initialized", {});
      const startRes = await send(
        "thread/start",
        buildThreadStartParams(config.requestedModel, config.workspaceDir, namespace),
      );
      const model = reportedModelFromStartResult(startRes?.result);
      if (model !== null) {
        emit({ kind: "model", model });
      }
      const threadId = threadIdFromStartResult(startRes?.result);
      if (threadId === null) {
        setOutcome({
          ok: false,
          code: 5,
          message:
            "codex thread/start returned no thread id (expected result.thread.id); refusing to start a turn.",
        });
        finish();
        return;
      }
      // turn/start must be {threadId, input, effort?}; {items} with no threadId
      // is rejected by app-server.
      const effort = config.turnStartEffort === "medium" ? "medium" : null;
      await send(
        "turn/start",
        buildTurnStartParams(threadId, config.examineePrompt, effort),
      );
    })().catch((err) => {
      setOutcome({
        ok: false,
        code: 5,
        message: `codex driver conversation error: ${String(err?.message ?? err)}`,
      });
      finish();
    });
  });
}

main().catch((err) => {
  failClosed(`codex driver crashed: ${String(err?.message ?? err)}`);
});
