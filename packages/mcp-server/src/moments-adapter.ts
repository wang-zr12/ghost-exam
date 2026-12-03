// The moments seam between the server and the pure `exam` moments detector.
//
// Moments are rule-based and reproducible from the trace alone (exam-integrity
// R15); the server never invents one. It assembles the in-memory trace and runs
// the detector over it, placing the result on the end line (R7.4). The detector
// lives in `@ghost-exam/exam` and stays pure.
//
// `detectMoments` is bound through this adapter so the session depends on one
// stable surface. Until the exam detector is exported, the adapter returns an
// empty moment list (a valid `TraceEnd.moments` value); when `exam.detectMoments`
// lands, `createMomentsAdapter` picks it up with no change to the session.
// English throughout (R13.4).

import * as exam from "@ghost-exam/exam";
import type { Trace, TraceEnd } from "@ghost-exam/contracts";

/** The contract moment shape, read off the TraceEnd schema (no new shared type). */
export type Moment = TraceEnd["moments"][number];

/** The detector the session calls over the assembled trace. Pure. */
export type MomentsFn = (trace: Trace) => Moment[];

/** The shape `exam.detectMoments` is expected to have once it lands. */
type ExamDetectMoments = (trace: Trace) => Moment[];

/**
 * Bind the pure moments detector. Uses `exam.detectMoments` when the exam
 * package exports it; otherwise returns no moments, which is a valid end-line
 * value, so the hero path grades and writes its trace before the detector is
 * integrated.
 */
export function createMomentsAdapter(): MomentsFn {
  const detect = (exam as { detectMoments?: ExamDetectMoments }).detectMoments;
  if (typeof detect === "function") {
    return (trace: Trace): Moment[] => detect(trace);
  }
  return (): Moment[] => [];
}
