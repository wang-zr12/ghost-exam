import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildCodexLaunch,
  createCodexHarness,
  parseCodexLog,
  defaultCodexDriverPath,
  isSourceDriverPath,
  CODEX_DRIVER_CONFIG_FILE,
  CODEX_HARNESS_NAME,
  GHOST_EXAM_SERVER,
} from "../src/harness/codex.js";
import {
  buildCodexDriverConfig,
  buildCodexAppServerArgs,
  fixReasoningEffortFor,
  turnStartEffortFor,
  stripCodexCredentials,
  CODEX_CLI_FEATURE_OVERRIDES,
  CODEX_FLAGSHIP_MODEL,
  CODEX_FALLBACK_MODEL,
  CODEX_PINNED_REASONING_EFFORT,
} from "../src/harness/codex-launch.js";
import {
  buildTurnStartParams,
  buildTurnStartItems,
  threadIdFromStartResult,
} from "../src/harness/codex-protocol.js";
import { defaultTsxLoaderPath } from "../src/attempt/serverConfig.js";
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
  requestedModel: "gpt-6.2-astra",
  examineePrompt: "You are the night clerk. Call start_exam and follow the memo.",
  workspaceDir: "/tmp/ghost-exam-abc123",
  server: {
    serverCommand: "/abs/path/to/node",
    serverArgs: ["--import", "/abs/loader.mjs", "/abs/bin.ts"],
    env: {
      GHOST_EXAM_TASK: "t1",
      GHOST_EXAM_RUN_ID: "run-20991031-234700-abc123de",
    },
  },
  baseEnv: {},
};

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

// A built (dist) driver path and a source (src) driver path, so the two launch
// shapes can be asserted without touching the real filesystem. The compiled
// driver runs with plain node; the source driver needs the tsx loader so its
// `./*.js` imports resolve to the `.ts` sources.
const builtDriverPath = resolve(here, "..", "dist", "harness", "codex-driver.mjs");
const sourceDriverPath = resolve(here, "..", "src", "harness", "codex-driver.mjs");

