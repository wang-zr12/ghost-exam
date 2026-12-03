import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildCodexLaunch,
  createCodexHarness,
  parseCodexLog,
  CODEX_DISABLED_FEATURES,
  CODEX_FLAGSHIP_REASONING_EFFORT,
  CODEX_RESIDUAL_TOOL_CHECKS,
  GHOST_EXAM_SERVER,
} from "../src/harness/codex.js";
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
  requestedModel: "gpt-5-codex",
  examineePrompt: "You are the night clerk. Call start_exam and follow the memo.",
  workspaceDir: "/tmp/ghost-exam-abc123",
  server: {
    serverCommand: "/abs/path/to/node",
    serverArgs: ["--import", "/abs/loader.mjs", "/abs/bin.ts"],
    task: "t1",
    candidate: "codex/gpt-5-codex",
    runsDir: "/abs/runs/pilot/codex__gpt-5-codex/t1",
  },
  baseEnv: {},
};

/** Read the value that follows a flag in an argv array, or undefined. */
function valueAfter(args: readonly string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

/** Collect every `-c key=value` override from argv, in order. */
function configOverrides(args: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "-c" && i + 1 < args.length) {
      out.push(args[i + 1]!);
    }
  }
  return out;
}

describe("buildCodexLaunch", () => {
  const spec = buildCodexLaunch(baseCtx);

  it("R4.2 runs `codex exec` headless with the requested model and no fallback", () => {
    expect(spec.command).toBe("codex");
    expect(spec.args[0]).toBe("exec");
    expect(valueAfter(spec.args, "--model")).toBe(baseCtx.requestedModel);
    expect(spec.args.filter((a) => a === "--model")).toHaveLength(1);
  });

  it("R4.2 runs read-only, ephemeral, JSON-streamed, outside a git repo", () => {
    expect(valueAfter(spec.args, "--sandbox")).toBe("read-only");
    expect(spec.args).toContain("--ephemeral");
    expect(spec.args).toContain("--skip-git-repo-check");
    expect(spec.args).toContain("--json");
  });

  it("R4.2/R2.7 ignores user config and rules, keeping auth in CODEX_HOME untouched", () => {
    expect(spec.args).toContain("--ignore-user-config");
    expect(spec.args).toContain("--ignore-rules");
    // The adapter never sets or relocates CODEX_HOME, and never writes a config
    // file into the workspace (no credential, no project config copied in).
    expect(spec.env.CODEX_HOME).toBeUndefined();
    expect(spec.seedFiles).toEqual([]);
  });

  it("R4.5 configures exactly one MCP server (ghost_exam) by absolute path", () => {
    const overrides = configOverrides(spec.args);
    const command = overrides.find((o) =>
      o.startsWith("mcp_servers.ghost_exam.command="),
    );
    const argsOverride = overrides.find((o) =>
      o.startsWith("mcp_servers.ghost_exam.args="),
    );
    expect(command).toBe(
      `mcp_servers.ghost_exam.command="${baseCtx.server.serverCommand}"`,
    );
    expect(argsOverride).toBe(
      'mcp_servers.ghost_exam.args=["--import","/abs/loader.mjs","/abs/bin.ts"]',
    );
    // No other MCP server is declared anywhere in the overrides.
    const otherServers = overrides.filter(
      (o) =>
        o.startsWith("mcp_servers.") &&
        !o.startsWith("mcp_servers.ghost_exam."),
    );
    expect(otherServers).toEqual([]);
  });

  it("R4.2/R4.7 disables every built-in tool feature and web search", () => {
    const overrides = configOverrides(spec.args);
    for (const feature of CODEX_DISABLED_FEATURES) {
      expect(overrides).toContain(`features.${feature}=false`);
    }
    // Web search off via both the string-enum tools key and the feature toggle.
    expect(overrides).toContain('tools.web_search="disabled"');
    expect(overrides).toContain("features.web_search=false");
    // The named-off set covers shell, exec, image, computer, apps, plugins.
    for (const feature of [
      "shell_tool",
      "unified_exec",
      "view_image",
      "computer_use",
      "apps",
      "plugins",
      "image_generation",
    ]) {
      expect(CODEX_DISABLED_FEATURES).toContain(feature);
    }
  });

  it("R4.2 pins the flagship model_reasoning_effort to medium", () => {
    const overrides = configOverrides(spec.args);
    expect(overrides).toContain(
      `model_reasoning_effort="${CODEX_FLAGSHIP_REASONING_EFFORT}"`,
    );
    expect(CODEX_FLAGSHIP_REASONING_EFFORT).toBe("medium");
  });

  it("R4.2 can omit the reasoning-effort pin for a non-flagship model", () => {
    const spec2 = buildCodexLaunch(baseCtx, {
      fixFlagshipReasoningEffort: false,
    });
    const overrides = configOverrides(spec2.args);
    expect(overrides.some((o) => o.startsWith("model_reasoning_effort="))).toBe(
      false,
    );
  });

  it("R4.* roots the sandbox at the supplied temp workspace and nowhere else", () => {
    expect(valueAfter(spec.args, "--cd")).toBe(baseCtx.workspaceDir);
    expect(spec.cwd).toBe(baseCtx.workspaceDir);
  });

  it("R4.2 passes the examinee prompt as the trailing positional, stdin closed", () => {
    expect(spec.args[spec.args.length - 1]).toBe(baseCtx.examineePrompt);
    expect(spec.stdin).toBe("ignore");
  });

  it("R2.7/R19.4 strips raw API-credential env vars but never CODEX_HOME", () => {
    const launched = buildCodexLaunch({
      ...baseCtx,
      baseEnv: {
        PATH: "/usr/bin",
        HOME: "/home/clerk",
        CODEX_HOME: "/home/clerk/.codex",
        OPENAI_API_KEY: "sk-should-be-removed",
        OPENAI_BASE_URL: "https://example.invalid",
        CODEX_API_KEY: "sk-also-removed",
      },
    });
    expect(launched.env.OPENAI_API_KEY).toBeUndefined();
    expect(launched.env.OPENAI_BASE_URL).toBeUndefined();
    expect(launched.env.CODEX_API_KEY).toBeUndefined();
    // Subscription auth lives in CODEX_HOME; it is preserved, never relocated.
    expect(launched.env.CODEX_HOME).toBe("/home/clerk/.codex");
    expect(launched.env.PATH).toBe("/usr/bin");
    // No credential value leaks into argv either.
    expect(launched.args.join(" ")).not.toContain("sk-");
  });

  it("R4.2 refuses an empty examinee prompt and an empty model", () => {
    expect(() =>
      buildCodexLaunch({ ...baseCtx, examineePrompt: "" }),
    ).toThrow(/examinee prompt/i);
    expect(() =>
      buildCodexLaunch({ ...baseCtx, requestedModel: "" }),
    ).toThrow(/model/i);
  });

  it("R4.6 reports outstanding tool-boundary checks for the conductor (never claims isolation proven)", () => {
    // The adapter cannot prove the full tool list from argv alone, so it names
    // the exact checks the conductor must clear rather than asserting cleanliness.
    expect(CODEX_RESIDUAL_TOOL_CHECKS.length).toBeGreaterThan(0);
    for (const check of CODEX_RESIDUAL_TOOL_CHECKS) {
      expect(check).toMatch(/codex|config|tool/i);
    }
  });
});

