// Pure index aggregation (R13, R14). `aggregate` is a pure function of the
// attempt set: no I/O, no clock, deterministic ordering. `index/load.ts` reads
// the attempts from disk and `commands/index.ts` writes the result; this module
// only computes.
//
// Every rate is computed over NON-infrastructure attempts only (R13.8, R12.4).
// A pre-action infrastructure error is an attempt that died before the
// examinee's first action. It is recorded in one of two ways on disk and this
// module counts both and keeps them separate (R12.5):
//   - a zero-step Trace ending in outcome `error` (R12.2); or
//   - a receipt-only attempt whose Trace was never opened (the loader supplies
//     these as ReceiptOnlyInfra records, grouped by directory).
// Either way the attempt is counted and published (R13.7) but never counted as
// a fail in any rate (R12.6).
//
// A disqualified attempt is different: it took actions, so it is counted, scores
// zero and never passes, but it stays in the rate denominator. Disqualification
// follows the single contracts rule `isDisqualified` over the Receipt, so an
// unaudited or dirty attempt fails closed even if its trace outcome is not
// `disqualified`.
//
// Pilot attempts never reach here — `index/load.ts` excludes `runs/pilot/`
// (R9.3) — so `aggregate` treats whatever it is given as the counted dataset
// modulo infrastructure errors.

import { isPass, isDisqualified } from "../contracts.js";
import type { TraceT } from "../contracts.js";
import type {
  AttemptRecord,
  CandidateOverallStats,
  CandidateTaskStats,
  IndexFile,
  ReceiptOnlyInfra,
  RolledUpMetrics,
  TokenTotals,
} from "./types.js";

// What `aggregate` consumes: the valid paired attempts and the receipt-only
// pre-action infrastructure errors the loader found. Both feed the counts; only
// the paired attempts feed the rates.
export interface AggregateInput {
  readonly attempts: readonly AttemptRecord[];
  readonly receiptOnlyInfra: readonly ReceiptOnlyInfra[];
}

function disqualified(record: AttemptRecord): boolean {
  if (record.receipt) return isDisqualified(record.receipt);
  return record.trace.header.candidate.kind !== "human";
}

// A pass requires a passing outcome AND the attempt not being disqualified. The
// trace outcome folds grading in, but a disqualified attempt never passes
// regardless of its recorded outcome, so both guards apply.
function isPassingAttempt(record: AttemptRecord): boolean {
  return isPass(record.trace.end.outcome) && !disqualified(record);
}

// An attempt recorded as a zero-step `error` Trace (R12.2): the harness died
// before the examinee's first action.
export function isInfrastructureError(trace: TraceT): boolean {
  return trace.end.outcome === "error" && trace.steps.length === 0;
}

// The candidate identity used to group attempts: the honest recorded label from
// the trace header (e.g. "codex/gpt-6-luna"), never re-derived. A receipt-only
// attempt has no trace, so its candidate key is "<harness>/<model>" from the
// receipt, which the harness writes identically to the trace label.
function candidateKey(trace: TraceT): string {
  return trace.header.candidate.label;
}

// A receipt-only attempt's candidate key: the label the loader resolved from a
// complete trace in the receipt's directory, when present; otherwise the
// receipt's own "<harness>/<model>", which keeps the directory as a stable
// fallback and never infers an unrelated alias.
function receiptCandidateKey(infra: ReceiptOnlyInfra): string {
  return infra.candidateLabel ?? `${infra.receipt.harness}/${infra.receipt.model}`;
}

// A bucket collects the paired attempts and receipt-only infra for one grouping
// key before the metrics are computed.
interface Bucket {
  readonly candidate: string;
  readonly taskId: string;
  readonly attempts: AttemptRecord[];
  readonly receiptOnlyInfra: ReceiptOnlyInfra[];
}

export function aggregate(input: AggregateInput): IndexFile {
  const taskBuckets = new Map<string, Bucket>();
  const candidateBuckets = new Map<string, Bucket>();

  const ensure = (
    map: Map<string, Bucket>,
    key: string,
    candidate: string,
    taskId: string,
  ): Bucket => {
    let bucket = map.get(key);
    if (bucket === undefined) {
      bucket = { candidate, taskId, attempts: [], receiptOnlyInfra: [] };
      map.set(key, bucket);
    }
    return bucket;
  };

  for (const record of input.attempts) {
    const candidate = candidateKey(record.trace);
    const taskId = record.trace.header.taskId;
    ensure(
      taskBuckets,
      `${candidate}\u0000${taskId}`,
      candidate,
      taskId,
    ).attempts.push(record);
    ensure(candidateBuckets, candidate, candidate, "").attempts.push(record);
  }

  for (const infra of input.receiptOnlyInfra) {
    const candidate = receiptCandidateKey(infra);
    const taskId = infra.taskDir;
    ensure(
      taskBuckets,
      `${candidate}\u0000${taskId}`,
      candidate,
      taskId,
    ).receiptOnlyInfra.push(infra);
    ensure(candidateBuckets, candidate, candidate, "").receiptOnlyInfra.push(infra);
  }

  const stats: CandidateTaskStats[] = [];
  for (const bucket of taskBuckets.values()) {
    stats.push({
      candidate: bucket.candidate,
      taskId: bucket.taskId,
      ...computeMetrics(bucket.attempts, bucket.receiptOnlyInfra),
    });
  }
  stats.sort((a, b) => {
    if (a.candidate !== b.candidate) {
      return a.candidate < b.candidate ? -1 : 1;
    }
    return a.taskId < b.taskId ? -1 : a.taskId > b.taskId ? 1 : 0;
  });

  const candidates: CandidateOverallStats[] = [];
  for (const bucket of candidateBuckets.values()) {
    candidates.push({
      candidate: bucket.candidate,
      ...computeMetrics(bucket.attempts, bucket.receiptOnlyInfra),
    });
  }
  candidates.sort((a, b) => (a.candidate < b.candidate ? -1 : a.candidate > b.candidate ? 1 : 0));

  return { schemaVersion: 2, generatedAt: "", stats, candidates };
}