describe("buildCodexLaunch (app-server driver)", () => {
  const spec = buildCodexLaunch(baseCtx);

  it("R4.2 the committed default driver is a source-mode driver (runs under src/)", () => {
    // The default driver sits in src/harness/, so plain node cannot resolve its
    // sibling `.js` imports; it must be launched through the tsx loader.
    expect(defaultCodexDriverPath()).toBe(sourceDriverPath);
    expect(isSourceDriverPath(defaultCodexDriverPath())).toBe(true);
    expect(isSourceDriverPath(builtDriverPath)).toBe(false);
  });

  it("R4.2 source-mode launch runs node --import <abs tsx loader> before the driver .mjs", () => {
    // The runner spawns exactly one child: node, with the native tsx loader
    // imported first so the source driver's `./codex-protocol.js` etc. resolve
    // to the `.ts` sources (the same loader the MCP server launch uses). The
    // raw-log capture and wall-clock kill are the same as every harness.
    const loader = resolve(defaultTsxLoaderPath());
    expect(spec.command).toBe(process.execPath);
    expect(spec.args).toEqual([
      "--import",
      loader,
      sourceDriverPath,
      "--config",
      `${baseCtx.workspaceDir}/${CODEX_DRIVER_CONFIG_FILE}`,
    ]);
    // The loader precedes the driver entry, and the --config flag follows it.
    expect(spec.args.indexOf("--import")).toBeLessThan(
      spec.args.indexOf(sourceDriverPath),
    );
    expect(spec.args.indexOf(sourceDriverPath)).toBeLessThan(
      spec.args.indexOf("--config"),
    );
  });

  it("R4.2 source-mode launch accepts an explicit tsx loader override", () => {
    const launched = buildCodexLaunch(baseCtx, {
      tsxLoaderPath: "/abs/custom/loader.mjs",
    });
    expect(launched.args).toEqual([
      "--import",
      "/abs/custom/loader.mjs",
      sourceDriverPath,
      "--config",
      `${baseCtx.workspaceDir}/${CODEX_DRIVER_CONFIG_FILE}`,
    ]);
  });

  it("R4.2 built-mode launch runs plain node on the dist driver .mjs (no loader)", () => {
    // The compiled driver copied into dist/harness/ sits next to its compiled
    // `.js` siblings, so plain `node codex-driver.mjs` resolves them directly:
    // no --import, the driver entry is argv[0].
    const built = buildCodexLaunch(baseCtx, { driverPath: builtDriverPath });
    expect(built.command).toBe(process.execPath);
    expect(built.args).toEqual([
      builtDriverPath,
      "--config",
      `${baseCtx.workspaceDir}/${CODEX_DRIVER_CONFIG_FILE}`,
    ]);
    expect(built.args).not.toContain("--import");
  });

  it("R4.2 honors an explicit node binary override", () => {
    const built = buildCodexLaunch(baseCtx, {
      driverPath: builtDriverPath,
      nodeBin: "/abs/node",
    });
    expect(built.command).toBe("/abs/node");
    expect(built.args[0]).toBe(builtDriverPath);
  });

  it("R4.2 seeds the driver config as a workspace file (no credential on argv)", () => {
    expect(spec.seedFiles).toHaveLength(1);
    expect(spec.seedFiles[0]!.relPath).toBe(CODEX_DRIVER_CONFIG_FILE);
    const config = JSON.parse(spec.seedFiles[0]!.contents);
    expect(config.requestedModel).toBe(baseCtx.requestedModel);
    expect(config.examineePrompt).toBe(baseCtx.examineePrompt);
    expect(config.mcpServer.command).toBe(baseCtx.server.serverCommand);
    expect(config.mcpServer.args).toEqual(baseCtx.server.serverArgs);
    // No raw credential value anywhere in argv.
    expect(spec.args.join(" ")).not.toContain("sk-");
  });

  it("R4.* roots the child at the supplied temp workspace, stdin closed", () => {
    expect(spec.cwd).toBe(baseCtx.workspaceDir);
    expect(spec.stdin).toBe("ignore");
  });

  it("R2.7/R19.4 strips raw API-credential env vars but never relocates the Codex login", () => {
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
    // The subscription login lives under CODEX_HOME; it is preserved, never relocated.
    expect(launched.env.CODEX_HOME).toBe("/home/clerk/.codex");
    expect(launched.env.PATH).toBe("/usr/bin");
    expect(launched.args.join(" ")).not.toContain("sk-");
    expect(JSON.stringify(launched.seedFiles)).not.toContain("sk-");
  });

  it("R4.2 refuses an empty examinee prompt and an empty model", () => {
    expect(() => buildCodexLaunch({ ...baseCtx, examineePrompt: "" })).toThrow(
      /examinee prompt/i,
    );
    expect(() => buildCodexLaunch({ ...baseCtx, requestedModel: "" })).toThrow(
      /model/i,
    );
  });
});

describe("buildCodexDriverConfig / app-server args", () => {
  it("R4.2 app-server args pass the model catalog by literal path and harden features", () => {
    const args = buildCodexAppServerArgs("/tmp/scratch/model_catalog.json");
    expect(args[0]).toBe("app-server");
    const overrides = configOverrides(args);
    expect(overrides).toContain("model_catalog_json=/tmp/scratch/model_catalog.json");
    expect(overrides).toContain('web_search="disabled"');
    expect(overrides).toContain("features.goals=false");
    expect(overrides).toContain("features.sleep_tool=false");
    expect(overrides).toContain("features.multi_agent=false");
    expect(overrides).toContain(
      "tools.experimental_request_user_input.enabled=false",
    );
    expect(overrides).toContain("features.skip_host_skill_discovery=true");
    for (const feature of [
      "shell_tool",
      "unified_exec",
      "view_image",
      "computer_use",
      "apps",
      "plugins",
      "image_generation",
      "code_mode",
      "code_mode_host",
      "browser_use",
    ]) {
      expect(overrides).toContain(`features.${feature}=false`);
    }
    // No modelProvider override is emitted in the normal launch.
    expect(overrides.some((o) => o.startsWith("model_provider"))).toBe(false);
  });

  it("R4.2 app-server args require a catalog path", () => {
    expect(() => buildCodexAppServerArgs("")).toThrow(/catalog/i);
  });

  it("R4.2 pins medium reasoning effort for the flagship only, preserving gpt-6-luna", () => {
    expect(fixReasoningEffortFor(CODEX_FLAGSHIP_MODEL)).toBe(true);
    expect(fixReasoningEffortFor("gpt-6-luna")).toBe(false);
    const flagship = buildCodexDriverConfig(baseCtx);
    expect(flagship.fixReasoningEffort).toBe(true);
    const luna = buildCodexDriverConfig({ ...baseCtx, requestedModel: "gpt-6-luna" });
    expect(luna.fixReasoningEffort).toBe(false);
  });

  it("R4.2 driver config carries the hardening overrides verbatim", () => {
    const config = buildCodexDriverConfig(baseCtx);
    expect(config.cliFeatureOverrides).toEqual([...CODEX_CLI_FEATURE_OVERRIDES]);
  });

  it("R2.7 stripCodexCredentials drops raw keys and keeps everything else", () => {
    const env = stripCodexCredentials({
      PATH: "/usr/bin",
      CODEX_HOME: "/home/x/.codex",
      OPENAI_API_KEY: "sk-x",
      ANTHROPIC_AUTH_TOKEN: "tok",
      UNDEFINED: undefined,
    });
    expect(env.PATH).toBe("/usr/bin");
    expect(env.CODEX_HOME).toBe("/home/x/.codex");
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
    expect(env.UNDEFINED).toBeUndefined();
  });
});

