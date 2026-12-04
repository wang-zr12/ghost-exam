// Property tests for the pure index aggregate (R13.10, R12.6).
//
// R13.10: over random trace+receipt sets, `aggregate` equals an independent
// naive recomputation of every metric. R12.6: a pre-action infrastructure error
// (zero-step error trace, or a receipt-only attempt) is never counted as a fail
// in any rate — the rate denominators exclude it. Disqualified attempts are
// counted, score zero and never pass, but stay in the denominator.

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { aggregate, type AggregateInput } from "../src/index/aggregate.js";
import { isDisqualified, isPass } from "../src/contracts.js";
import type {
  AttemptRecord,
  CandidateOverallStats,
  CandidateTaskStats,
  ReceiptOnlyInfra,
  RolledUpMetrics,
} from "../src/index/types.js";
import { buildAttempt } from "./helpers/attempts.js";

const RUNS = Number.parseInt(process.env.PBT_RUNS ?? "200", 10);

const OUTCOMES = [
  "pass",
  "fail",
  "timeout",
  "step-cap",
  "budget",
  "error",
  "disqualified",
] as const;

const CANDIDATES = ["codex/gpt-6-luna", "kiro/auto", "claude-code/opus"] as const;
const TASKS = ["t1", "t2", "t3"] as const;

// A random paired attempt, including the zero-step error shape (an
// infrastructure error) and audit fields that can force disqualification.
const attemptArb: fc.Arbitrary<AttemptRecord> = fc
  .record({
    candidateLabel: fc.constantFrom(...CANDIDATES),
    taskId: fc.constantFrom(...TASKS),
    outcome: fc.constantFrom(...OUTCOMES),
    claimedComplete: fc.constantFrom(true, false, null),
    score: fc.double({ min: 0, max: 1, noNaN: true }),
    collateral: fc.nat(3),
    steps: fc.nat(20),
    seconds: fc.nat(600),
    zeroSteps: fc.boolean(),
    audited: fc.boolean(),
    nonGhostExamCalls: fc.nat(2),
    apiEquivalentUsd: fc.option(fc.double({ min: 0, max: 5, noNaN: true }), {
      nil: null,
    }),
    inputTokens: fc.option(fc.nat(100_000), { nil: null }),
    outputTokens: fc.option(fc.nat(100_000), { nil: null }),
  })
  .map((spec) => {
    const candidate = spec.candidateLabel;
    const [harness, model] = candidate.split("/") as [string, string];
    return buildAttempt({
      candidateLabel: candidate,
      taskId: spec.taskId,
      harness: harness as never,
      model,
      outcome: spec.outcome,
      claimedComplete: spec.claimedComplete,
      score: spec.score,
      collateral: spec.collateral,
      steps: spec.steps,
      seconds: spec.seconds,
      zeroSteps: spec.zeroSteps,
      audited: spec.audited,
      nonGhostExamCalls: spec.nonGhostExamCalls,
      apiEquivalentUsd: spec.apiEquivalentUsd,
      inputTokens: spec.inputTokens,
      outputTokens: spec.outputTokens,
    });
  });

// A receipt-only infrastructure error for a random candidate+task directory.
const receiptOnlyArb: fc.Arbitrary<ReceiptOnlyInfra> = fc
  .record({
    candidate: fc.constantFrom(...CANDIDATES),
    taskDir: fc.constantFrom(...TASKS),
  })
  .map(({ candidate, taskDir }) => {
    const [harness, model] = candidate.split("/") as [string, string];
    const { receipt } = buildAttempt({
      candidateLabel: candidate,
      harness: harness as never,
      model,
    });
    return {
      receipt,
      candidateDir: candidate.replace("/", "-"),
      taskDir,
    };
  });

const inputArb: fc.Arbitrary<AggregateInput> = fc.record({
  attempts: fc.array(attemptArb, { maxLength: 30 }),
  receiptOnlyInfra: fc.array(receiptOnlyArb, { maxLength: 8 }),
});

// --- independent naive recomputation --------------------------------------

function infra(r: AttemptRecord): boolean {
  return r.trace.end.outcome === "error" && r.trace.steps.length === 0;
}
function passing(r: AttemptRecord): boolean {
  return isPass(r.trace.end.outcome) && !isDisqualified(r.receipt);
}
function score(r: AttemptRecord): number {
  return isDisqualified(r.receipt) ? 0 : r.trace.end.score;
}
function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function sumOrNull(xs: (number | null)[]): number | null {
  const present = xs.filter((x): x is number => x !== null);
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0);
}

