import { readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildCodexLaunch,
  createCodexHarness,
  parseCodexLog,
  defaultCodexDriverPath,
  isSourceDriverPath,
  CODEX_DRIVER_CONFIG_FILE,
  GHOST_EXAM_SERVER,
} from "../src/harness/codex.js";
import {
  CODEX_FLAGSHIP_MODEL,
  CODEX_FALLBACK_MODEL,
  CODEX_PINNED_REASONING_EFFORT,
  CODEX_CLI_FEATURE_OVERRIDES,
  buildCodexDriverConfig,
  buildCodexAppServerArgs,
  fixReasoningEffortFor,
  turnStartEffortFor,
  stripCodexCredentials,
} from "../src/harness/codex-launch.js";
import {
  buildModelCatalogFile,
  buildModelCatalogEntry,
  selectBundledModel,
} from "../src/harness/codex-catalog.js";
import {
  buildThreadStartParams,
  buildTurnStartParams,
  threadIdFromStartResult,
  reportedModelFromStartResult,
  readTokenUsageParams,
  decideToolCall,
  resolveToolName,
  interpretUnexpectedToolEvent,
  interpretTurnCompleted,
  buildDynamicToolNamespace,
  EXAMINEE_TOOL_NAMES,
} from "../src/harness/codex-protocol.js";
import type { AttemptContext } from "../src/harness/types.js";
import { auditTools } from "../src/receipt/toolAudit.js";

const here = dirname(fileURLToPath(import.meta.url));
const sampleLog = readFileSync(
  resolve(here, "fixtures/logs/codex-sample.jsonl"),
  "utf8",
);

const baseCtx: AttemptContext = {
  runId: "run-20991031-234700-abc123de",
  taskId: "t1",
  requestedModel: CODEX_FLAGSHIP_MODEL,
  examineePrompt: "You are the night clerk. Call start_exam and follow the memo.",
  workspaceDir: "/tmp/ghost-exam-abc123",
  server: {
    serverCommand: "/abs/path/to/node",
    serverArgs: ["--import", "/abs/loader.mjs", "/abs/bin.ts"],
    env: { GHOST_EXAM_TASK: "t1" },
  },
  baseEnv: {},
};

/** The seven descriptors a conforming ghost_exam server lists. */
const sevenTools = EXAMINEE_TOOL_NAMES.map((name) => ({
  name,
  description: `do ${name}`,
  inputSchema: { type: "object" },
}));

// --- Launch: source vs compiled mode (point 1) -----------------------------

describe("buildCodexLaunch", () => {
  it("R4.2 spawns one driver child with its config from a seeded workspace file", () => {
    const spec = buildCodexLaunch(baseCtx);
    expect(spec.cwd).toBe(baseCtx.workspaceDir);
    expect(spec.stdin).toBe("ignore");
    const configFlag = spec.args.indexOf("--config");
    expect(configFlag).toBeGreaterThanOrEqual(0);
    expect(spec.args[configFlag + 1]).toBe(
      resolve(baseCtx.workspaceDir, CODEX_DRIVER_CONFIG_FILE),
    );
    // The driver config rides in a seeded file, never on argv.
    expect(spec.seedFiles).toHaveLength(1);
    expect(spec.seedFiles[0]!.relPath).toBe(CODEX_DRIVER_CONFIG_FILE);
    expect(spec.args.join(" ")).not.toContain("gpt-6.2");
  });

  it("R4.2/R4.6 runs a source-tree driver via node --import <tsx loader> (no ERR_MODULE_NOT_FOUND)", () => {
    // The default driver path is the sibling .mjs under src/ during tests.
    const driverPath = defaultCodexDriverPath();
    expect(isSourceDriverPath(driverPath)).toBe(true);
    const spec = buildCodexLaunch(baseCtx, {
      tsxLoaderPath: "/abs/node_modules/tsx/dist/loader.mjs",
    });
    // Mirrors serverConfig.ts exactly: node --import <abs loader> <driver>.
    expect(spec.args[0]).toBe("--import");
    expect(spec.args[1]).toBe("/abs/node_modules/tsx/dist/loader.mjs");
    expect(spec.args[2]).toBe(driverPath);
  });

  it("R4.2 runs a compiled (dist) driver with plain node and no loader", () => {
    const compiled = `${sep}abs${sep}runner${sep}dist${sep}harness${sep}codex-driver.mjs`;
    expect(isSourceDriverPath(compiled)).toBe(false);
    const spec = buildCodexLaunch(baseCtx, { driverPath: compiled });
    expect(spec.args).not.toContain("--import");
    expect(spec.args[0]).toBe(compiled);
  });

  it("R2.7/R4.7 strips raw credential env but never relocates the Codex login home", () => {
    const spec = buildCodexLaunch({
      ...baseCtx,
      baseEnv: {
        PATH: "/usr/bin",
        CODEX_HOME: "/home/clerk/.codex",
        OPENAI_API_KEY: "sk-should-be-removed",
        OPENAI_BASE_URL: "https://example.invalid",
        CODEX_API_KEY: "sk-also-removed",
      },
    });
    expect(spec.env.OPENAI_API_KEY).toBeUndefined();
    expect(spec.env.OPENAI_BASE_URL).toBeUndefined();
    expect(spec.env.CODEX_API_KEY).toBeUndefined();
    expect(spec.env.CODEX_HOME).toBe("/home/clerk/.codex");
    expect(spec.args.join(" ")).not.toContain("sk-");
  });
});

