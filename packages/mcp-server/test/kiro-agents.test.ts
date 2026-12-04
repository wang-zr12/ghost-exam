// Repository agent configs and the installable Power format (R1, R2, R4, R5.1).
//
// The examinee config is a static mirror of the runner's verified
// `buildExamineeAgentConfig` output (the single source of truth for runtime
// isolation). These tests assert the tracked configs parse, match the expected
// shape, and keep the examinee isolated to the ghost-exam server with
// fail-closed permissions, no built-in tool, no second MCP server, and no
// resources / hooks / prompt. The proctor is a separate, guarded config that
// carries no examinee tools. The Power bundle carries the four required files
// and declares the ghost-exam server.

import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Direct source import of the single source of truth for examinee isolation.
import { buildExamineeAgentConfig } from "../../runner/src/harness/kiro.js";
import type { AttemptContext } from "../../runner/src/harness/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "..", "..", "..");

function readJson(relPath: string): Record<string, unknown> {
  const text = readFileSync(resolve(REPO_ROOT, relPath), "utf8");
  return JSON.parse(text) as Record<string, unknown>;
}

const EXAMINEE = ".kiro/agents/examinee.json";
const PROCTOR = ".kiro/agents/proctor.json";
const POWER_DIR = "power/ghost-exam";

/** An AttemptContext fixture to build the reference examinee config from. */
function fixtureCtx(): AttemptContext {
  return {
    runId: "run-1",
    taskId: "t1",
    requestedModel: "test-model",
    examineePrompt: "the examinee prompt text",
    workspaceDir: "/tmp/workspace",
    server: {
      serverCommand: "node",
      serverArgs: ["--import", "/abs/loader.mjs", "/abs/bin.ts"],
      env: {
        GHOST_EXAM_TASK: "t1",
        GHOST_EXAM_EXAM_DIR: "/abs/exam/v1",
        GHOST_EXAM_RUNS_DIR: "/abs/runs",
        GHOST_EXAM_CANDIDATE: "{}",
        GHOST_EXAM_RUN_ID: "run-1",
      },
    },
    baseEnv: {},
  };
}

describe("examinee agent config (R1, R5.1, R5.3)", () => {
  it("R5.1 parses and matches the expected agent-config shape", () => {
    const cfg = readJson(EXAMINEE);
    expect(cfg.name).toBe("examinee");
    expect(typeof cfg.description).toBe("string");
    expect(cfg.resources).toEqual([]);
    expect(cfg.hooks).toEqual({});
    expect(cfg.prompt).toBe("");
  });

  it("R1.2 R4.5 exposes only the ghost-exam server tools and lists no built-in tool", () => {
    const cfg = readJson(EXAMINEE);
    expect(cfg.tools).toEqual(["@ghost_exam"]);
    // No built-in tool name appears anywhere in `tools`.
    for (const name of ["read", "write", "shell", "fs_read", "fs_write", "code"]) {
      expect((cfg.tools as string[])).not.toContain(name);
    }
  });

  it("R1.1 declares ghost_exam as its only MCP server", () => {
    const cfg = readJson(EXAMINEE);
    const servers = cfg.mcpServers as Record<string, unknown>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
  });

  it("R1.3 grants mcp only to ghost_exam/* and denies fs_read, fs_write and shell (fail closed)", () => {
    const cfg = readJson(EXAMINEE);
    const rules = (cfg.permissions as { rules: Array<Record<string, unknown>> }).rules;
    const has = (capability: string, effect: string, match: string) =>
      rules.some(
        (r) =>
          r.capability === capability &&
          r.effect === effect &&
          (r.match as string[]).includes(match),
      );
    expect(has("mcp", "allow", "ghost_exam/*")).toBe(true);
    expect(has("fs_read", "deny", "**")).toBe(true);
    expect(has("fs_write", "deny", "**")).toBe(true);
    expect(has("shell", "deny", "*")).toBe(true);
    // No allow rule for a filesystem or shell capability exists.
    expect(
      rules.some((r) => ["fs_read", "fs_write", "shell"].includes(r.capability as string) && r.effect === "allow"),
    ).toBe(false);
  });

  it("R1.4 carries no resources, no hooks and an empty prompt", () => {
    const cfg = readJson(EXAMINEE);
    expect(cfg.resources).toEqual([]);
    expect(cfg.hooks).toEqual({});
    expect(cfg.prompt).toBe("");
  });

  it("R1.2 R5.3 is structurally equivalent to buildExamineeAgentConfig (modulo the portable launch)", () => {
    const cfg = readJson(EXAMINEE);
    const reference = buildExamineeAgentConfig(fixtureCtx());

    // Everything except the mcpServers launch (which is a portable launch in the
    // tracked config, an absolute path in the runner's per-attempt config) must
    // match the verified reference exactly.
    expect(cfg.name).toBe(reference.name);
    expect(cfg.description).toBe(reference.description);
    expect(cfg.tools).toEqual(reference.tools);
    expect(cfg.permissions).toEqual(reference.permissions);
    expect(cfg.resources).toEqual(reference.resources);
    expect(cfg.hooks).toEqual(reference.hooks);
    expect(cfg.prompt).toBe(reference.prompt);

    // The sole MCP server name matches; the examinee sees no second server.
    const refServers = reference.mcpServers as Record<string, unknown>;
    const cfgServers = cfg.mcpServers as Record<string, unknown>;
    expect(Object.keys(cfgServers)).toEqual(Object.keys(refServers));
  });

  it("R4.4 references no credential or key env var", () => {
    const text = readFileSync(resolve(REPO_ROOT, EXAMINEE), "utf8");
    for (const key of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "KIRO_API_KEY", "AWS_BEARER_TOKEN_BEDROCK", ".env"]) {
      expect(text).not.toContain(key);
    }
  });
});

