// `run` (R8, R12): the frozen-only batch. For each target task it calls the
// freeze gate (R8.1–R8.4) and refuses any unfrozen or drifted task BEFORE
// launching a single attempt for it (R8.2, R8.3). Frozen tasks are driven
// through resume (skip completed, plan the shortfall — R11) and the per-harness
// scheduler (R10), each attempt run by runAttempt, which writes the Receipt next
// to the server-written Trace under runs/<candidate>/<task>/ (R12.1).
//
// Harness resolution is shared with pilot (harness/resolve.ts), so isolation,
// the examinee prompt and launch rules are identical across both (R9.4). The
// candidate records the resolved harness's actual version (batch/candidate.ts),
// and `run` tags no pilot label.

import path from "node:path";
import { newRunId } from "../batch/runId.js";
import { planResume } from "../batch/resume.js";
import { runScheduled, type Job } from "../batch/scheduler.js";
import { candidateFor } from "../batch/candidate.js";
import { resolveHarness, type ResolvableHarness } from "../harness/resolve.js";
import { runAttempt, type AttemptResult } from "../attempt/runAttempt.js";
import { requireFrozen, type RequireFrozenOptions } from "../freeze/lock.js";
import { defaultPriceTable, loadPriceTable } from "../receipt/priceTable.js";
import type { ExamDiskPaths } from "../freeze/examDisk.js";
import type { Harness } from "../harness/types.js";
import type { PriceTable } from "../contracts.js";
import { RunnerError } from "../util/errors.js";

export interface RunOptions {
  readonly harness: ResolvableHarness;
  readonly model: string;
  readonly tasks: readonly string[];
  readonly runs: number;
  readonly concurrency: number;
  readonly repoRoot: string;
  readonly priceTablePath?: string;
  // CLI paths and versions for the real adapters (supplied by the conductor).
  readonly claudeCliPath?: string;
  readonly claudeVersion?: string;
  readonly codexCliPath?: string;
  readonly codexVersion?: string;
  readonly kiroCliPath?: string;
  readonly kiroVersion?: string;
  // Back-off window (ms) for the per-harness rate limiter.
  readonly backoffMs?: number;
  // Test seams: skip the real hasher / inject a lock.
  readonly freezeOptions?: RequireFrozenOptions;
  // Test seam: override the attempt driver (defaults to runAttempt).
  readonly runOne?: (args: RunOneArgs) => Promise<AttemptResult>;
}

export interface RunOneArgs {
  readonly harness: Harness;
  readonly runId: string;
  readonly taskId: string;
  readonly model: string;
  readonly examDir: string;
  readonly runsRoot: string;
  readonly rawRoot: string;
  readonly priceTable: PriceTable;
}

export interface RunReport {
  readonly results: readonly AttemptResult[];
  // Per task: how many attempts were already complete and how many launched.
  readonly perTask: ReadonlyArray<{
    readonly taskId: string;
    readonly alreadyComplete: number;
    readonly launched: number;
  }>;
}

export async function run(options: RunOptions): Promise<RunReport> {
  if (options.tasks.length === 0) {
    throw new RunnerError("run needs at least one task (--tasks)");
  }

  const paths: ExamDiskPaths = {
    repoRoot: options.repoRoot,
    examDir: path.join(options.repoRoot, "exam", "v1"),
  };

  // Freeze gate FIRST, for every target, before launching any attempt (R8.2,
  // R8.3). A single unfrozen/drifted target aborts the whole run with an
  // actionable message, so no attempt is launched for it or anything after it.
  for (const taskId of options.tasks) {
    requireFrozen(paths, taskId, options.freezeOptions);
  }

  const harness = resolveHarness(options);
  const candidate = candidateFor({ harness, model: options.model, pilot: false });
  const priceTable: PriceTable = options.priceTablePath
    ? loadPriceTable(options.priceTablePath)
    : defaultPriceTable();

  const runsRoot = path.join(options.repoRoot, "runs");
  const rawRoot = path.join(options.repoRoot, "runs-raw");
  const runOne = options.runOne ?? defaultRunOne(candidate);

  const results: AttemptResult[] = [];
  const perTask: Array<{ taskId: string; alreadyComplete: number; launched: number }> = [];
  const jobs: Job<AttemptResult>[] = [];

  for (const taskId of options.tasks) {
    const plan = planResume({
      runsRoot,
      candidateLabel: candidate.label,
      taskId,
      targetRuns: options.runs,
    });
    perTask.push({ taskId, alreadyComplete: plan.completed.length, launched: plan.toLaunch });

    for (let i = 0; i < plan.toLaunch; i += 1) {
      jobs.push({
        harnessKey: harness.name,
        run: async () => {
          const result = await runOne({
            harness,
            runId: newRunId(),
            taskId,
            model: options.model,
            examDir: paths.examDir,
            runsRoot,
            rawRoot,
            priceTable,
          });
          results.push(result);
          return result;
        },
      });
    }
  }

  await runScheduled(jobs, {
    concurrency: options.concurrency,
    backoffMs: options.backoffMs ?? 60_000,
  });

  return { results, perTask };
}

// The default attempt driver: runAttempt with the shared candidate.
function defaultRunOne(
  candidate: ReturnType<typeof candidateFor>,
): (args: RunOneArgs) => Promise<AttemptResult> {
  return (args) =>
    runAttempt({
      harness: args.harness,
      runId: args.runId,
      taskId: args.taskId,
      requestedModel: args.model,
      candidate,
      examDir: args.examDir,
      runsRoot: args.runsRoot,
      rawRoot: args.rawRoot,
      priceTable: args.priceTable,
      baseEnv: process.env,
    });
}