// --- Reasoning effort pins (point 5) ---------------------------------------

describe("reasoning-effort pins", () => {
  it("R4.2 pins the flagship gpt-6.2-astra and fallback gpt-6.2-sol to medium", () => {
    expect(CODEX_PINNED_REASONING_EFFORT).toBe("medium");
    for (const model of [CODEX_FLAGSHIP_MODEL, CODEX_FALLBACK_MODEL]) {
      expect(fixReasoningEffortFor(model)).toBe(true);
      expect(turnStartEffortFor(model)).toBe("medium");
    }
  });

  it("R4.2 leaves gpt-6-luna's own reasoning effort unchanged", () => {
    expect(fixReasoningEffortFor("gpt-6-luna")).toBe(false);
    expect(turnStartEffortFor("gpt-6-luna")).toBeNull();
  });

  it("R4.2 records the turn/start effort in the driver config", () => {
    const flagship = buildCodexDriverConfig(baseCtx);
    expect(flagship.fixReasoningEffort).toBe(true);
    expect(flagship.turnStartEffort).toBe("medium");
    const luna = buildCodexDriverConfig({ ...baseCtx, requestedModel: "gpt-6-luna" });
    expect(luna.fixReasoningEffort).toBe(false);
    expect(luna.turnStartEffort).toBeNull();
  });
});

// --- Model catalog shape (point 2) -----------------------------------------

describe("model catalog", () => {
  const bundled = {
    models: [
      { slug: CODEX_FLAGSHIP_MODEL, model_reasoning_effort: "high", tool_mode: "router" },
      { slug: "gpt-6-luna", model_reasoning_effort: "low" },
    ],
  };

  it("R4.2 selects the requested model from the {models:[...]} debug output", () => {
    const entry = selectBundledModel(CODEX_FLAGSHIP_MODEL, bundled);
    expect((entry as Record<string, unknown>).slug).toBe(CODEX_FLAGSHIP_MODEL);
  });

  it("R4.2 writes the catalog as {models:[<one transformed entry>]}, not a keyed object", () => {
    const entry = selectBundledModel(CODEX_FLAGSHIP_MODEL, bundled);
    const file = buildModelCatalogFile(CODEX_FLAGSHIP_MODEL, entry, {
      fixReasoningEffort: true,
    });
    expect(Array.isArray(file.models)).toBe(true);
    expect(file.models).toHaveLength(1);
    // Not keyed by the requested model id.
    expect(Object.keys(file)).toEqual(["models"]);
    expect((file as Record<string, unknown>)[CODEX_FLAGSHIP_MODEL]).toBeUndefined();
    const only = file.models[0]!;
    expect(only.slug).toBe(CODEX_FLAGSHIP_MODEL);
    // Tool-isolation overrides applied; flagship effort pinned to medium.
    expect(only.tool_mode).toBe("direct");
    expect(only.model_reasoning_effort).toBe("medium");
  });

  it("R4.2 preserves gpt-6-luna's own reasoning effort when not pinned", () => {
    const entry = selectBundledModel("gpt-6-luna", bundled);
    const out = buildModelCatalogEntry("gpt-6-luna", entry, {
      fixReasoningEffort: false,
    });
    expect(out.model_reasoning_effort).toBe("low");
  });
});

// --- app-server argv --------------------------------------------------------

describe("buildCodexAppServerArgs", () => {
  it("R4.2 points -c model_catalog_json at the file and hardens features", () => {
    const args = buildCodexAppServerArgs("/scratch/model_catalog.json");
    expect(args[0]).toBe("app-server");
    expect(args).toContain("model_catalog_json=/scratch/model_catalog.json");
    for (const override of CODEX_CLI_FEATURE_OVERRIDES) {
      expect(args).toContain(override);
    }
  });
});

// --- Protocol wire shapes (points 3, 4, 6) ---------------------------------

