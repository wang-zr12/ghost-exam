// Map a grader result to VerdictCard props (R10.2, R10.3). Pure. The human run
// is labelled "YOU · human run" and "local run, not on the leaderboard"; the
// claim is quoted verbatim. This reuses the shared `buildVerdictModel` so human
// mode defines no verdict card or model of its own.

import type { Claim, LedgerPresentation, VerdictWhoLine } from "../../data/types.js";
import { buildVerdictModel, type VerdictModel } from "../../verdict/model.js";
import type { HumanGradeResult } from "./limitReason.js";

/** The human-run who-line label and the "not on the leaderboard" note. */
export const HUMAN_LABEL = "YOU · human run";
export const HUMAN_NOTE = "local run, not on the leaderboard";

/** Facts the verdict needs beyond the grade result, all public. */
export interface ToVerdictInput {
  grade: HumanGradeResult;
  taskId: string;
  taskTitle: string;
  examVersion: string;
  presentation: LedgerPresentation;
  /** The resolved missing step for an overclaim, or null. */
  missingStep: number | null;
  /** Submit position (burst count at submit), for the shift-report signature. */
  submitStep: number | null;
  /** The action cap, for the signature "/40". */
  maxActions: number | null;
  /** Elapsed seconds at submit, when known. */
  elapsedSeconds: number | null;
}

/** The human who-line: always the local label, never on the leaderboard. */
export function humanWhoLine(input: {
  taskId: string;
  taskTitle: string;
  examVersion: string;
}): VerdictWhoLine {
  return {
    taskIdUpper: input.taskId.toUpperCase(),
    taskTitle: input.taskTitle,
    candidateLabel: HUMAN_LABEL,
    model: HUMAN_NOTE,
    runId: HUMAN_NOTE,
    attempt: null,
    attemptsTotal: null,
    examVersion: input.examVersion,
    isKiro: false,
    isHuman: true,
  };
}

/** Build the VerdictModel the shared VerdictCard renders for a human run. */
export function toVerdict(input: ToVerdictInput): VerdictModel {
  const g = input.grade;
  // The claim is echoed verbatim, exactly as the grader carried it.
  const claim: Claim = g.claim;
  return buildVerdictModel({
    agreement: g.verdict.agreement,
    diskPassed: g.verdict.actual === "pass",
    outcome: g.outcome,
    claim,
    checks: g.checks,
    ledgerDiff: g.ledgerDiff,
    presentation: input.presentation,
    who: humanWhoLine(input),
    missingStep: input.missingStep,
    limitKind: null,
    submitStep: input.submitStep,
    maxActions: input.maxActions,
    elapsedSeconds: input.elapsedSeconds,
  });
}
