import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  scorecardRows,
  type ScorecardIndex,
  type VisitorResult,
} from "./scorecard.js";

// R11.3 / R11.4 (human-mode). The scorecard's candidate numbers come only from
// the index fixture; a candidate absent for the task renders "not run" (null,
// never zero); and the visitor row is never appended to the candidate set.
// Runs honour PBT_RUNS (200 CI / 1,000 local).

const RUNS = Number(process.env.PBT_RUNS ?? 200);

const candidateArb = fc.string({ minLength: 1, maxLength: 12 });

const statArb = (candidate: string, taskId: string) =>
  fc.record({
    candidate: fc.constant(candidate),
    taskId: fc.constant(taskId),
    counted: fc.integer({ min: 1, max: 9 }),
    meanScore: fc.float({ min: 0, max: 1, noNaN: true }),
    medianSeconds: fc.integer({ min: 0, max: 600 }),
    medianSteps: fc.integer({ min: 0, max: 40 }),
  });

const visitorArb: fc.Arbitrary<VisitorResult> = fc.record({
  label: fc.constant("YOU · human run"),
  checksPassed: fc.integer({ min: 0, max: 5 }),
  checksTotal: fc.integer({ min: 1, max: 5 }),
  score: fc.float({ min: 0, max: 1, noNaN: true }),
  seconds: fc.option(fc.integer({ min: 0, max: 600 }), { nil: null }),
  steps: fc.integer({ min: 0, max: 40 }),
});

describe("scorecard rows (R11.3 / R11.4)", () => {
  it("R11.3 every candidate number comes from a matching stats entry", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(candidateArb, { minLength: 1, maxLength: 6 }),
        visitorArb,
        (candidates, visitor) => {
          const taskId = "t1";
          // Give exactly the first half of the candidates a stats entry.
          const withStats = candidates.slice(0, Math.ceil(candidates.length / 2));
          return fc.assert(
            fc.property(
              fc.tuple(...withStats.map((c) => statArb(c, taskId))),
              (statsTuple) => {
                const index: ScorecardIndex = {
                  candidates: candidates.map((candidate) => ({ candidate })),
                  stats: statsTuple,
                };
                const rows = scorecardRows(index, taskId, visitor);
                for (const row of rows) {
                  if (row.isVisitor) continue;
                  const stat = statsTuple.find((s) => s.candidate === row.label);
                  if (stat) {
                    expect(row.ranForTask).toBe(true);
                    expect(row.meanScore).toBe(stat.meanScore);
                    expect(row.medianSeconds).toBe(stat.medianSeconds);
                    expect(row.medianSteps).toBe(stat.medianSteps);
                    expect(row.counted).toBe(stat.counted);
                  } else {
                    // R11.4: absent candidate => "not run" (null), never zero.
                    expect(row.ranForTask).toBe(false);
                    expect(row.meanScore).toBeNull();
                    expect(row.medianSeconds).toBeNull();
                    expect(row.medianSteps).toBeNull();
                    expect(row.counted).toBeNull();
                  }
                }
              },
            ),
            { numRuns: 1 },
          );
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("R11.4 a candidate absent for the task is never zero", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(candidateArb, { minLength: 1, maxLength: 6 }),
        visitorArb,
        (candidates, visitor) => {
          // No stats at all for this task: every candidate is "not run".
          const index: ScorecardIndex = {
            candidates: candidates.map((candidate) => ({ candidate })),
            stats: [],
          };
          const rows = scorecardRows(index, "t1", visitor);
          const candidateRows = rows.filter((r) => !r.isVisitor);
          expect(candidateRows).toHaveLength(candidates.length);
          for (const row of candidateRows) {
            expect(row.ranForTask).toBe(false);
            expect(row.meanScore).toBeNull();
            expect(row.medianSeconds).toBeNull();
            expect(row.medianSteps).toBeNull();
            expect(row.counted).toBeNull();
            expect(row.meanScore).not.toBe(0);
          }
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("R11.5 the visitor row is present once and never added to the candidate set", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(candidateArb, { minLength: 0, maxLength: 6 }),
        visitorArb,
        (candidates, visitor) => {
          const index: ScorecardIndex = {
            candidates: candidates.map((candidate) => ({ candidate })),
            stats: [],
          };
          const rows = scorecardRows(index, "t1", visitor);
          const visitorRows = rows.filter((r) => r.isVisitor);
          expect(visitorRows).toHaveLength(1);
          expect(rows).toHaveLength(candidates.length + 1);
          // The visitor set is untouched: candidate labels equal the input.
          const candidateLabels = rows.filter((r) => !r.isVisitor).map((r) => r.label);
          expect(candidateLabels).toEqual(candidates);
        },
      ),
      { numRuns: RUNS },
    );
  });
});