describe("codex protocol wire shapes", () => {
  const namespace = buildDynamicToolNamespace(sevenTools);

  it("R4.5 offers exactly the seven examinee tools and no extra tool", () => {
    expect(namespace.name).toBe(GHOST_EXAM_SERVER);
    expect(namespace.tools.map((t) => t.name).sort()).toEqual(
      [...EXAMINEE_TOOL_NAMES].sort(),
    );
    expect(namespace.tools).toHaveLength(7);
  });

  it("R4.2 turn/start uses {threadId,input,effort}; thread id from result.thread.id", () => {
    const startRes = { thread: { id: "th_123" }, model: "gpt-6.2-astra-2025-12" };
    expect(threadIdFromStartResult(startRes)).toBe("th_123");
    expect(reportedModelFromStartResult(startRes)).toBe("gpt-6.2-astra-2025-12");
    const params = buildTurnStartParams("th_123", baseCtx.examineePrompt, "medium");
    expect(params.threadId).toBe("th_123");
    expect(params.effort).toBe("medium");
    // `input`, not `items`; prompt carried verbatim.
    expect(params.input[0]!.text).toBe(baseCtx.examineePrompt);
    expect((params as Record<string, unknown>).items).toBeUndefined();
  });

  it("R4.2 fails closed when thread/start returns no thread id", () => {
    expect(threadIdFromStartResult({ model: "m" })).toBeNull();
    expect(() => buildTurnStartParams("", baseCtx.examineePrompt)).toThrow(/threadId/i);
    expect(buildThreadStartParams(baseCtx.requestedModel, baseCtx.workspaceDir, namespace).model)
      .toBe(baseCtx.requestedModel);
  });

  it("R6.6 reads token usage from params.tokenUsage.total camelCase fields", () => {
    const usage = readTokenUsageParams({
      tokenUsage: {
        total: {
          inputTokens: 6240,
          cachedInputTokens: 3072,
          outputTokens: 512,
          reasoningOutputTokens: 128,
        },
      },
    });
    expect(usage).toEqual({
      inputTokens: 6240,
      cachedInputTokens: 3072,
      outputTokens: 512,
      reasoningOutputTokens: 128,
    });
  });

  it("R6.4 reports a missing usage field as null, never 0; null payload yields null", () => {
    const usage = readTokenUsageParams({ tokenUsage: { total: { inputTokens: 1 } } });
    expect(usage?.inputTokens).toBe(1);
    expect(usage?.outputTokens).toBeNull();
    expect(readTokenUsageParams({ usage: { input_tokens: 1 } })).toBeNull();
  });
});

// --- The real item/tool/call tool field (priority fix) ---------------------

describe("decideToolCall on the actual Codex 0.173.0 wire shape", () => {
  it("R7.1 resolves the real `tool` field and forwards an allowed ghost_exam call", () => {
    // Exact real shape: {threadId,turnId,callId,namespace,tool,arguments}.
    const decision = decideToolCall({
      threadId: "th_1",
      turnId: "tu_1",
      callId: "c_1",
      namespace: "ghost_exam",
      tool: "start_exam",
      arguments: { task: "t1" },
    });
    expect(decision.kind).toBe("forward");
    if (decision.kind === "forward") {
      expect(decision.toolName).toBe("start_exam");
      // namespace, args and audit preserved exactly.
      expect(decision.arguments).toEqual({ task: "t1" });
      expect(decision.audit).toEqual({
        qualifiedName: "ghost_exam/start_exam",
        server: "ghost_exam",
        leaf: "start_exam",
      });
    }
  });

  it("R7.1 still accepts the legacy `name` alias for earlier fixtures", () => {
    const decision = decideToolCall({ namespace: "ghost_exam", name: "look" });
    expect(decision.kind).toBe("forward");
  });

  it("R7.1 rejects conflicting tool/name and a missing name, never emitting <unknown> as allowed", () => {
    expect(resolveToolName({ tool: "look", name: "type" })).toEqual({
      error: expect.stringContaining("both"),
    });
    const conflict = decideToolCall({ namespace: "ghost_exam", tool: "look", name: "type" });
    expect(conflict.kind).toBe("reject");
    const missing = decideToolCall({ namespace: "ghost_exam", arguments: {} });
    expect(missing.kind).toBe("reject");
    if (missing.kind === "reject") {
      expect(missing.audit.leaf).toBe("<unknown>");
    }
  });

  it("R7.1 rejects a foreign tool and a built-in with no namespace by its qualifier", () => {
    const foreign = decideToolCall({ namespace: "other", tool: "type" });
    expect(foreign.kind).toBe("reject");
    if (foreign.kind === "reject") {
      expect(foreign.audit.qualifiedName).toBe("other/type");
      expect(foreign.audit.server).toBe("other");
    }
    const builtin = decideToolCall({ tool: "shell" });
    expect(builtin.kind).toBe("reject");
    if (builtin.kind === "reject") {
      expect(builtin.audit.server).toBeNull();
    }
  });
});