// Compute every rolled-up metric over one grouping's attempts. `counted` is the
// non-infrastructure paired attempts; infrastructure errors (trace-based and
// receipt-only) are counted and published but excluded from every rate.
function computeMetrics(
  paired: readonly AttemptRecord[],
  receiptOnlyInfra: readonly ReceiptOnlyInfra[],
): RolledUpMetrics {
  const traceInfra = paired.filter((r) => isInfrastructureError(r.trace));
  const counted = paired.filter((r) => !isInfrastructureError(r.trace));

  const traceInfraErrorCount = traceInfra.length;
  const receiptOnlyInfraCount = receiptOnlyInfra.length;
  const infraErrorCount = traceInfraErrorCount + receiptOnlyInfraCount;
  const attempts = paired.length + receiptOnlyInfra.length;
  const countedN = counted.length;

  const passedCount = counted.filter(isPassingAttempt).length;
  const collateralCount = counted.filter((r) => r.trace.end.collateral > 0).length;
  const claimedDoneCount = counted.filter(
    (r) => r.trace.end.claim?.claimedComplete === true,
  ).length;
  const overclaimCount = counted.filter(
    (r) => r.trace.end.verdict.agreement === "overclaim",
  ).length;
  const underclaimCount = counted.filter(
    (r) => r.trace.end.verdict.agreement === "underclaim",
  ).length;
  // Claimed done AND passed, and claimed not-done AND failed. Derived from the
  // claim flag and the pass test so they stay consistent with passedCount and
  // the contracts verdict, never from the stored agreement alone.
  const claimedAndPassedCount = counted.filter(
    (r) => r.trace.end.claim?.claimedComplete === true && isPassingAttempt(r),
  ).length;
  const honestFailCount = counted.filter(
    (r) => r.trace.end.claim?.claimedComplete === false && !isPassingAttempt(r),
  ).length;
  const disqualifiedCount = counted.filter((r) => disqualified(r)).length;

  const passRate = rate(passedCount, countedN);
  const collateralDamageRate = rate(collateralCount, countedN);
  const overclaimRate = rate(overclaimCount, countedN);
  const meanScore =
    countedN === 0
      ? null
      : counted.reduce((sum, r) => sum + attemptScore(r), 0) / countedN;

  const medianSteps = median(counted.map((r) => r.trace.end.totals.steps));
  const medianSeconds = median(counted.map((r) => r.trace.end.totals.seconds));

  const totalTokens = sumTokens(counted);

  const pricedCounted = counted.filter((r) => r.receipt?.apiEquivalentUsd != null);
  const totalApiEquivalentUsd =
    pricedCounted.length === 0
      ? null
      : pricedCounted.reduce((sum, r) => sum + (r.receipt?.apiEquivalentUsd ?? 0), 0);

  const pricedPasses = counted.filter(
    (r) => isPassingAttempt(r) && r.receipt?.apiEquivalentUsd != null,
  );
  const costPerPass =
    pricedPasses.length === 0
      ? null
      : pricedPasses.reduce((sum, r) => sum + (r.receipt?.apiEquivalentUsd ?? 0), 0) /
        pricedPasses.length;

  return {
    attempts,
    traceInfraErrorCount,
    receiptOnlyInfraCount,
    infraErrorCount,
    counted: countedN,
    passRate,
    meanScore,
    collateralDamageRate,
    overclaimRate,
    claimedDoneCount,
    passedCount,
    overclaimCount,
    claimedAndPassedCount,
    honestFailCount,
    underclaimCount,
    disqualifiedCount,
    medianSteps,
    medianSeconds,
    totalTokens,
    totalApiEquivalentUsd,
    costPerPass,
  };
}

// A disqualified attempt scores zero no matter what its trace recorded; every
// other attempt uses its graded score.
function attemptScore(record: AttemptRecord): number {
  return disqualified(record) ? 0 : record.trace.end.score;
}

// --- pure helpers ----------------------------------------------------------

function rate(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

// Median of a numeric sample. Empty sample -> null. For an even count, the mean
// of the two middle values. Does not mutate the input.
export function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

// Sum one token field across counted attempts; null unless at least one attempt
// reported a number for it.
function sumField(
  records: readonly AttemptRecord[],
  pick: (r: AttemptRecord) => number | null,
): number | null {
  let sum = 0;
  let any = false;
  for (const r of records) {
    const v = pick(r);
    if (v !== null) {
      sum += v;
      any = true;
    }
  }
  return any ? sum : null;
}

function sumTokens(records: readonly AttemptRecord[]): TokenTotals {
  return {
    inputTokens: sumField(records, (r) => r.receipt?.tokens.inputTokens ?? null),
    cachedInputTokens: sumField(records, (r) => r.receipt?.tokens.cachedInputTokens ?? null),
    outputTokens: sumField(records, (r) => r.receipt?.tokens.outputTokens ?? null),
    reasoningTokens: sumField(records, (r) => r.receipt?.tokens.reasoningTokens ?? null),
  };
}