describe("parseCodexLog (driver structured stream)", () => {
  const parsed = parseCodexLog(sampleLog);

  it("R6.3 records the reported model (distinct from the requested id)", () => {
    expect(parsed.reportedModel).toBe("gpt-5-codex-2025-11");
    expect(parsed.reportedModel).not.toBe(baseCtx.requestedModel);
  });

  it("R6.6 extracts token usage from the usage record", () => {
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
    expect(
      auditTools({ calls: parsed.toolCalls, parsed: parsed.parsed }),
    ).toEqual({ audited: true, nonGhostExamCalls: 0 });
  });

  it("R7.1 counts a foreign/built-in tool call recorded by the driver as non-ghost-exam", () => {
    const foreign = parseCodexLog(
      [
        '{"kind":"tool_call","namespace":"other","name":"type","forwarded":false}',
        '{"kind":"tool_call","namespace":null,"name":"shell","forwarded":false}',
      ].join("\n"),
    );
    expect(foreign.toolCalls[0]?.qualifiedName).toBe("other/type");
    expect(foreign.toolCalls[0]?.server).toBe("other");
    expect(foreign.toolCalls[1]?.server).toBeNull();
    expect(foreign.toolCalls[1]?.leaf).toBe("shell");
    const audit = auditTools({
      calls: foreign.toolCalls,
      parsed: foreign.parsed,
    });
    expect(audit).toEqual({ audited: true, nonGhostExamCalls: 2 });
  });

  it("R7.4 fails closed on an empty or unparseable stream (parsed:false, never a clean 0)", () => {
    const empty = parseCodexLog("");
    expect(empty.parsed).toBe(false);
    expect(empty.toolCalls).toEqual([]);
    const garbage = parseCodexLog("not json\nalso not json");
    expect(garbage.parsed).toBe(false);
    expect(
      auditTools({ calls: empty.toolCalls, parsed: empty.parsed }),
    ).toEqual({ audited: false, nonGhostExamCalls: 0 });
  });

  it("R6.6 recovers usage and model across a malformed line", () => {
    const withGarbage = parseCodexLog(
      [
        "not json",
        '{"kind":"model","model":"m"}',
        '{"kind":"usage","inputTokens":1}',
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
    expect(harness.name).toBe(CODEX_HARNESS_NAME);
    expect(harness.version).toBe("codex-cli 0.173.0");
    const spec = harness.buildLaunchSpec(baseCtx);
    // The default harness launches the source-mode driver through the tsx
    // loader: node --import <loader> <driver.mjs> --config <file>.
    expect(spec.command).toBe(process.execPath);
    expect(spec.args).toEqual([
      "--import",
      resolve(defaultTsxLoaderPath()),
      sourceDriverPath,
      "--config",
      `${baseCtx.workspaceDir}/${CODEX_DRIVER_CONFIG_FILE}`,
    ]);
    const parsed = harness.parseLog(sampleLog);
    expect(parsed.reportedModel).toBe("gpt-5-codex-2025-11");
    // No offline driver: real harnesses are spawned, not run in-process.
    expect(harness.runOffline).toBeUndefined();
  });

  it("R4.2 forwards the driver-path option so a built driver launches with plain node", () => {
    const harness = createCodexHarness("codex-cli 0.173.0", {
      driverPath: builtDriverPath,
    });
    const spec = harness.buildLaunchSpec(baseCtx);
    expect(spec.args[0]).toBe(builtDriverPath);
    expect(spec.args).not.toContain("--import");
  });
});