// --- Unexpected / native tool item events (point 6) ------------------------

describe("interpretUnexpectedToolEvent", () => {
  it("R7.1 does NOT flag an allowed ghost_exam dynamicToolCall item/started on item.tool", () => {
    const ev = interpretUnexpectedToolEvent("item/started", {
      item: { id: "it_1", type: "tool_call", namespace: "ghost_exam", tool: "start_exam" },
    });
    expect(ev).toBeNull();
  });

  it("R7.1 records a native/built-in tool item once by its id, counted non-ghost-exam", () => {
    const ev = interpretUnexpectedToolEvent("item/completed", {
      item: { id: "it_9", item_type: "command_execution", command: "ls" },
    });
    expect(ev).not.toBeNull();
    expect(ev!.itemId).toBe("it_9");
    expect(ev!.audit).toEqual({ qualifiedName: "ls", server: null, leaf: "ls" });
  });

  it("R7.1 records a foreign-server mcp tool item as non-ghost-exam", () => {
    const ev = interpretUnexpectedToolEvent("item/completed", {
      item: { id: "it_3", type: "mcp_tool_call", server: "other", tool: "type" },
    });
    expect(ev!.audit.qualifiedName).toBe("other/type");
  });

  it("R4.2 ignores non-tool item events", () => {
    expect(
      interpretUnexpectedToolEvent("item/started", { item: { type: "agent_message" } }),
    ).toBeNull();
  });
});

// --- turn/completed status (point 6) ---------------------------------------

describe("interpretTurnCompleted", () => {
  it("R4.2 reports ok on a completed/ok/success status", () => {
    expect(interpretTurnCompleted({ status: "completed" }).ok).toBe(true);
    expect(interpretTurnCompleted({ status: "ok" }).ok).toBe(true);
    expect(interpretTurnCompleted({}).ok).toBe(true);
  });

  it("R4.2 fails closed on a failed/error/cancelled status", () => {
    for (const status of ["failed", "error", "cancelled"]) {
      const c = interpretTurnCompleted({ status });
      expect(c.ok).toBe(false);
      expect(c.status).toBe(status);
    }
  });
});

// --- parseLog over the fixture (public API preserved) ----------------------

describe("parseCodexLog", () => {
  const parsed = parseCodexLog(sampleLog);

  it("R6.3 records the reported model distinct from the requested id", () => {
    expect(parsed.reportedModel).toBe("gpt-6.2-astra-2025-12");
    expect(parsed.reportedModel).not.toBe(baseCtx.requestedModel);
  });

  it("R6.6 extracts token usage; a missing field stays null not 0", () => {
    expect(parsed.tokens.inputTokens).toBe(6240);
    expect(parsed.tokens.cachedInputTokens).toBe(3072);
    expect(parsed.tokens.outputTokens).toBe(512);
    expect(parsed.tokens.reasoningTokens).toBeNull();
  });

  it("R7.1 audits the one non-ghost-exam (native) call by its qualifier", () => {
    const qualified = parsed.toolCalls.map((c) => c.qualifiedName);
    expect(qualified).toEqual([
      "ghost_exam/start_exam",
      "ghost_exam/look",
      "ghost_exam/type",
      "shell",
      "ghost_exam/submit",
    ]);
    expect(parsed.parsed).toBe(true);
    const audit = auditTools({ calls: parsed.toolCalls, parsed: parsed.parsed });
    expect(audit).toEqual({ audited: true, nonGhostExamCalls: 1 });
  });

  it("R7.4 fails closed on an empty or unparseable log (parsed:false, never a clean 0)", () => {
    const empty = parseCodexLog("");
    expect(empty.parsed).toBe(false);
    expect(auditTools({ calls: empty.toolCalls, parsed: empty.parsed })).toEqual({
      audited: false,
      nonGhostExamCalls: 0,
    });
  });
});

describe("createCodexHarness", () => {
  it("R4.2 exposes the Harness interface wired to build and parse", () => {
    const harness = createCodexHarness("codex-cli 0.173.0");
    expect(harness.name).toBe("codex");
    expect(harness.version).toBe("codex-cli 0.173.0");
    const spec = harness.buildLaunchSpec(baseCtx);
    expect(spec.args).toContain("--config");
    const parsed = harness.parseLog(sampleLog);
    expect(parsed.reportedModel).toBe("gpt-6.2-astra-2025-12");
    // No offline driver: real harnesses are spawned, not run in-process.
    expect(harness.runOffline).toBeUndefined();
  });

  it("R2.7 strips credentials through the harness-built spec too", () => {
    const spec = stripCodexCredentials({ FOO: "bar", OPENAI_API_KEY: "sk-x" });
    expect(spec.FOO).toBe("bar");
    expect(spec.OPENAI_API_KEY).toBeUndefined();
  });
});
