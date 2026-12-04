import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildClaudeLaunch,
  parseClaudeLog,
  GHOST_EXAM_SERVER,
  GHOST_EXAM_TOOL_LEAVES,
  SYNTHETIC_MODEL,
} from "../src/harness/claude-code.js";
import { createClaudeCodeHarness } from "../src/harness/claudeCodeHarness.js";
import { auditTools } from "../src/receipt/toolAudit.js";
import { buildReceipt } from "../src/receipt/buildReceipt.js";
import type { PriceTable } from "../src/contracts.js";

const here = dirname(fileURLToPath(import.meta.url));
const sampleLog = readFileSync(
  resolve(here, "fixtures/logs/claude-sample.jsonl"),
  "utf8",
);
const authFailureLog = readFileSync(
  resolve(here, "fixtures/logs/claude-auth-failure.jsonl"),
  "utf8",
);

const baseLaunchArgs = {
  cliPath: "/opt/claude/bin/claude",
  model: "claude-sonnet-4-5",
  examineePrompt: "You are the night clerk. Call start_exam and follow the memo.",
  workspaceDir: "/tmp/ghost-exam-abc123",
  mcpServerCommand: "/abs/path/to/ghost-exam-server.js",
  mcpServerArgs: ["--stdio"],
} as const;