describe("parseCodexLog", () => {
  const parsed = parseCodexLog(sampleLog);

  it("R6.3 records the reported model (distinct from the requested id)", () => {
    expect(parsed.reportedModel).toBe("gpt-5-codex-2025-11");
    expect(parsed.reportedModel).not.toBe(baseCtx.requestedModel);
  });

  it("R6.6 extracts token usage from the turn.completed event", () => {
    expect(parsed.tokens.inputTokens).toBe(6240);
    expect(parsed.tokens.cachedInputTokens).toBe(3072);
    expect(parsed.tokens.outputTokens).toBe(512);
  });

  it("R6.4 reports a missing usage field as null, not 0", () => {
    expect(parsed.tokens.reasoningTokens).toBeNull();
    expect(parsed.tokens.reasoningTokens).not.toBe(0);
  });

  it("R6.6/R7.1 extracts tool calls by full server-qualified name", () => {
    const qualified = parsed.toolCalls.map((c) => c.qualifiedName);
    expect(qualified).toEqual([
      "ghost_exam/start_exam",
      "ghost_exam/look",
      "ghost_exam/type",
      "ghost_exam/submit",
    ]);
    for (const call of parsed.toolCalls) {
      expect(call.server).toBe(GHOST_EXAM_SERVER);
    }
    expect(parsed.parsed).toBe(true);
    // A clean log audits to zero non-ghost-exam calls.
    expect(auditTools({ calls: parsed.toolCalls, parsed: parsed.parsed })).toEqual({
      audited: true,
      nonGhostExamCalls: 0,
    });
  });

  it("R7.1 counts a foreign MCP tool named `type` as non-ghost-exam by its qualifier", () => {
    const foreign = parseCodexLog(
      [
        '{"type":"item.completed","item":{"item_type":"mcp_tool_call","server":"other","tool":"type"}}',
        '{"type":"item.completed","item":{"item_type":"command_execution","command":"ls"}}',
      ].join("\n"),
    );
    expect(foreign.toolCalls[0]?.server).toBe("other");
    expect(foreign.toolCalls[0]?.leaf).toBe("type");
    expect(foreign.toolCalls[0]?.qualifiedName).toBe("other/type");
    // A built-in shell/command tool carries no server qualifier.
    expect(foreign.toolCalls[1]?.server).toBeNull();
    expect(foreign.toolCalls[1]?.leaf).toBe("command_execution");
    for (const call of foreign.toolCalls) {
      expect(call.server).not.toBe(GHOST_EXAM_SERVER);
    }
    const audit = auditTools({
      calls: foreign.toolCalls,
      parsed: foreign.parsed,
    });
    expect(audit).toEqual({ audited: true, nonGhostExamCalls: 2 });
  });

  it("R6.6 parses the server_name/tool_name field spelling too", () => {
    const alt = parseCodexLog(
      '{"type":"item.completed","item":{"item_type":"mcp_tool_call","server_name":"ghost_exam","tool_name":"press"}}',
    );
    expect(alt.toolCalls[0]?.qualifiedName).toBe("ghost_exam/press");
    expect(alt.toolCalls[0]?.server).toBe(GHOST_EXAM_SERVER);
  });

  it("R7.4 fails closed on an empty or unparseable log (parsed:false, never a clean 0)", () => {
    const empty = parseCodexLog("");
    expect(empty.parsed).toBe(false);
    expect(empty.toolCalls).toEqual([]);
    const garbage = parseCodexLog("not json\nalso not json");
    expect(garbage.parsed).toBe(false);
    // The audit of a failed-closed parse is `unknown`, not a passing zero.
    expect(auditTools({ calls: empty.toolCalls, parsed: empty.parsed })).toEqual({
      audited: false,
      nonGhostExamCalls: 0,
    });
  });

  it("R6.6 recovers usage and model across a malformed line", () => {
    const withGarbage = parseCodexLog(
      [
        "not json",
        '{"type":"thread.started","thread":{"model":"m"}}',
        '{"type":"turn.completed","usage":{"input_tokens":1}}',
      ].join("\n"),
    );
    expect(withGarbage.reportedModel).toBe("m");
    expect(withGarbage.tokens.inputTokens).toBe(1);
    expect(withGarbage.parsed).toBe(true);
  });
});

describe("createCodexHarness", () => {
  it("R4.2 exposes the Harness interface wired to build and parse", () => {
    const harness = createCodexHarness("codex-cli 0.173.0");
    expect(harness.name).toBe("codex");
    expect(harness.version).toBe("codex-cli 0.173.0");
    const spec = harness.buildLaunchSpec(baseCtx);
    expect(spec.args[0]).toBe("exec");
    const parsed = harness.parseLog(sampleLog);
    expect(parsed.reportedModel).toBe("gpt-5-codex-2025-11");
    // No offline driver: real harnesses are spawned, not run in-process.
    expect(harness.runOffline).toBeUndefined();
  });
});
