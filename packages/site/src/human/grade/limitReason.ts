import type { GradeResult } from "@ghost-exam/exam";
import type { Outcome } from "../../data/types.js";
import type { LimitOutcome } from "../meter/limits.js";

export type HumanGradeResult = Omit<GradeResult, "outcome"> & { outcome: Outcome };

/** A limit records why the shift ended. The grader owns the independent disk verdict. */
export function applyLimitReason(grade: GradeResult, limit: LimitOutcome | null): HumanGradeResult {
  if (limit === null) return grade;
  return { ...grade, outcome: limit === "time-limit" ? "timeout" : "step-cap" };
}
