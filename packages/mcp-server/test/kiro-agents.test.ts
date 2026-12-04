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

  it("R1.1 declares ghost_exam as its only MCP server, launched by the installed local command", () => {
    const cfg = readJson(EXAMINEE);
    const servers = cfg.mcpServers as Record<string, { command?: string; args?: string[]; env?: unknown }>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
    // Portable launch: the installed local command on PATH, assigned mode, no
    // env interpolation and no npx download.
    expect(servers.ghost_exam.command).toBe("ghost-exam-practice");
    expect(servers.ghost_exam.args).toEqual(["kiro", "--assigned"]);
    expect(servers.ghost_exam.env).toBeUndefined();
    const text = readFileSync(resolve(REPO_ROOT, EXAMINEE), "utf8");
    expect(text).not.toContain("npx");
    expect(text).not.toContain("${");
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

  it("R2.2 exposes the ghost-exam tools in operator mode, not as a locked examinee, and the examinee carries no proctor capability", () => {
    const proctor = readJson(PROCTOR);
    // The proctor explores reference steps through the operator-mode ghost-exam
    // tools: it declares @ghost_exam launched without --assigned (operator mode),
    // so it is not a locked ranked examinee.
    expect(proctor.tools).toContain("@ghost_exam");
    const servers = proctor.mcpServers as Record<string, { command?: string; args?: string[] }>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
    expect(servers.ghost_exam.command).toBe("ghost-exam-practice");
    expect(servers.ghost_exam.args).toEqual(["kiro"]);
    expect(servers.ghost_exam.args).not.toContain("--assigned");

    const examinee = readJson(EXAMINEE);
    // The examinee has no shell / write built-ins the proctor needs.
    for (const name of ["shell", "write", "read"]) {
      expect((examinee.tools as string[])).not.toContain(name);
    }
  });

  it("R2.3 carries the workspace integrity guard hook (mirrors the builder protection)", () => {
    const proctor = readJson(PROCTOR);
    const hooks = proctor.hooks as { PreToolUse?: Array<{ matcher?: string; action?: { command?: string } }> };
    const pre = hooks.PreToolUse ?? [];
    for (const matcher of ["shell", "write", "read"]) {
      const entry = pre.find((h) => h.matcher === matcher);
      expect(entry, `PreToolUse guard for ${matcher}`).toBeDefined();
      expect(entry!.action?.command).toContain("scripts/hooks/guard.mjs");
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
  it("R3.1 R3.3 declares the ghost_exam server by the installed local command in operator mode", () => {
    const cfg = readJson(".kiro/settings/mcp.json");
    const servers = cfg.mcpServers as Record<string, { command?: string; args?: string[]; env?: unknown }>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
    // Operator mode: the practice command without --assigned, so list_tasks is
    // available and the operator chooses the task.
    expect(servers.ghost_exam.command).toBe("ghost-exam-practice");
    expect(servers.ghost_exam.args).toEqual(["kiro"]);
    expect(servers.ghost_exam.args).not.toContain("--assigned");
    // No env interpolation and no npx download: the wrapper sets the run dir to
    // an external practice directory on its own.
    expect(servers.ghost_exam.env).toBeUndefined();
    const text = readFileSync(resolve(REPO_ROOT, ".kiro/settings/mcp.json"), "utf8");
    expect(text).not.toContain("npx");
    expect(text).not.toContain("${");
  });
});

describe("local Ghost Exam Power bundle (R4)", () => {
  it("R4.1 includes plugin.json, mcp.json, dev.kiro/INSTRUCTIONS.md and dev.kiro/steering/operating-dos.md", () => {
    for (const rel of [
      "plugin.json",
      "mcp.json",
      "dev.kiro/INSTRUCTIONS.md",
      "dev.kiro/steering/operating-dos.md",
    ]) {
      expect(existsSync(resolve(REPO_ROOT, POWER_DIR, rel)), `${rel} exists`).toBe(true);
    }
  });

  it("R5.1 plugin.json matches the Kiro plugin manifest schema and drops invented keys", () => {
    const manifest = readJson(`${POWER_DIR}/plugin.json`);
    expect(manifest.$schema).toBe(
      "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
    );
    expect(manifest.name).toBe("ghost-exam");
    expect(typeof manifest.version).toBe("string");
    expect(typeof manifest.description).toBe("string");
    expect(manifest.author).toEqual({ name: "Ghost Exam contributors" });
    expect(manifest.keywords).toEqual(["dos", "legacy", "terminal", "exam"]);
    // The invented mcp/steering/instructions manifest keys are gone.
    for (const key of ["mcp", "steering", "instructions"]) {
      expect(manifest[key], `plugin.json must not carry ${key}`).toBeUndefined();
    }
  });

  it("R4.2 mcp.json uses the standard stdio schema and the assigned practice command (seven examinee tools, no list_tasks)", () => {
    const cfg = readJson(`${POWER_DIR}/mcp.json`);
    expect((cfg.$schema as string).endsWith("mcp.schema.json")).toBe(true);
    const servers = cfg.mcpServers as Record<string, { type?: string; command?: string; args?: string[]; env?: unknown }>;
    expect(Object.keys(servers)).toEqual(["ghost_exam"]);
    expect(servers.ghost_exam.type).toBe("stdio");
    // Assigned mode locks a single task, so list_tasks is never registered and
    // the examinee sees exactly the seven exam tools.
    expect(servers.ghost_exam.command).toBe("ghost-exam-practice");
    expect(servers.ghost_exam.args).toEqual(["kiro", "--assigned"]);
    expect(servers.ghost_exam.env).toBeUndefined();
    const text = readFileSync(resolve(REPO_ROOT, POWER_DIR, "mcp.json"), "utf8");
    expect(text).not.toContain("npx");
    expect(text).not.toContain("${");
  });

  it("R4.4 the Power references no credential or key env var", () => {
    for (const rel of ["plugin.json", "mcp.json", "dev.kiro/INSTRUCTIONS.md", "dev.kiro/steering/operating-dos.md"]) {
      const text = readFileSync(resolve(REPO_ROOT, POWER_DIR, rel), "utf8");
      for (const key of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "KIRO_API_KEY", "AWS_BEARER_TOKEN_BEDROCK"]) {
        expect(text, `${rel} has no ${key}`).not.toContain(key);
      }
    }
  });
});
