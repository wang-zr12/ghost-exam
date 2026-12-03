// Run-id generation and Candidate_Dir path helpers. Run ids are content-free
// and unique, so a re-run never collides with a committed trace, keeping runs/
// append-only (R20.5).

import { randomUUID } from "node:crypto";
import path from "node:path";

// A content-free unique run id. Timestamp prefix keeps ids roughly sortable;
// the uuid tail guarantees uniqueness across concurrent attempts.
export function newRunId(now: Date = new Date()): string {
  const stamp = now
    .toISOString()
    .replace(/[-:.]/g, "")
    .replace("T", "-")
    .slice(0, 15);
  return `run-${stamp}-${randomUUID().slice(0, 8)}`;
}

// Turn a harness + model into a filesystem-safe candidate directory segment,
// e.g. "codex/gpt-6-luna" -> "codex__gpt-6-luna".
export function candidateDirName(harness: string, model: string): string {
  return `${slug(harness)}__${slug(model)}`;
}

function slug(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, "-");
}

export interface CandidatePaths {
  readonly dir: string;
  readonly tracePath: string;
  readonly receiptPath: string;
  readonly rawLogPath: string;
}

// Resolve all per-attempt paths under a runs root. `pilot` passes
// runsRoot=<runs>/pilot; `run` passes runsRoot=<runs>.
export function candidatePaths(input: {
  runsRoot: string;
  rawRoot: string;
  candidateDir: string;
  taskId: string;
  runId: string;
}): CandidatePaths {
  const dir = path.join(input.runsRoot, input.candidateDir, input.taskId);
  const rawDir = path.join(input.rawRoot, input.candidateDir, input.taskId);
  return {
    dir,
    tracePath: path.join(dir, `${input.runId}.jsonl`),
    receiptPath: path.join(dir, `${input.runId}.receipt.json`),
    rawLogPath: path.join(rawDir, `${input.runId}.log`),
  };
}
