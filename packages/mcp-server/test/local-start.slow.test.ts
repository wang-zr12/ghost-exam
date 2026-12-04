// A real local start_exam in an isolated External_Run_Dir (@slow, R5.2, R5.3).
//
// This boots the real DOS machine through the production `createSession`, in
// operator mode, pointed at a temp runs directory OUTSIDE the tracked `runs/`
// tree, and asserts: a memo returns from start_exam; the examinee-facing tool
// surface is exactly the seven Examinee_Tools (the Power runs the server with a
// locked task, so list_tasks is never registered); and the trace lands under
// the External_Run_Dir, outside tracked `runs/`.
//
// Tagged @slow: it restores the frozen snapshot and boots v86. Run with
// `npm run test:slow`. Requires the frozen snapshot cache (`npm run exam:prepare`).

import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync, existsSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSession } from "../src/session.js";
import { createServer } from "../src/server.js";
import type { ServerConfig } from "../src/config.js";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "..", "..", "..");
const EXAM_DIR = resolve(REPO_ROOT, "exam", "v1");
const TRACKED_RUNS = resolve(REPO_ROOT, "runs");

let externalRunDir: string | null = null;

afterEach(() => {
  if (externalRunDir && existsSync(externalRunDir)) {
    rmSync(externalRunDir, { recursive: true, force: true });
  }
  externalRunDir = null;
});

/** Collect every file under a directory tree. */
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function localConfig(runsDir: string): ServerConfig {
  return {
    // The Power runs the server with a locked task (harness mode) so the
    // examinee sees exactly the seven tools.
    mode: "harness",
    taskId: "t1",
    runsDir,
    candidate: {
      kind: "human",
      harness: "browser",
      harnessVersion: "local",
      model: "none",
      label: "practice",
    },
    examDir: EXAM_DIR,
    runId: "practice-local",
    snapshotDir: resolve(REPO_ROOT, "node_modules", ".cache", "ghost-exam", "snapshots"),
    debug: false,
  };
}

describe("real local start_exam in an External_Run_Dir (@slow)", () => {
  it("@slow R5.3 the examinee surface is exactly the seven Examinee_Tools (no list_tasks)", async () => {
    const server = createServer({
      config: localConfig(mkdtempSync(join(tmpdir(), "ge-local-"))),
      createSession: async () => ({ invoke: async () => ({ text: "" }), dispose: async () => {} }),
    });
    const names = Object.keys(
      (server as unknown as { _registeredTools: Record<string, unknown> })._registeredTools,
    ).sort();
    expect(names).toEqual(
      ["look", "press", "restart", "start_exam", "submit", "type", "wait"].sort(),
    );
    expect(names).not.toContain("list_tasks");
  });

  it("@slow R5.2 start_exam returns a memo and writes the trace under the External_Run_Dir, outside tracked runs/", async () => {
    externalRunDir = mkdtempSync(join(tmpdir(), "ge-local-runs-"));
    // The External_Run_Dir must be outside the tracked runs/ tree.
    expect(externalRunDir.startsWith(TRACKED_RUNS)).toBe(false);

    const session = await createSession(localConfig(externalRunDir));
    try {
      const res = await session.invoke("start_exam", {});
      expect(res.isError).toBeFalsy();
      // A memo returns (non-empty text with the screen appended).
      expect(res.text.length).toBeGreaterThan(0);
    } finally {
      await session.dispose();
    }

    // The trace landed under the External_Run_Dir, outside tracked runs/.
    const files = walk(externalRunDir);
    const traces = files.filter((f) => f.endsWith(".jsonl"));
    expect(traces.length).toBe(1);
    expect(traces[0].startsWith(externalRunDir)).toBe(true);
    expect(traces[0].startsWith(TRACKED_RUNS)).toBe(false);
  }, 120000);
});
