import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildKiroLaunch,
  buildExamineeAgentConfig,
  createKiroHarness,
  parseKiroLog,
  EXAMINEE_AGENT_FILE,
  EXAMINEE_AGENT_NAME,
  KIRO_TRUST_TOOLS,
  GHOST_EXAM_SERVER,
} from "../src/harness/kiro.js";
import type { AttemptContext } from "../src/harness/types.js";
import { auditTools } from "../src/receipt/toolAudit.js";

const here = dirname(fileURLToPath(import.meta.url));
const sampleLog = readFileSync(
  resolve(here, "fixtures/logs/kiro-sample.jsonl"),
  "utf8",
);

const baseCtx: AttemptContext = {
  runId: "run-20991031-234700-abc123de",
  taskId: "t1",
  requestedModel: "claude-sonnet-4-5",
  examineePrompt: "You are the night clerk. Call start_exam and follow the memo.",
  workspaceDir: "/tmp/ghost-exam-abc123",
  server: {
    serverCommand: "/abs/path/to/node",
    serverArgs: ["--import", "/abs/loader.mjs", "/abs/bin.ts"],
    env: {
      GHOST_EXAM_TASK: "t1",
      GHOST_EXAM_RUNS_DIR: "/abs/runs/pilot/kiro__claude-sonnet-4-5/t1",
      GHOST_EXAM_CANDIDATE: '{"harness":"kiro","model":"claude-sonnet-4-5"}',
      GHOST_EXAM_RUN_ID: "run-20991031-234700-abc123de",
    },
  },
  baseEnv: {},
};

