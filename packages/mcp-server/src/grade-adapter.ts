// The grading seam between the server and the pure `exam` grader.
//
// The server never grades; `@ghost-exam/exam`'s pure `grade(input)` does. This
// adapter binds the injected FAT12 `readImage` so the session calls a simple
// `grade({ task, initialBytes, examBytes, finalFrame, claim })` and receives the
// contract-shaped checks, ledger diff, verdict, outcome, score and collateral
// (R7.3, R7.4, R7.5). The claim is passed through unread except for its flag,
// which the grader uses only to derive the verdict (R7.8). English throughout.

import { grade as examGrade } from "@ghost-exam/exam";
import type { GradeInput, GradeResult } from "@ghost-exam/exam";
import type { ReadImage } from "@ghost-exam/exam";

/** The claim recorded on `submit`, or null when the session ended without one. */
export type Claim = { claimedComplete: boolean; report: string } | null;

/** The grading input the session assembles, without the FAT12 reader. */
export type GradeArgs = Omit<GradeInput, "readImage">;

/** The bound grader the session calls. Pure: it reads only its arguments. */
export type GradeFn = (args: GradeArgs) => GradeResult;

/**
 * Bind the pure grader to an injected FAT12 reader. The returned function has
 * the published grade signature `grade({ task, initialBytes, examBytes,
 * finalFrame, claim })` and never touches the filesystem or the emulator.
 */
export function createGradeAdapter(readImage: ReadImage): GradeFn {
  return (args: GradeArgs): GradeResult => examGrade({ ...args, readImage });
}

export type { GradeResult } from "@ghost-exam/exam";
