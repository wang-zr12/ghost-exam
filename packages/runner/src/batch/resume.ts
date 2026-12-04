// Resumable batches (R11). A batch counts an attempt as completed only when
// BOTH its Trace and its Receipt exist and validate against their schemas
// (R11.2); completed attempts are skipped (R11.1); the batch plans
// max(0, N − M) new attempts to reach `--runs N` completed per candidate and
// task (R11.3).
//
// Run ids are content-free and unique (batch/runId.ts), so a re-run never
// collides with a committed Trace: runs/ is append-only, so resume never
// overwrites or reruns a completed attempt — it only adds the shortfall.
//
// Node-only (scans the Candidate_Dir); it reads, never writes.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { decodeTrace, Receipt } from "../contracts.js";
import { serverCandidateDir } from "../attempt/serverTrace.js";

export interface ResumePlanInput {
  // The bare runs root (e.g. <repo>/runs for `run`).
  readonly runsRoot: string;
  // The candidate label used to derive the Candidate_Dir, matching the server's
  // sanitization (serverTrace.ts).
  readonly candidateLabel: string;
  readonly taskId: string;
  // Target completed attempts for this candidate + task.
  readonly targetRuns: number;
}

export interface ResumePlan {
  // Run ids already completed (both Trace and Receipt valid).
  readonly completed: readonly string[];
  // How many new attempts to launch: max(0, targetRuns − completed.length).
  readonly toLaunch: number;
}

/**
 * Count completed attempts in the Candidate_Dir and plan the shortfall. An
 * attempt (one run id) is completed only when `<runId>.jsonl` decodes as a
 * valid Trace AND `<runId>.receipt.json` validates as a Receipt (R11.2).
 */
export function planResume(input: ResumePlanInput): ResumePlan {
  const dir = serverCandidateDir(input.runsRoot, input.candidateLabel, input.taskId);
  const completed = completedRunIds(dir);
  const toLaunch = Math.max(0, input.targetRuns - completed.length);
  return { completed, toLaunch };
}

/**
 * The run ids in a Candidate_Dir whose Trace and Receipt both exist and
 * validate. A bare Trace without a valid Receipt (or vice versa) is not
 * completed, so an interrupted attempt is retried rather than counted (R11.2).
 */
export function completedRunIds(candidateDir: string): string[] {
  if (!existsSync(candidateDir)) {
    return [];
  }
  const entries = readdirSync(candidateDir);
  const runIds = new Set<string>();
  for (const name of entries) {
    if (name.endsWith(".jsonl")) {
      runIds.add(name.slice(0, -".jsonl".length));
    }
  }

  const completed: string[] = [];
  for (const runId of runIds) {
    if (isCompleted(candidateDir, runId)) {
      completed.push(runId);
    }
  }
  completed.sort();
  return completed;
}

/** True when both the Trace and the Receipt for a run id exist and validate. */
export function isCompleted(candidateDir: string, runId: string): boolean {
  const tracePath = path.join(candidateDir, `${runId}.jsonl`);
  const receiptPath = path.join(candidateDir, `${runId}.receipt.json`);
  if (!existsSync(tracePath) || !existsSync(receiptPath)) {
    return false;
  }
  if (!traceValidates(tracePath)) {
    return false;
  }
  return receiptValidates(receiptPath);
}

function traceValidates(tracePath: string): boolean {
  try {
    decodeTrace(readFileSync(tracePath, "utf8"));
    return true;
  } catch {
    return false;
  }
}

function receiptValidates(receiptPath: string): boolean {
  try {
    const raw = JSON.parse(readFileSync(receiptPath, "utf8"));
    return Receipt.safeParse(raw).success;
  } catch {
    return false;
  }
}
