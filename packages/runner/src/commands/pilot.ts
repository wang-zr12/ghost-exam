// `pilot` (R9): run a task with no Lock_File check, writing the Trace and
// Receipt under runs/pilot/ and labelling attempts pre-freeze. Otherwise it
// follows the same isolation, prompt, launch and receipt rules as `run` (R9.4).
// It never calls the freeze gate (R8.5).

import path from "node:path";
import { newRunId } from "../batch/runId.js";
import { runAttempt, type AttemptResult } from "../attempt/runAttempt.js";
import { resolveHarness } from "../harness/resolve.js";
import { candidateFor } from "../batch/candidate.js";
import { defaultPriceTable, loadPriceTable } from "../receipt/priceTable.js";
import type { PriceTable } from "../contracts.js";

export interface PilotOptions {
  readonly harness: "claude-code" | "codex" | "kiro" | "api" | "fake";
  readonly model: string;
  readonly tasks: readonly string[];
  readonly runs: number;
  readonly concurrency: number;
  // The repo root, used to resolve exam/v1 and runs/.
  readonly repoRoot: string;
  // Optional price-table file; defaults to an empty table.
  readonly priceTablePath?: string;
  // CLI paths and versions for the real adapters (conductor-supplied).
  readonly claudeCliPath?: string;
  readonly claudeVersion?: string;
  readonly codexCliPath?: string;
  readonly codexVersion?: string;
  readonly kiroCliPath?: string;
  readonly kiroVersion?: string;
}

export async function pilot(options: PilotOptions): Promise<AttemptResult[]> {
  // Shared resolution with `run` (R9.4): same isolation, prompt and launch
  // rules. The candidate records the resolved harness's actual version.
  const harness = resolveHarness(options);
  const candidate = candidateFor({ harness, model: options.model, pilot: true });

  const priceTable: PriceTable = options.priceTablePath
    ? loadPriceTable(options.priceTablePath)
    : defaultPriceTable();

  const examDir = path.join(options.repoRoot, "exam", "v1");
  // Pilot attempts live under runs/pilot/ and never count in results (R9.1/R9.3).
  const runsRoot = path.join(options.repoRoot, "runs", "pilot");
  const rawRoot = path.join(options.repoRoot, "runs-raw", "pilot");

  const results: AttemptResult[] = [];
  for (const taskId of options.tasks) {
    for (let i = 0; i < options.runs; i += 1) {
      const runId = newRunId();
      const result = await runAttempt({
        harness,
        runId,
        taskId,
        requestedModel: options.model,
        candidate,
        examDir,
        runsRoot,
        rawRoot,
        priceTable,
        baseEnv: process.env,
      });
      results.push(result);
    }
  }
  return results;
}