describe("proctor agent config (R2)", () => {
  it("R2.1 is a separate config from the examinee", () => {
    const proctor = readJson(PROCTOR);
    expect(proctor.name).toBe("proctor");
    expect(proctor.name).not.toBe("examinee");
  });

  it("R2.2 does not expose the examinee ghost-exam tools and the examinee carries no proctor capability", () => {
    const proctor = readJson(PROCTOR);
    expect(proctor.tools).not.toContain("@ghost_exam");
    // The proctor has no mcpServers entry for ghost_exam.
    expect(proctor.mcpServers ?? {}).toEqual({});

    const examinee = readJson(EXAMINEE);
    // The examinee has no shell / write built-ins the proctor needs.
    for (const name of ["shell", "write", "read"]) {
      expect((examinee.tools as string[])).not.toContain(name);
    }
  });

  it("R2.3 grants repository and build access only through explicit, scoped rules (never ** / *)", () => {
    const proctor = readJson(PROCTOR);
    const rules = (proctor.permissions as { rules: Array<Record<string, unknown>> }).rules;
    const allowRules = rules.filter((r) => r.effect === "allow");
    expect(allowRules.length).toBeGreaterThan(0);
    for (const r of allowRules) {
      for (const m of r.match as string[]) {
        // No allow rule may use the wildcard-everything patterns.
        expect(m).not.toBe("**");
        expect(m).not.toBe("*");
      }
    }
    // Fail-closed deny rules close everything the scoped allows did not open.
    expect(rules.some((r) => r.capability === "fs_read" && r.effect === "deny" && (r.match as string[]).includes("**"))).toBe(true);
    expect(rules.some((r) => r.capability === "shell" && r.effect === "deny" && (r.match as string[]).includes("*"))).toBe(true);
  });

  it("R4.4 references no credential or key env var", () => {
    const text = readFileSync(resolve(REPO_ROOT, PROCTOR), "utf8");
    for (const key of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "KIRO_API_KEY", ".env"]) {
      expect(text).not.toContain(key);
    }
  });
});

describe("workspace MCP config (R3)", () => {
  it("R3.1 R3.3 declares the ghost_exam server and omits GHOST_EXAM_TASK (operator mode)", () => {
    const cfg = readJson(".kiro/settings/mcp.json");
    const servers = cfg.mcpServers as Record<string, { env?: Record<string, string> }>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
    expect(servers.ghost_exam.env).toBeDefined();
    expect(Object.keys(servers.ghost_exam.env!)).not.toContain("GHOST_EXAM_TASK");
    // It directs runs to an external run dir via GHOST_EXAM_RUNS_DIR.
    expect(Object.keys(servers.ghost_exam.env!)).toContain("GHOST_EXAM_RUNS_DIR");
  });
});

describe("local Ghost Exam Power bundle (R4)", () => {
  it("R4.1 includes plugin.json, mcp.json, dev.kiro/INSTRUCTIONS.md and steering/operating-dos.md", () => {
    for (const rel of [
      "plugin.json",
      "mcp.json",
      "dev.kiro/INSTRUCTIONS.md",
      "steering/operating-dos.md",
    ]) {
      expect(existsSync(resolve(REPO_ROOT, POWER_DIR, rel)), `${rel} exists`).toBe(true);
    }
  });

  it("R5.1 plugin.json parses and carries name, version and description", () => {
    const manifest = readJson(`${POWER_DIR}/plugin.json`);
    expect(typeof manifest.name).toBe("string");
    expect(typeof manifest.version).toBe("string");
    expect(typeof manifest.description).toBe("string");
  });

  it("R4.2 mcp.json declares the ghost_exam server and exposes only the seven examinee tools (GHOST_EXAM_TASK locks a single task, dropping list_tasks)", () => {
    const cfg = readJson(`${POWER_DIR}/mcp.json`);
    const servers = cfg.mcpServers as Record<string, { env?: Record<string, string> }>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
    // Setting GHOST_EXAM_TASK puts the server in harness mode, so list_tasks is
    // never registered and the examinee sees exactly the seven exam tools.
    expect(Object.keys(servers.ghost_exam.env!)).toContain("GHOST_EXAM_TASK");
  });

  it("R4.4 the Power references no credential or key env var", () => {
    for (const rel of ["plugin.json", "mcp.json", "dev.kiro/INSTRUCTIONS.md", "steering/operating-dos.md"]) {
      const text = readFileSync(resolve(REPO_ROOT, POWER_DIR, rel), "utf8");
      for (const key of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "KIRO_API_KEY", "AWS_BEARER_TOKEN_BEDROCK"]) {
        expect(text, `${rel} has no ${key}`).not.toContain(key);
      }
    }
  });
});
