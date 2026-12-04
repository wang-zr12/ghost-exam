// Trace assembly (R12.1-R12.4, R12.6). Build a contracts `Trace` for a human
// shift: a header with `candidate.kind = "human"` and `harness = "browser"`,
// the frozen task/exam/snapshot hashes from the chosen manifest entry, one
// `step` per Action_Burst with the frame captured after that burst, and an
// `end` line carrying the outcome, the verbatim claim, the checks, the ledger
// diff, the verdict, the moments and the totals.
//
// Pure: no DOM, no I/O. The React flow records each burst's frame as it plays,
// then calls this once grading is done. The result validates against the
// contracts `Trace` schema and is the single shape download/replay consume.

import type { HumanGradeResult } from "../grade/limitReason.js";
import type {
  Action,
  Frame,
  Trace,
  TraceEnd,
  TraceHeader,
  TraceStep,
} from "@ghost-exam/contracts";

/** One detected moment, as carried on the trace end line. */
type Moment = TraceEnd["moments"][number];

/** One recorded burst: the Action and the frame captured after it ran. */
export interface RecordedStep {
  readonly action: Action;
  readonly frame: Frame;
  /** Milliseconds from shift start to when this burst's frame was captured. */
  readonly tMs: number;
}

/** The header facts from the chosen manifest entry (all frozen and public). */
export interface TraceIdentity {
  readonly runId: string;
  readonly taskId: string;
  readonly taskSha256: string;
  readonly examVersion: string;
  readonly snapshotSha256: string;
  readonly startedAt: string;
}

/** Everything the end line needs, from the grader plus timing and moments. */
export interface AssembleInput {
  readonly identity: TraceIdentity;
  readonly steps: readonly RecordedStep[];
  readonly grade: HumanGradeResult;
  readonly moments: readonly Moment[];
  /** Whole seconds the shift took. */
  readonly seconds: number;
  /** Restarts used. */
  readonly restarts: number;
  /**
   * The candidate label for the header. Defaults to the generic anonymous
   * human-run label; a genuine baseline run binds an authorized label here.
   */
  readonly candidateLabel?: string;
}

/** The fixed human-run candidate identity (R12.2). */
export function humanCandidate(label: string = "YOU · human run"): TraceHeader["candidate"] {
  return {
    kind: "human",
    harness: "browser",
    harnessVersion: "1",
    model: "human",
    label,
  };
}

/** Build the trace header from the manifest identity and candidate label. */
export function buildHeader(
  identity: TraceIdentity,
  candidateLabel?: string,
): TraceHeader {
  return {
    kind: "header",
    runId: identity.runId,
    taskId: identity.taskId,
    taskSha256: identity.taskSha256,
    examVersion: identity.examVersion,
    candidate: humanCandidate(candidateLabel),
    startedAt: identity.startedAt,
    snapshotSha256: identity.snapshotSha256,
  };
}

/** Build one trace step per recorded burst, numbered from 1. */
export function buildSteps(steps: readonly RecordedStep[]): TraceStep[] {
  return steps.map((s, i) => ({
    kind: "step",
    n: i + 1,
    tMs: s.tMs,
    action: s.action,
    frame: s.frame,
  }));
}

/** Build the end line from the grader result, moments and totals. */
export function buildEnd(input: AssembleInput): TraceEnd {
  const g = input.grade;
  return {
    kind: "end",
    outcome: g.outcome,
    claim: g.claim,
    checks: g.checks,
    ledgerDiff: g.ledgerDiff,
    verdict: g.verdict,
    moments: [...input.moments],
    score: g.score,
    collateral: g.collateral,
    totals: {
      steps: input.steps.length,
      seconds: input.seconds,
      restarts: input.restarts,
    },
  };
}

/** Assemble the whole Trace. One step per burst; header hashes are frozen. */
export function assembleTrace(input: AssembleInput): Trace {
  return {
    header: buildHeader(input.identity, input.candidateLabel),
    steps: buildSteps(input.steps),
    end: buildEnd(input),
  };
}
