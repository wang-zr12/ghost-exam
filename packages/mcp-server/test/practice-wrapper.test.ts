// The installed local practice command `scripts/ghost-exam-practice` (R3, R4).
//
// The release ships this executable on PATH instead of an unpublished npm
// package. It is the command every authored config launches:
//   - operator mode:  ghost-exam-practice kiro            (list + choose task)
//   - assigned mode:  ghost-exam-practice kiro --assigned (locked single task)
//   - Claude Code:     ghost-exam-practice claude-code [--assigned]
// It mints a unique run id and an external trace directory on its own, with no
// env interpolation and no npx download.
//
// Argument validation happens before the wrapper imports the MCP entry (and
// boots v86), so these fast tests spawn it for the invalid cases and assert the
// launcher's static contract for the valid ones.

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "..", "..", "..");
const WRAPPER = resolve(REPO_ROOT, "scripts", "ghost-exam-practice");

function run(args: string[]): { status: number | null; stderr: string } {
  const res = spawnSync("node", [WRAPPER, ...args], { encoding: "utf8", timeout: 15000 });
  return { status: res.status, stderr: res.stderr ?? "" };
}

const USAGE = "Usage: ghost-exam-practice <kiro|claude-code> [--assigned]";

describe("ghost-exam-practice CLI contract (R3, R4)", () => {
  it("R4.5 rejects a missing harness with a usage message", () => {
    const res = run([]);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain(USAGE);
  });

  it("R4.5 rejects an unknown harness", () => {
    const res = run(["bogus"]);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain(USAGE);
  });

  it("R4.5 rejects a bad mode flag", () => {
    const res = run(["kiro", "--wrong"]);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain(USAGE);
  });

  it("R4.5 rejects extra positional arguments", () => {
    const res = run(["kiro", "--assigned", "extra"]);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain(USAGE);
  });

  it("R3.3 R4.2 the launcher admits only kiro and claude-code, sets assigned/operator mode, and uses no npx or interpolation", () => {
    const src = readFileSync(WRAPPER, "utf8");
    expect(src).toContain('["kiro", "claude-code"]');
    // Assigned mode locks a single task (defaults to t1); operator mode clears it.
    expect(src).toContain('"t1"');
    expect(src).toContain("delete process.env.GHOST_EXAM_TASK");
    // Portable launcher: no unpublished npm package via npx, no env interpolation.
    expect(src).not.toContain("npx");
    expect(src).not.toContain("${");
    // It mints an external trace dir and a fresh run id on its own.
    expect(src).toContain("GHOST_EXAM_RUNS_DIR");
    expect(src).toContain("delete process.env.GHOST_EXAM_RUN_ID");
  });
});
