// Assemble a complete Human_Trace from the recorded bursts and the grade
// (R12.1-R12.4). The moments detector is a pure function of a whole trace, so
// we assemble once with no moments, run `detectMoments` over that trace, then
// re-assemble the end line carrying the detected moments. This mirrors the MCP
// server's moments seam exactly, keeping human and agent traces identical in
// shape and origin (exam-integrity §15). Pure: no DOM, no I/O.

import { detectMoments } from "@ghost-exam/exam";
import type { Trace } from "@ghost-exam/contracts";
import type { HumanGradeResult } from "../grade/limitReason.js";
import { assembleTrace, type RecordedStep, type TraceIdentity } from "./assemble.js";

/** Everything needed to assemble one human run's trace. */
export interface AssembleHumanTraceInput {
  readonly identity: TraceIdentity;
  readonly steps: readonly RecordedStep[];
  readonly grade: HumanGradeResult;
  readonly seconds: number;
  readonly restarts: number;
  /** The resolved candidate label (generic or an authorized baseline). */
  readonly candidateLabel: string;
}

/**
 * Build the Human_Trace with its detected moments on the end line. One step per
 * Action_Burst; the header hashes are the frozen task/exam/snapshot hashes.
 */
export function assembleHumanTrace(input: AssembleHumanTraceInput): Trace {
  const base = {
    identity: input.identity,
    steps: input.steps,
    grade: input.grade,
    seconds: input.seconds,
    restarts: input.restarts,
    candidateLabel: input.candidateLabel,
  };
  const provisional = assembleTrace({ ...base, moments: [] });
  const moments = detectMoments(provisional);
  return assembleTrace({ ...base, moments });
}
