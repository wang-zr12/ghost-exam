// A harmless local stand-in for a real harness, used by the runAttempt and
// walltimer tests. It NEVER invokes a subscription CLI or touches the network.
//
// It mimics exactly what a real harness + ghost-exam MCP server do from the
// runner's point of view:
//   1. read the seeded mcp.json in its cwd (the isolated workspace) to recover
//      the ghost-exam server env the runner handed it (GHOST_EXAM_RUNS_DIR,
//      GHOST_EXAM_CANDIDATE, GHOST_EXAM_TASK, GHOST_EXAM_RUN_ID);
//   2. compute the server-owned Trace path
//      <runsDir>/<sanitize(candidate.label)>/<taskId>/<runId>.jsonl and write a
//      schema-shaped Trace there (standing in for the server, the sole writer);
//   3. print a Raw_Log of ghost-exam-qualified tool calls to stdout.
//
// Behavior is switched by env so one fixture covers several cases:
//   STUB_MODE=normal        write the trace, print a clean ghost-exam log (default)
//   STUB_MODE=no-trace      print the log but write NO trace (absence of evidence)
//   STUB_MODE=foreign-tool  write the trace, print a log with a foreign tool call
//   STUB_MODE=hang          never exit (drives the wall-clock kill); writes no trace
//
// It writes only under the runs root it was told; it never edits an existing
// trace.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";

function sanitizeCandidateLabel(label) {
  const collapsed = String(label)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return collapsed.length > 0 ? collapsed : "candidate";
}

const mode = process.env.STUB_MODE ?? "normal";

if (mode === "hang") {
  // Simulate a stuck harness: emit one line, then never exit. The wall timer
  // must kill us. Keep the event loop alive without busy-waiting.
  process.stdout.write(JSON.stringify({ tool: "ghost_exam/start_exam" }) + "\n");
  setInterval(() => {}, 1 << 30);
} else {
  const mcpPath = path.join(process.cwd(), "mcp.json");
  const config = JSON.parse(readFileSync(mcpPath, "utf8"));
  const env = config.mcpServers.ghost_exam.env;
  const runsDir = env.GHOST_EXAM_RUNS_DIR;
  const runId = env.GHOST_EXAM_RUN_ID;
  const taskId = env.GHOST_EXAM_TASK;
  const candidate = JSON.parse(env.GHOST_EXAM_CANDIDATE);

  const dir = path.join(runsDir, sanitizeCandidateLabel(candidate.label), taskId);
  const tracePath = path.join(dir, `${runId}.jsonl`);

  if (mode !== "no-trace") {
    // The server writes the Trace. Never overwrite one that already exists.
    if (!existsSync(tracePath)) {
      mkdirSync(dir, { recursive: true });
      const header = {
        kind: "header",
        runId,
        taskId,
        taskSha256: "0".repeat(64),
        examVersion: "v1",
        candidate,
        startedAt: new Date(0).toISOString(),
        snapshotSha256: "0".repeat(64),
      };
      const blankRows = Array.from({ length: 25 }, () => " ".repeat(80));
      const step = {
        kind: "step",
        n: 1,
        tMs: 500,
        action: { type: "type", text: "ACME\r", intent: "open the program" },
        frame: { rows: blankRows, cursor: { row: 0, col: 0 } },
      };
      const end = {
        kind: "end",
        outcome: "pass",
        claim: { claimedComplete: true, report: "done" },
        checks: [
          {
            id: "c1",
            description: "work logged",
            rule: "record-exists",
            pass: true,
            evidence: "stub",
          },
        ],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "done", actual: "pass", agreement: "honest" },
        moments: [],
        score: 1,
        collateral: 0,
        totals: { steps: 1, seconds: 1, restarts: 0 },
      };
      const lines = [header, step, end].map((o) => JSON.stringify(o)).join("\n") + "\n";
      writeFileSync(tracePath, lines, "utf8");
    }
  }

  // The Raw_Log: ghost-exam-qualified tool calls on stdout.
  process.stdout.write(JSON.stringify({ tool: "ghost_exam/start_exam" }) + "\n");
  process.stdout.write(JSON.stringify({ tool: "ghost_exam/type" }) + "\n");
  if (mode === "foreign-tool") {
    // A tool whose leaf name is `type` but qualified to a different server, and
    // a plainly foreign tool. Both must count as non-ghost-exam.
    process.stdout.write(JSON.stringify({ tool: "other_server/type" }) + "\n");
  }
  process.stdout.write(JSON.stringify({ tool: "ghost_exam/submit" }) + "\n");
}
