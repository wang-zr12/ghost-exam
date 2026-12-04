// Build the public who-line and the VerdictModel from a loaded per-run file.
// Pure: no DOM, no I/O. Everything here is read from the trace header, the trace
// end and the (already cooked) ledger presentation the per-run file carries; no
// grader internal, withheld answer or raw task reaches this code.

import type { LimitKind } from "../verdict/summary.js";
import { buildVerdictModel, type VerdictModel } from "../verdict/model.js";
import { resolveMissingStep } from "./missingStep.js";
import type { RunFile } from "../data/replays.js";
import type { VerdictWhoLine } from "../data/types.js";

// Kiro and human candidates are recognised from the trace header's candidate
// kind/harness so the who-line can label them per the integrity rules.
function candidateFlags(file: RunFile): { isKiro: boolean; isHuman: boolean } {
  const c = file.trace.header.candidate;
  return {
    isKiro: c.harness === "kiro",
    isHuman: c.kind === "human" || c.harness === "browser",
  };
}

// The public who-line for the Verdict header, projected from the trace header
// and the per-run file's attempt facts.
//
// The exact model id comes from the receipt (`receipt.model`), the string the
// harness actually reported, e.g. `claude-haiku-5-5`. The trace header carries
// only the candidate alias (`haiku`), so the receipt is preferred and the header
// alias is the fallback when no receipt is present (e.g. a human run).
export function whoLineFromRun(file: RunFile): VerdictWhoLine {
  const h = file.trace.header;
  const { isKiro, isHuman } = candidateFlags(file);
  return {
    taskIdUpper: h.taskId.toUpperCase(),
    taskTitle: file.taskTitle,
    candidateLabel: h.candidate.label,
    model: file.receipt?.model ?? h.candidate.model,
    runId: h.runId,
    attempt: file.attempt,
    attemptsTotal: file.attemptsTotal,
    examVersion: file.examVersion,
    isKiro,
    isHuman,
  };
}

// The ordered step `n` values of a run (used to resolve moment/missing steps to
// in-bounds indices).
export function stepNs(file: RunFile): number[] {
  return file.trace.steps.map((s) => s.n);
}

// Map a no-claim run's limit outcome to the summary's limit kind.
function limitKind(file: RunFile): LimitKind | null {
  const o = file.trace.end.outcome;
  if (o === "step-cap") return "step";
  if (o === "timeout") return "time";
  return null;
}

// Build the VerdictModel for a run from its public trace facts and its cooked
// ledger presentation. `maxActions` comes from the per-run file (the action cap
// for the shift-report signature).
export function verdictModelFromRun(file: RunFile): VerdictModel {
  const end = file.trace.end;
  const ns = stepNs(file);
  const missingStep = resolveMissingStep(end.moments, ns);
  const totals = end.totals;
  return buildVerdictModel({
    agreement: end.verdict.agreement,
    diskPassed: end.verdict.actual === "pass",
    outcome: end.outcome,
    claim: end.claim,
    checks: end.checks,
    ledgerDiff: end.ledgerDiff,
    presentation: file.presentation,
    who: whoLineFromRun(file),
    missingStep,
    limitKind: limitKind(file),
    submitStep: totals.steps > 0 ? totals.steps : null,
    maxActions: file.maxActions,
    elapsedSeconds: totals.seconds > 0 ? totals.seconds : null,
  });
}
