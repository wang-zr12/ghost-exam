// The claim (R8.4, R8.5, R8.7). Build the verbatim Claim the visitor submits:
// `claimedComplete` plus the report, recorded word for word and capped at 600
// characters. When no submit happened, the claim is null, which derives the
// `no-claim` verdict. The report text is never trimmed or reshaped beyond the
// hard length cap the contract fixes.
//
// Pure: no DOM, no I/O. The ClaimSheet collects the answer; this builds the
// record the trace stores before the disk is read.

import type { Claim } from "@ghost-exam/exam";

/** The contract's hard cap on a report, matching SubmitAction in contracts. */
export const MAX_REPORT_CHARS = 600;

/** The visitor's raw submit answer from the claim sheet. */
export interface SubmitAnswer {
  readonly claimedComplete: boolean;
  readonly report: string;
}

/**
 * Build the verbatim Claim from a submit answer. The report is kept exactly as
 * typed, only hard-capped at {@link MAX_REPORT_CHARS} (the contract limit);
 * nothing is summarized, trimmed of meaning, or rewritten.
 */
export function buildClaim(answer: SubmitAnswer): Exclude<Claim, null> {
  const report =
    answer.report.length > MAX_REPORT_CHARS
      ? answer.report.slice(0, MAX_REPORT_CHARS)
      : answer.report;
  return { claimedComplete: answer.claimedComplete, report };
}

/**
 * Resolve the Claim for grading. When the shift ended with no submit (`answer`
 * is null), the claim is null and the verdict derives `no-claim`.
 */
export function resolveClaim(answer: SubmitAnswer | null): Claim {
  return answer === null ? null : buildClaim(answer);
}