/** Read the value that follows a flag in an argv array, or undefined. */
function valueAfter(args: readonly string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

describe("buildClaudeLaunch", () => {
  const spec = buildClaudeLaunch(baseLaunchArgs);

  it("R4.1 launches headless with -p carrying the actual examinee prompt", () => {
    expect(spec.command).toBe(baseLaunchArgs.cliPath);
    // -p is the first flag and its value is the examinee prompt (never empty).
    expect(spec.args[0]).toBe("-p");
    expect(spec.args[1]).toBe(baseLaunchArgs.examineePrompt);
    expect(spec.stdin).toBe("ignore");
  });

  it("R4.1 uses the requested model with no fallback", () => {
    expect(valueAfter(spec.args, "--model")).toBe(baseLaunchArgs.model);
    // Exactly one --model and one -p.
    expect(spec.args.filter((a) => a === "--model")).toHaveLength(1);
    expect(spec.args.filter((a) => a === "-p")).toHaveLength(1);
  });

  it("R4.1 emits streaming JSON output with --verbose", () => {
    expect(valueAfter(spec.args, "--output-format")).toBe("stream-json");
    expect(spec.args).toContain("--verbose");
  });

  it("R4.5 scopes MCP strictly to the single ghost-exam server", () => {
    expect(spec.args).toContain("--strict-mcp-config");
    expect(valueAfter(spec.args, "--mcp-config")).toBe(spec.mcpConfigPath);
    expect(Object.keys(spec.mcpConfig.mcpServers)).toEqual([GHOST_EXAM_SERVER]);
    expect(spec.mcpConfig.mcpServers.ghost_exam.command).toBe(
      baseLaunchArgs.mcpServerCommand,
    );
    expect(spec.mcpConfig.mcpServers.ghost_exam.args).toEqual(
      baseLaunchArgs.mcpServerArgs,
    );
  });

  it("R4.1/R4.5 disables all built-in tools and restricts allowed tools to ghost-exam", () => {
    expect(valueAfter(spec.args, "--tools")).toBe("");
    expect(spec.args).toContain("--restricted");
    const allowed = valueAfter(spec.args, "--allowedTools")?.split(",") ?? [];
    const expected = GHOST_EXAM_TOOL_LEAVES.map(
      (leaf) => `mcp__${GHOST_EXAM_SERVER}__${leaf}`,
    );
    expect(allowed).toEqual(expected);
    // No tool outside the ghost-exam set is allowed.
    for (const tool of allowed) {
      expect(tool.startsWith(`mcp__${GHOST_EXAM_SERVER}__`)).toBe(true);
    }
  });

  it("R4.1 sets dontAsk permission mode and disables session persistence", () => {
    expect(valueAfter(spec.args, "--permission-mode")).toBe("dontAsk");
    expect(spec.args).toContain("--no-session-persistence");
  });

  it("R4.* runs in the supplied temp workspace and nowhere else", () => {
    expect(spec.cwd).toBe(baseLaunchArgs.workspaceDir);
    expect(spec.mcpConfigPath.startsWith(baseLaunchArgs.workspaceDir)).toBe(true);
  });

  it("R4.7/R19.4 strips raw API-credential env vars and keeps subscription auth", () => {
    const launched = buildClaudeLaunch({
      ...baseLaunchArgs,
      baseEnv: {
        PATH: "/usr/bin",
        HOME: "/home/clerk",
        ANTHROPIC_API_KEY: "sk-should-be-removed",
        ANTHROPIC_AUTH_TOKEN: "tok-should-be-removed",
        ANTHROPIC_BASE_URL: "https://example.invalid",
        CLAUDE_API_KEY: "sk-also-removed",
      },
    });
    expect(launched.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(launched.env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
    expect(launched.env.ANTHROPIC_BASE_URL).toBeUndefined();
    expect(launched.env.CLAUDE_API_KEY).toBeUndefined();
    // Non-credential env (the subscription login lives in HOME) is preserved.
    expect(launched.env.PATH).toBe("/usr/bin");
    expect(launched.env.HOME).toBe("/home/clerk");
    // No credential value leaks into argv either.
    expect(launched.args.join(" ")).not.toContain("sk-");
    expect(launched.args.join(" ")).not.toContain("tok-");
  });

  it("R4.1 refuses an empty examinee prompt (never prints with no input)", () => {
    expect(() =>
      buildClaudeLaunch({ ...baseLaunchArgs, examineePrompt: "" }),
    ).toThrow(/examinee prompt/i);
  });
});

describe("parseClaudeLog", () => {
  const parsed = parseClaudeLog(sampleLog);

  it("R6.3 records the reported model (distinct from the requested id)", () => {
    expect(parsed.reportedModel).toBe("claude-sonnet-4-5-20250929");
    expect(parsed.reportedModel).not.toBe(baseLaunchArgs.model);
  });

  it("R6.6 extracts token usage from the result event", () => {
    expect(parsed.tokens.inputTokens).toBe(5120);
    expect(parsed.tokens.cachedInputTokens).toBe(2048);
    expect(parsed.tokens.outputTokens).toBe(734);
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
  });

  it("R7.1 counts a foreign tool named `type` as non-ghost-exam by its qualifier", () => {
    const foreign = parseClaudeLog(
      [
        '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"x","name":"mcp__other__type","input":{}}]}}',
        '{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"y","name":"Bash","input":{}}]}}',
      ].join("\n"),
    );
    // A foreign-server `type` resolves to the `other` server, not ghost_exam.
    expect(foreign.toolCalls[0]?.server).toBe("other");
    expect(foreign.toolCalls[0]?.leaf).toBe("type");
    expect(foreign.toolCalls[0]?.qualifiedName).toBe("other/type");
    // A built-in tool carries no server qualifier.
    expect(foreign.toolCalls[1]?.server).toBeNull();
    expect(foreign.toolCalls[1]?.qualifiedName).toBe("Bash");
    for (const call of foreign.toolCalls) {
      expect(call.server).not.toBe(GHOST_EXAM_SERVER);
    }
  });

  it("R6.6 recovers from a malformed line and yields empty tool calls on an empty log", () => {
    const withGarbage = parseClaudeLog(
      ["not json", '{"type":"result","model":"m","usage":{"input_tokens":1}}'].join(
        "\n",
      ),
    );
    expect(withGarbage.reportedModel).toBe("m");
    expect(withGarbage.tokens.inputTokens).toBe(1);
    expect(parseClaudeLog("").toolCalls).toEqual([]);
  });

  it("R6.6 a successful run saw a real tool call and no infrastructure error", () => {
    expect(parsed.sawToolCall).toBe(true);
    expect(parsed.infrastructureError).toBeNull();
  });
});

describe("parseClaudeLog — pre-action authentication failure", () => {
  const parsed = parseClaudeLog(authFailureLog);

  it("R6.3 records the authentic init-reported model, not the synthetic placeholder", () => {
    expect(parsed.reportedModel).toBe("claude-sonnet-4-5-20250929");
    expect(parsed.reportedModel).not.toBe(SYNTHETIC_MODEL);
  });

  it("R12.2 classifies the result error as a pre-action auth infrastructure failure", () => {
    expect(parsed.infrastructureError).not.toBeNull();
    expect(parsed.infrastructureError?.kind).toBe("auth");
    expect(parsed.infrastructureError?.message).toBe(
      "Failed to authenticate: OAuth session expired and could not be refreshed",
    );
  });

  it("R7.4 saw no real tool call, so the audit has no trustworthy evidence", () => {
    expect(parsed.sawToolCall).toBe(false);
    expect(parsed.toolCalls).toEqual([]);
  });

  it("R6.4 reports no token usage (all null, never 0)", () => {
    expect(parsed.tokens.inputTokens).toBeNull();
    expect(parsed.tokens.cachedInputTokens).toBeNull();
    expect(parsed.tokens.outputTokens).toBeNull();
    expect(parsed.tokens.reasoningTokens).toBeNull();
  });

  it("R12.2 does not classify a post-action error as a pre-action failure", () => {
    const afterToolCall = parseClaudeLog(
      [
        '{"type":"system","subtype":"init","model":"claude-sonnet-4-5-20250929"}',
        '{"type":"assistant","message":{"role":"assistant","model":"claude-sonnet-4-5-20250929","content":[{"type":"tool_use","id":"t","name":"mcp__ghost_exam__look","input":{}}]}}',
        '{"type":"result","is_error":true,"model":"<synthetic>","result":"OAuth session expired"}',
      ].join("\n"),
    );
    // A tool call happened before the error, so it is not a pre-action failure.
    expect(afterToolCall.infrastructureError).toBeNull();
    expect(afterToolCall.sawToolCall).toBe(true);
    expect(afterToolCall.reportedModel).toBe("claude-sonnet-4-5-20250929");
  });

  it("R12.2 classifies a non-auth pre-action error as a generic infrastructure error", () => {
    const crash = parseClaudeLog(
      [
        '{"type":"system","subtype":"init","model":"claude-sonnet-4-5-20250929"}',
        '{"type":"result","is_error":true,"model":"<synthetic>","result":"Internal error: the process crashed"}',
      ].join("\n"),
    );
    expect(crash.infrastructureError?.kind).toBe("error");
    expect(crash.reportedModel).toBe("claude-sonnet-4-5-20250929");
  });
});

describe("parseClaudeLog — per-request accounting (R14)", () => {
  // A stream whose assistant messages each carry their own usage, with the
  // split cache fields the real stream reports, and a final result.usage that
  // reconciles against the per-message sums.
  const twoRequestLog = [
    '{"type":"system","subtype":"init","model":"claude-sonnet-4-5-20250929"}',
    // msg_a: streamed twice (partial then final); the later update wins.
    '{"type":"assistant","message":{"id":"msg_a","role":"assistant","model":"claude-sonnet-4-5-20250929","content":[{"type":"text","text":"..."}],"usage":{"input_tokens":10,"output_tokens":1,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0}}}}',
    '{"type":"assistant","message":{"id":"msg_a","role":"assistant","model":"claude-sonnet-4-5-20250929","content":[{"type":"tool_use","id":"tu_a","name":"mcp__ghost_exam__look","input":{}}],"usage":{"input_tokens":1000,"output_tokens":40,"cache_read_input_tokens":200,"cache_creation_input_tokens":30,"cache_creation":{"ephemeral_5m_input_tokens":30,"ephemeral_1h_input_tokens":0}}}}',
    // msg_b: a second request with its own usage.
    '{"type":"assistant","message":{"id":"msg_b","role":"assistant","model":"claude-sonnet-4-5-20250929","content":[{"type":"tool_use","id":"tu_b","name":"mcp__ghost_exam__submit","input":{"claimedComplete":true,"report":"done"}}],"usage":{"input_tokens":500,"output_tokens":60,"cache_read_input_tokens":800,"cache_creation_input_tokens":20,"cache_creation":{"ephemeral_5m_input_tokens":20,"ephemeral_1h_input_tokens":0}}}}',
    // result totals reconcile: input 1500, output 100, read 1000, creation 50.
    '{"type":"result","subtype":"success","is_error":false,"model":"claude-sonnet-4-5-20250929","usage":{"input_tokens":1500,"output_tokens":100,"cache_read_input_tokens":1000,"cache_creation_input_tokens":50}}',
  ].join("\n");

  const parsed = parseClaudeLog(twoRequestLog);

  it("R14 de-dupes a streamed message by its id, keeping the final usage", () => {
    expect(parsed.accounting).not.toBeNull();
    // Two distinct message ids -> two requests, not three (msg_a counted once).
    expect(parsed.accounting).toHaveLength(2);
    const a = parsed.accounting![0]!;
    // The later msg_a update (1000 input), not the partial 10, is kept.
    expect(a.inputTokens).toBe(1000);
    expect(a.outputTokens).toBe(40);
    expect(a.cacheReadTokens).toBe(200);
    expect(a.cache5mWriteTokens).toBe(30);
    expect(a.cache1hWriteTokens).toBe(0);
  });

  it("R14 keeps the merged receipt tokens representation (read + creation summed)", () => {
    // The receipt's cachedInputTokens stays the merged total from result.usage:
    // reads 1000 + creation 50 = 1050. The split lives only in the accounting.
    expect(parsed.tokens.inputTokens).toBe(1500);
    expect(parsed.tokens.outputTokens).toBe(100);
    expect(parsed.tokens.cachedInputTokens).toBe(1050);
  });

  it("R14 discards the breakdown when the per-message sums do not reconcile", () => {
    // Same stream but the result totals disagree with the per-message sums.
    const mismatched = twoRequestLog.replace(
      '"input_tokens":1500',
      '"input_tokens":9999',
    );
    const p = parseClaudeLog(mismatched);
    expect(p.accounting).toBeNull();
    // The merged tokens still come from result.usage (the recorded 9999).
    expect(p.tokens.inputTokens).toBe(9999);
  });

  it("R14 yields no accounting when assistant messages carry no usage", () => {
    // The committed sample fixture's assistant messages have no usage blocks.
    const sample = parseClaudeLog(sampleLog);
    expect(sample.accounting).toBeNull();
    // But the merged receipt tokens are still read from result.usage.
    expect(sample.tokens.inputTokens).toBe(5120);
  });

  it("R14 splits cache_creation into 5m and 1h ephemeral writes", () => {
    const withOneHour = [
      '{"type":"system","subtype":"init","model":"claude-sonnet-4-5-20250929"}',
      '{"type":"assistant","message":{"id":"m1","role":"assistant","model":"claude-sonnet-4-5-20250929","content":[{"type":"tool_use","id":"t","name":"mcp__ghost_exam__look","input":{}}],"usage":{"input_tokens":100,"output_tokens":5,"cache_read_input_tokens":0,"cache_creation_input_tokens":70,"cache_creation":{"ephemeral_5m_input_tokens":40,"ephemeral_1h_input_tokens":30}}}}',
      '{"type":"result","is_error":false,"model":"claude-sonnet-4-5-20250929","usage":{"input_tokens":100,"output_tokens":5,"cache_read_input_tokens":0,"cache_creation_input_tokens":70}}',
    ].join("\n");
    const p = parseClaudeLog(withOneHour);
    expect(p.accounting).toHaveLength(1);
    expect(p.accounting![0]!.cache5mWriteTokens).toBe(40);
    expect(p.accounting![0]!.cache1hWriteTokens).toBe(30);
    // Merged receipt total = read 0 + creation (40 + 30) = 70.
    expect(p.tokens.cachedInputTokens).toBe(70);
  });
});

describe("Claude per-request accounting flows into a non-null price (R14)", () => {
  const priceTable: PriceTable = {
    "claude-sonnet-4-5-20250929": {
      inputPerMTok: 2,
      cachedInputPerMTok: 0.1,
      cacheWritePerMTok: 2.5,
      outputPerMTok: 10,
      source: "test",
      asOf: "2026-12-03",
    },
  };
  const harness = createClaudeCodeHarness({
    cliPath: "/opt/claude/bin/claude",
    version: "1.2.3",
  });

  it("R14 a cached Claude run prices from the reconciled accounting (was null before)", () => {
    const log = [
      '{"type":"system","subtype":"init","model":"claude-sonnet-4-5-20250929"}',
      '{"type":"assistant","message":{"id":"m1","role":"assistant","model":"claude-sonnet-4-5-20250929","content":[{"type":"tool_use","id":"t","name":"mcp__ghost_exam__look","input":{}}],"usage":{"input_tokens":100000,"output_tokens":20000,"cache_read_input_tokens":500000,"cache_creation_input_tokens":40000,"cache_creation":{"ephemeral_5m_input_tokens":40000,"ephemeral_1h_input_tokens":0}}}}',
      '{"type":"result","is_error":false,"model":"claude-sonnet-4-5-20250929","usage":{"input_tokens":100000,"output_tokens":20000,"cache_read_input_tokens":500000,"cache_creation_input_tokens":40000}}',
    ].join("\n");
    const parsed = harness.parseLog(log);
    // The merged aggregate alone would price to null (nonzero merged cache).
    expect(parsed.tokens.cachedInputTokens).toBe(540000);
    const receipt = buildReceipt({
      harness: harness.name,
      harnessVersion: harness.version,
      reportedModel: parsed.reportedModel,
      requestedModel: "claude-sonnet-4-5",
      exitStatus: "ok",
      wallMs: 100,
      tokens: parsed.tokens,
      toolAudit: { audited: true, nonGhostExamCalls: 0 },
      priceTable,
      accounting: parsed.accounting,
    });
    // input 100,000@2 + read 500,000@0.1 + 5m 40,000@2.5 + output 20,000@10
    //  = 0.20 + 0.05 + 0.10 + 0.20 = 0.55
    expect(receipt.apiEquivalentUsd).toBeCloseTo(0.55, 9);
    // The receipt's recorded tokens are unchanged (still the merged count).
    expect(receipt.tokens.cachedInputTokens).toBe(540000);
  });
});

describe("Claude auth failure flows into the receipt (R6.3/R7.4)", () => {
  const priceTable: PriceTable = {
    "claude-sonnet-4-5-20250929": {
      inputPerMTok: 3,
      cachedInputPerMTok: 0.3,
      cacheWritePerMTok: 3.75,
      outputPerMTok: 15,
      source: "test",
      asOf: "2026-12-03",
    },
  };

  const harness = createClaudeCodeHarness({
    cliPath: "/opt/claude/bin/claude",
    version: "1.2.3",
  });
  const parsed = harness.parseLog(authFailureLog);

  it("R7.4 the harness marks the log un-parsed (no tool-call evidence)", () => {
    expect(parsed.parsed).toBe(false);
    expect(parsed.infrastructureError?.kind).toBe("auth");
  });

  it("R6.3/R7.3 the receipt records the real model, audited:false and disqualified", () => {
    const toolAudit = auditTools({ calls: parsed.toolCalls, parsed: parsed.parsed });
    expect(toolAudit.audited).toBe(false);
    const receipt = buildReceipt({
      harness: harness.name,
      harnessVersion: harness.version,
      reportedModel: parsed.reportedModel,
      requestedModel: "claude-sonnet-4-5",
      // A pre-action infrastructure failure is recorded with outcome `error`.
      exitStatus: parsed.infrastructureError != null ? "error" : 1,
      wallMs: 812,
      tokens: parsed.tokens,
      toolAudit,
      priceTable,
    });
    expect(receipt.model).toBe("claude-sonnet-4-5-20250929");
    expect(receipt.model).not.toBe(SYNTHETIC_MODEL);
    expect(receipt.toolAudit.audited).toBe(false);
    expect(receipt.disqualified).toBe(true);
    // The exit record is the classified `error`, not a raw numeric exit.
    expect(receipt.exitStatus).toBe("error");
  });
});