/** Read the value that follows a flag in an argv array, or undefined. */
function valueAfter(args: readonly string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

describe("buildKiroLaunch", () => {
  const spec = buildKiroLaunch(baseCtx);

  it("R4.3 runs `kiro-cli chat` non-interactive with the requested model and no fallback", () => {
    expect(spec.command).toBe("kiro-cli");
    expect(spec.args[0]).toBe("chat");
    expect(spec.args).toContain("--no-interactive");
    expect(valueAfter(spec.args, "--model")).toBe(baseCtx.requestedModel);
    expect(spec.args.filter((a) => a === "--model")).toHaveLength(1);
  });

  it("R4.3 streams ACP events as JSON Lines", () => {
    expect(valueAfter(spec.args, "--output-format")).toBe("stream-json");
  });

  it("R4.3 pins the V3 engine so the agent config and trust semantics are deterministic", () => {
    expect(valueAfter(spec.args, "--agent-engine")).toBe("v3");
  });

  it("R4.3/R4.5 uses the examinee agent and trusts only the ghost-exam server", () => {
    expect(valueAfter(spec.args, "--agent")).toBe(EXAMINEE_AGENT_NAME);
    expect(valueAfter(spec.args, "--trust-tools")).toBe(KIRO_TRUST_TOOLS);
    expect(KIRO_TRUST_TOOLS).toBe(`@${GHOST_EXAM_SERVER}`);
    // Workspace trust is granted for this launch only, never saved.
    expect(spec.args).toContain("--trust-workspace");
  });

  it("R4.3 never trusts all tools and names no foreign or built-in tool", () => {
    expect(spec.args).not.toContain("--trust-all-tools");
    expect(spec.args).not.toContain("-a");
    // The only trusted set is the ghost-exam server.
    const trust = valueAfter(spec.args, "--trust-tools") ?? "";
    expect(trust.split(",")).toEqual([`@${GHOST_EXAM_SERVER}`]);
  });

  it("R4.5 seeds the examinee agent config into the workspace for local-only discovery", () => {
    // Pin the literal seed path so a regression in the location fails here.
    expect(EXAMINEE_AGENT_FILE).toBe(".kiro/agents/examinee.json");
    const seed = spec.seedFiles.find((f) => f.relPath === EXAMINEE_AGENT_FILE);
    expect(seed).toBeDefined();
    expect(spec.seedFiles).toHaveLength(1);
    const agent = JSON.parse(seed!.contents) as Record<string, unknown>;
    // Tools: exactly the ghost-exam MCP server, nothing else.
    expect(agent.tools).toEqual([`@${GHOST_EXAM_SERVER}`]);
    // Exactly one MCP server, the ghost-exam server by absolute path.
    const mcp = agent.mcpServers as Record<string, unknown>;
    expect(Object.keys(mcp)).toEqual([GHOST_EXAM_SERVER]);
    const entry = mcp[GHOST_EXAM_SERVER] as Record<string, unknown>;
    expect(entry.command).toBe(baseCtx.server.serverCommand);
    expect(entry.args).toEqual(baseCtx.server.serverArgs);
    expect(entry.env).toEqual(baseCtx.server.env);
  });

  it("R4.5/R3.1 isolates the examinee: no hooks, no resources, empty unbiased prompt", () => {
    const agent = buildExamineeAgentConfig(baseCtx);
    expect(agent.resources).toEqual([]);
    expect(agent.hooks).toEqual({});
    expect(agent.prompt).toBe("");
    // Permissions grant only ghost-exam MCP and deny the built-in capabilities.
    const perms = agent.permissions as { rules: Array<Record<string, unknown>> };
    const allow = perms.rules.filter((r) => r.effect === "allow");
    expect(allow).toHaveLength(1);
    expect(allow[0]).toMatchObject({
      capability: "mcp",
      match: [`${GHOST_EXAM_SERVER}/*`],
    });
    const denied = perms.rules
      .filter((r) => r.effect === "deny")
      .map((r) => r.capability);
    expect(denied).toContain("fs_read");
    expect(denied).toContain("fs_write");
    expect(denied).toContain("shell");
  });

  it("R4.* roots the launch at the supplied temp workspace, prompt as trailing input, stdin closed", () => {
    expect(spec.cwd).toBe(baseCtx.workspaceDir);
    expect(spec.args[spec.args.length - 1]).toBe(baseCtx.examineePrompt);
    expect(spec.stdin).toBe("ignore");
  });

  it("R2.7/R19.4 strips raw API-credential env vars and never copies the Kiro login", () => {
    const launched = buildKiroLaunch({
      ...baseCtx,
      baseEnv: {
        PATH: "/usr/bin",
        HOME: "/home/clerk",
        ANTHROPIC_API_KEY: "sk-should-be-removed",
        OPENAI_API_KEY: "sk-also-removed",
        OPENAI_BASE_URL: "https://example.invalid",
        KIRO_API_KEY: "sk-kiro-removed",
      },
    });
    expect(launched.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(launched.env.OPENAI_API_KEY).toBeUndefined();
    expect(launched.env.OPENAI_BASE_URL).toBeUndefined();
    expect(launched.env.KIRO_API_KEY).toBeUndefined();
    // The subscription login lives in HOME's Kiro config; HOME is preserved,
    // never relocated, and no credential value reaches argv.
    expect(launched.env.HOME).toBe("/home/clerk");
    expect(launched.env.PATH).toBe("/usr/bin");
    expect(launched.args.join(" ")).not.toContain("sk-");
    // No credential-shaped value lands in the seeded agent config either.
    expect(launched.seedFiles[0]!.contents).not.toContain("sk-");
  });

  it("R4.3 refuses an empty examinee prompt and an empty model", () => {
    expect(() =>
      buildKiroLaunch({ ...baseCtx, examineePrompt: "" }),
    ).toThrow(/examinee prompt/i);
    expect(() =>
      buildKiroLaunch({ ...baseCtx, requestedModel: "" }),
    ).toThrow(/model/i);
  });
});

describe("parseKiroLog", () => {
  const parsed = parseKiroLog(sampleLog);

  it("R6.3 records the reported model (distinct from the requested id)", () => {
    expect(parsed.reportedModel).toBe("claude-sonnet-4-5-20250929");
    expect(parsed.reportedModel).not.toBe(baseCtx.requestedModel);
  });

  it("R6.6 extracts token usage from the session result event", () => {
    expect(parsed.tokens.inputTokens).toBe(4820);
    expect(parsed.tokens.cachedInputTokens).toBe(1536);
    expect(parsed.tokens.outputTokens).toBe(690);
  });

  it("R6.4 reports a missing usage field as null, not 0", () => {
    expect(parsed.tokens.reasoningTokens).toBeNull();
    expect(parsed.tokens.reasoningTokens).not.toBe(0);
  });

  it("R6.6 records harness-reported credits when present", () => {
    expect(parsed.credits).toBe(3.4);
  });

  it("R6.6 reports credits as null when the harness does not report them", () => {
    const noCredits = parseKiroLog(
      '{"method":"session/result","params":{"usage":{"input_tokens":1}}}',
    );
    expect(noCredits.credits).toBeNull();
    expect(noCredits.credits).not.toBe(0);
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
    expect(
      auditTools({ calls: parsed.toolCalls, parsed: parsed.parsed }),
    ).toEqual({ audited: true, nonGhostExamCalls: 0 });
  });

  it("R7.1 counts a foreign MCP tool named `type` as non-ghost-exam by its qualifier", () => {
    const foreign = parseKiroLog(
      [
        '{"method":"session/update","params":{"update":{"sessionUpdate":"tool_call","title":"@other/type"}}}',
        '{"method":"session/update","params":{"update":{"sessionUpdate":"tool_call","title":"fs_read"}}}',
      ].join("\n"),
    );
    // A foreign-server `type` resolves to the `other` server, not ghost_exam.
    expect(foreign.toolCalls[0]?.server).toBe("other");
    expect(foreign.toolCalls[0]?.leaf).toBe("type");
    expect(foreign.toolCalls[0]?.qualifiedName).toBe("other/type");
    // A built-in tool carries no server qualifier.
    expect(foreign.toolCalls[1]?.server).toBeNull();
    expect(foreign.toolCalls[1]?.leaf).toBe("fs_read");
    for (const call of foreign.toolCalls) {
      expect(call.server).not.toBe(GHOST_EXAM_SERVER);
    }
    const audit = auditTools({
      calls: foreign.toolCalls,
      parsed: foreign.parsed,
    });
    expect(audit).toEqual({ audited: true, nonGhostExamCalls: 2 });
  });

  it("R6.6 parses the tool_name/name field spellings and an unprefixed server/leaf", () => {
    const alt = parseKiroLog(
      [
        '{"method":"session/update","params":{"update":{"sessionUpdate":"tool_call","tool_name":"ghost_exam/press"}}}',
        '{"type":"tool_call","name":"ghost_exam/wait"}',
      ].join("\n"),
    );
    expect(alt.toolCalls[0]?.qualifiedName).toBe("ghost_exam/press");
    expect(alt.toolCalls[0]?.server).toBe(GHOST_EXAM_SERVER);
    expect(alt.toolCalls[1]?.qualifiedName).toBe("ghost_exam/wait");
    expect(alt.toolCalls[1]?.server).toBe(GHOST_EXAM_SERVER);
  });

  it("R7.4 fails closed on an empty or unparseable log (parsed:false, never a clean 0)", () => {
    const empty = parseKiroLog("");
    expect(empty.parsed).toBe(false);
    expect(empty.toolCalls).toEqual([]);
    expect(empty.credits).toBeNull();
    const garbage = parseKiroLog("not json\nalso not json");
    expect(garbage.parsed).toBe(false);
    // The audit of a failed-closed parse is `unknown`, not a passing zero.
    expect(auditTools({ calls: empty.toolCalls, parsed: empty.parsed })).toEqual({
      audited: false,
      nonGhostExamCalls: 0,
    });
  });

  it("R6.6 recovers usage and model across a malformed line", () => {
    const withGarbage = parseKiroLog(
      [
        "not json",
        '{"method":"session/new","params":{"session":{"model":"m"}}}',
        '{"method":"session/result","params":{"usage":{"input_tokens":1}}}',
      ].join("\n"),
    );
    expect(withGarbage.reportedModel).toBe("m");
    expect(withGarbage.tokens.inputTokens).toBe(1);
    expect(withGarbage.parsed).toBe(true);
  });
});

describe("createKiroHarness", () => {
  it("R4.3 exposes the Harness interface wired to build and parse", () => {
    const harness = createKiroHarness("kiro-cli 3.8.1");
    expect(harness.name).toBe("kiro");
    expect(harness.version).toBe("kiro-cli 3.8.1");
    const spec = harness.buildLaunchSpec(baseCtx);
    expect(spec.args[0]).toBe("chat");
    const p = harness.parseLog(sampleLog);
    expect(p.reportedModel).toBe("claude-sonnet-4-5-20250929");
    // No offline driver: real harnesses are spawned, not run in-process.
    expect(harness.runOffline).toBeUndefined();
  });
});
