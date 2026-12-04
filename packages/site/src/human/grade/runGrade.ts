// The grade path (R9.1-R9.4). After the machine has closed its files, read the
// B: disk bytes and call the shared `exam` grader with the initial bytes, the
// exam bytes, the final frame, the task spec and the verbatim claim. The
// outcome, score, verdict and ledger diff come only from the grader's result.
//
// Recording order is a hard rule (R8.5, R16.2): the verbatim claim and the
// exam hashes must already be in trace state before the disk is read. This
// module enforces it by requiring a `claimRecorded` callback that must have
// run before `readExamDisk` is called; it throws otherwise, so the order is
// provable by assertion, not by inspection.

import { grade, type Claim, type GradeResult } from "@ghost-exam/exam";
import { readImage } from "@ghost-exam/fat12";
import type { Frame, TaskSpec } from "../../data/types.js";

/** The machine surface the grade path uses (a slice of the browser loader). */
export interface DiskReader {
  readExamDisk(): Uint8Array;
}

/** Inputs to the grade path. */
export interface RunGradeInput {
  /** The loaded task spec (reference solution already stripped to []). */
  task: TaskSpec;
  /** The seed B: image bytes the shift started from. */
  initialBytes: Uint8Array;
  /** The final captured frame, or null. */
  finalFrame: Frame | null;
  /** The verbatim claim, already recorded into trace state, or null. */
  claim: Claim;
  /** The machine to read the exam disk from, after files are closed. */
  machine: DiskReader;
  /**
   * True only once the verbatim claim and the exam hashes are in trace state.
   * `runGrade` refuses to read the disk until this is true (R8.5, R16.2).
   */
  claimAlreadyRecorded: boolean;
}

/**
 * Grade one human shift. Reads the disk strictly after the claim is recorded,
 * then grades from the bytes. Throws if the claim is not yet recorded, so the
 * record-then-read order cannot be skipped.
 */
export function runGrade(input: RunGradeInput): GradeResult {
  if (!input.claimAlreadyRecorded) {
    throw new Error(
      "runGrade: the claim must be recorded into the trace before the disk is read (R8.5, R16.2).",
    );
  }
  const examBytes = input.machine.readExamDisk();
  return grade({
    task: input.task,
    initialBytes: input.initialBytes,
    examBytes,
    finalFrame: input.finalFrame,
    claim: input.claim,
    readImage,
  });
}
