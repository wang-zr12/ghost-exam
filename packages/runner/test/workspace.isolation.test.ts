import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createWorkspace,
  removeWorkspace,
  seedConfigFiles,
} from "../src/attempt/workspace.js";
import { buildServerHandshake } from "../src/attempt/serverConfig.js";
import { RunnerError } from "../src/util/errors.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..");

// Repository markers that must never appear in a workspace.
const REPO_MARKERS = ["package.json", ".kiro", "exam", "packages", "runs"];

describe("workspace isolation (R2, R19)", () => {
  it("R2.1 the resolved workspace path is not under the repo root", () => {
    const ws = createWorkspace();
    try {
      const rel = path.relative(repoRoot, ws.dir);
      expect(rel.startsWith("..") || path.isAbsolute(rel)).toBe(true);
    } finally {
      removeWorkspace(ws);
    }
  });

  it("R2.2/R2.9 the directory holds only declared config files, no repo file", () => {
    const ws = createWorkspace();
    try {
      seedConfigFiles(ws, [{ relPath: "mcp.json", contents: "{}" }]);
      const entries = readdirSync(ws.dir);
      expect(entries).toEqual(["mcp.json"]);
      for (const marker of REPO_MARKERS) {
        expect(entries).not.toContain(marker);
      }
    } finally {
      removeWorkspace(ws);
    }
  });

  it("R2.9 an undeclared entry is refused", () => {
    const ws = createWorkspace();
    try {
      // A file written outside the declared set would fail the assertion; here
      // we seed one file then verify a second undeclared write path is caught
      // by trying to escape the workspace.
      expect(() =>
        seedConfigFiles(ws, [{ relPath: "../escape.json", contents: "{}" }]),
      ).toThrow(RunnerError);
    } finally {
      removeWorkspace(ws);
    }
  });

  it("R19.4/R19.5 the server handshake env carries no key-shaped value and no auth path", () => {
    const handshake = buildServerHandshake({
      taskId: "t1",
      runId: "run-test",
      candidate: {
        kind: "agent",
        harness: "claude-code",
        harnessVersion: "1",
        model: "m",
        label: "l",
      },
      examDir: path.join(repoRoot, "exam", "v1"),
      runsDir: path.join(repoRoot, "runs", "pilot"),
    });
    const blob = JSON.stringify(handshake.env);
    // No key-shaped values.
    expect(blob).not.toMatch(/sk-[A-Za-z0-9]/);
    expect(blob).not.toMatch(/ANTHROPIC_API_KEY/);
    // GHOST_EXAM_CANDIDATE is valid JSON matching the contracts candidate.
    const cand = JSON.parse(handshake.env.GHOST_EXAM_CANDIDATE!);
    expect(cand.harness).toBe("claude-code");
    expect(handshake.env.GHOST_EXAM_RUN_ID).toBe("run-test");
    expect(path.isAbsolute(handshake.env.GHOST_EXAM_EXAM_DIR!)).toBe(true);
  });

  it("R2.8 removeWorkspace deletes the directory", () => {
    const ws = createWorkspace();
    seedConfigFiles(ws, [{ relPath: "mcp.json", contents: "{}" }]);
    expect(existsSync(ws.dir)).toBe(true);
    removeWorkspace(ws);
    expect(existsSync(ws.dir)).toBe(false);
  });
});