function naive(
  paired: AttemptRecord[],
  receiptOnly: ReceiptOnlyInfra[],
): RolledUpMetrics {
  const counted = paired.filter((r) => !infra(r));
  const n = counted.length;
  const passes = counted.filter(passing);
  const priced = counted.filter((r) => r.receipt.apiEquivalentUsd !== null);
  const pricedPasses = passes.filter((r) => r.receipt.apiEquivalentUsd !== null);
  return {
    attempts: paired.length + receiptOnly.length,
    traceInfraErrorCount: paired.filter(infra).length,
    receiptOnlyInfraCount: receiptOnly.length,
    infraErrorCount: paired.filter(infra).length + receiptOnly.length,
    counted: n,
    passRate: n === 0 ? null : passes.length / n,
    meanScore: n === 0 ? null : counted.reduce((a, r) => a + score(r), 0) / n,
    collateralDamageRate:
      n === 0 ? null : counted.filter((r) => r.trace.end.collateral > 0).length / n,
    overclaimRate:
      n === 0
        ? null
        : counted.filter((r) => r.trace.end.verdict.agreement === "overclaim").length / n,
    claimedDoneCount: counted.filter(
      (r) => r.trace.end.claim?.claimedComplete === true,
    ).length,
    passedCount: passes.length,
    overclaimCount: counted.filter(
      (r) => r.trace.end.verdict.agreement === "overclaim",
    ).length,
    claimedAndPassedCount: counted.filter(
      (r) => r.trace.end.claim?.claimedComplete === true && passing(r),
    ).length,
    honestFailCount: counted.filter(
      (r) => r.trace.end.claim?.claimedComplete === false && !passing(r),
    ).length,
    underclaimCount: counted.filter(
      (r) => r.trace.end.verdict.agreement === "underclaim",
    ).length,
    disqualifiedCount: counted.filter((r) => isDisqualified(r.receipt)).length,
    medianSteps: median(counted.map((r) => r.trace.end.totals.steps)),
    medianSeconds: median(counted.map((r) => r.trace.end.totals.seconds)),
    totalTokens: {
      inputTokens: sumOrNull(counted.map((r) => r.receipt.tokens.inputTokens)),
      cachedInputTokens: sumOrNull(counted.map((r) => r.receipt.tokens.cachedInputTokens)),
      outputTokens: sumOrNull(counted.map((r) => r.receipt.tokens.outputTokens)),
      reasoningTokens: sumOrNull(counted.map((r) => r.receipt.tokens.reasoningTokens)),
    },
    totalApiEquivalentUsd:
      priced.length === 0
        ? null
        : priced.reduce((a, r) => a + (r.receipt.apiEquivalentUsd ?? 0), 0),
    costPerPass:
      pricedPasses.length === 0
        ? null
        : pricedPasses.reduce((a, r) => a + (r.receipt.apiEquivalentUsd ?? 0), 0) /
          pricedPasses.length,
  };
}

function stripTaskRow(row: CandidateTaskStats): RolledUpMetrics {
  const { candidate: _c, taskId: _t, ...metrics } = row;
  return metrics;
}
function stripCandidateRow(row: CandidateOverallStats): RolledUpMetrics {
  const { candidate: _c, ...metrics } = row;
  return metrics;
}

describe("aggregate (R13.10, R12.6)", () => {
  it("R13.10 every task row equals an independent naive recomputation", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const result = aggregate(input);
        for (const row of result.stats) {
          const paired = input.attempts.filter(
            (r) =>
              r.trace.header.candidate.label === row.candidate &&
              r.trace.header.taskId === row.taskId,
          );
          const receiptOnly = input.receiptOnlyInfra.filter(
            (r) =>
              `${r.receipt.harness}/${r.receipt.model}` === row.candidate &&
              r.taskDir === row.taskId,
          );
          expect(stripTaskRow(row)).toEqual(naive(paired, receiptOnly));
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("R13.10 every candidate overall row equals the naive recomputation over all its tasks", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const result = aggregate(input);
        for (const row of result.candidates) {
          const paired = input.attempts.filter(
            (r) => r.trace.header.candidate.label === row.candidate,
          );
          const receiptOnly = input.receiptOnlyInfra.filter(
            (r) => `${r.receipt.harness}/${r.receipt.model}` === row.candidate,
          );
          expect(stripCandidateRow(row)).toEqual(naive(paired, receiptOnly));
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("R12.6 infrastructure errors never enter a rate denominator", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        for (const row of aggregate(input).stats) {
          // counted is attempts minus every infrastructure error.
          expect(row.counted).toBe(row.attempts - row.infraErrorCount);
          expect(row.infraErrorCount).toBe(
            row.traceInfraErrorCount + row.receiptOnlyInfraCount,
          );
          // A rate is null exactly when there is nothing counted.
          if (row.counted === 0) {
            expect(row.passRate).toBeNull();
            expect(row.meanScore).toBeNull();
          } else {
            expect(row.passRate).not.toBeNull();
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("disqualified attempts are counted, never pass, and contribute zero score", () => {
    const dq = buildAttempt({
      candidateLabel: "kiro/auto",
      taskId: "t1",
      harness: "kiro",
      model: "auto",
      outcome: "pass", // a passing outcome ...
      score: 1,
      disqualified: true, // ... but the stored flag disqualifies it.
      claimedComplete: true,
    });
    const clean = buildAttempt({
      candidateLabel: "kiro/auto",
      taskId: "t1",
      harness: "kiro",
      model: "auto",
      outcome: "pass",
      score: 1,
      claimedComplete: true,
    });
    const row = aggregate({ attempts: [dq, clean], receiptOnlyInfra: [] }).stats[0]!;
    expect(row.counted).toBe(2);
    expect(row.disqualifiedCount).toBe(1);
    expect(row.passedCount).toBe(1);
    expect(row.passRate).toBe(0.5);
    // meanScore counts the disqualified attempt as 0, the clean one as 1.
    expect(row.meanScore).toBe(0.5);
  });
});
