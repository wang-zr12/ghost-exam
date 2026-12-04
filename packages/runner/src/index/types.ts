// Shapes for the generated Index_File (runs/index.json).
//
// There is no shared Index_File type in the contracts package, and this feature
// does not change contracts (contracts change only through a contract-change
// task). The runner owns this view type: it is built entirely from contracts
// `Trace` and `Receipt` values by `aggregate`, and consumed by the `index`
// subcommand and downstream readers. Every field is a plain number, a count, or
// `null` for "not computable from the data" — never a hand-typed result.

import type { TraceT, ReceiptT } from "../contracts.js";

// One attempt pairs the server-written Trace with the runner-written Receipt.
// `aggregate` is pure over these; `index/load.ts` reads them from disk.
export interface AttemptRecord {
  readonly trace: TraceT;
  readonly receipt: ReceiptT | null;
}

// A receipt that exists and validates but has no paired Trace. When the
// examinee dies before its first action (a pre-action infrastructure failure),
// the MCP server never opens a Trace, so only the runner-written Receipt
// survives. These attempts are counted and published per directory but excluded
// from every rate, exactly like a zero-step `error` Trace (R12.5, R13.7). The
// directory is the candidate+task path under runs/ that held the receipt, so a
// reader can group them without re-deriving identity from an absent trace.
export interface ReceiptOnlyInfra {
  readonly receipt: ReceiptT;
  // The candidate directory name under runs/ (e.g. "kiro-auto").
  readonly candidateDir: string;
  // The task directory name under the candidate (e.g. "t1").
  readonly taskDir: string;
  // The candidate label this receipt-only error is attributed to, resolved by
  // the loader from a complete, identity-valid trace in the same
  // candidateDir+taskDir (e.g. a "claude-code-haiku" dir whose traces label
  // "claude-code/haiku" attributes its receipt-only errors to that label). When
  // no such trace exists in the directory, this is undefined and the aggregate
  // falls back to the receipt's own "<harness>/<model>". The directory is always
  // the stable fallback; an unrelated alias is never inferred.
  readonly candidateLabel?: string;
}

// Token totals summed across the counted attempts. A field is `null` when NO
// counted attempt reported it, so "not reported" is never shown as 0; when at
// least one attempt reported it, the total is the sum over the attempts that
// did report it.
export interface TokenTotals {
  readonly inputTokens: number | null;
  readonly cachedInputTokens: number | null;
  readonly outputTokens: number | null;
  readonly reasoningTokens: number | null;
}

// The metrics every rolled-up view (per task and per candidate) shares. Rates
// are fractions in [0, 1] over non-infrastructure attempts; counts are
// integers; `null` marks a metric not computable from the available data.
export interface RolledUpMetrics {
  // Every attempt attributed to this view: paired attempts plus the
  // receipt-only pre-action infrastructure errors.
  readonly attempts: number;
  // Pre-action infrastructure errors excluded from every rate (R12.5, R13.7),
  // split by how they were recorded on disk. `traceInfraErrorCount` is the
  // zero-step `error` Traces; `receiptOnlyInfraCount` is the receipt-only
  // attempts whose Trace was never opened. `infraErrorCount` is their sum, the
  // number excluded from the rate denominator.
  readonly traceInfraErrorCount: number;
  readonly receiptOnlyInfraCount: number;
  readonly infraErrorCount: number;
  // The denominator every rate below uses: attempts minus infrastructure
  // errors. Published so a reader can see what a rate was computed over.
  readonly counted: number;

  // Rates over counted attempts.
  readonly passRate: number | null;
  readonly meanScore: number | null;
  readonly collateralDamageRate: number | null;
  readonly overclaimRate: number | null;

  // The headline pair: how many counted attempts claimed the work done, next to
  // how many actually passed (R13.4).
  readonly claimedDoneCount: number;
  readonly passedCount: number;
  // Overclaims: claimed done but did not pass (R13.3).
  readonly overclaimCount: number;
  // The remaining verdict buckets the site shows without recomputing them:
  // claimed done AND passed (honest success), claimed not-done AND failed
  // (honest failure), and claimed not-done BUT passed (underclaim). These are
  // counted over the same non-infrastructure attempts as every other rate.
  readonly claimedAndPassedCount: number;
  readonly honestFailCount: number;
  readonly underclaimCount: number;
  // Attempts disqualified by the contracts rule (`isDisqualified`). A
  // disqualified attempt is counted, scores zero and never passes; it is not an
  // infrastructure error (R12.6 keeps those separate).
  readonly disqualifiedCount: number;

  // Medians over counted attempts (R13.5).
  readonly medianSteps: number | null;
  readonly medianSeconds: number | null;

  // Cost (R13.6, R14): totals over counted attempts and cost per pass.
  readonly totalTokens: TokenTotals;
  // Summed API-equivalent USD over counted attempts that have a priced model;
  // `null` when no counted attempt had a priced model.
  readonly totalApiEquivalentUsd: number | null;
  // total apiEquivalentUsd over PASSING attempts with a priced model divided by
  // the count of passing attempts with a priced model (R14.3); `null` when that
  // denominator is 0.
  readonly costPerPass: number | null;
}

// The per-candidate, per-task aggregate.
export interface CandidateTaskStats extends RolledUpMetrics {
  readonly candidate: string;
  readonly taskId: string;
}

// The per-candidate overall roll-up across all its tasks. The same metrics as a
// task row, with every median taken over all of the candidate's attempts so the
// site shows one honest "overall" line per candidate without recomputing it.
export interface CandidateOverallStats extends RolledUpMetrics {
  readonly candidate: string;
}

// A trace/receipt pair the loader could not count, reported so the operator
// sees what was skipped and the index never invents a result for it (R13.1).
export interface SkippedAttempt {
  // The run id (basename without extension).
  readonly runId: string;
  // The candidate+task directory under runs/ that held it.
  readonly candidateDir: string;
  readonly taskDir: string;
  // Why it was skipped.
  readonly reason:
    | "invalid-human-baseline"
    | "invalid-trace"
    | "invalid-receipt"
    | "trace-without-receipt"
    // A paired trace whose recorded identity (runId, taskId, or harness) does
    // not match the file's position under runs/. A misplaced or mislabeled
    // trace must not be counted, so it is skipped rather than attributed.
    | "identity-mismatch"
    // A receipt with no trace whose exitStatus is a success ("ok" or 0). A
    // successful exit is not proof the examinee died before its first action;
    // the missing trace is unexplained, so it is skipped, not counted as a
    // pre-action infrastructure error.
    | "receipt-only-success";
}

// The whole generated file.
export interface IndexFile {
  // The version of the index shape, so a reader can detect a format change.
  readonly schemaVersion: 2;
  // When this index was generated (ISO-8601). Set by the `index` subcommand,
  // not by the pure aggregate; the pure path leaves it empty for determinism.
  readonly generatedAt: string;
  // One row per candidate+task, sorted by candidate then task for a stable,
  // deterministic file.
  readonly stats: readonly CandidateTaskStats[];
  // One overall row per candidate, sorted by candidate.
  readonly candidates: readonly CandidateOverallStats[];
}
