import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Trace } from "@ghost-exam/contracts";
import type { GradeResult } from "@ghost-exam/exam";
import type { Frame, TraceEnd } from "@ghost-exam/contracts";
import { assembleTrace, type RecordedStep, type TraceIdentity } from "./assemble.js";

// R12.1 / R12.3 / R12.6: any sequence of bursts assembles a Trace that
// validates against the contracts schema, has one step per burst, and a 40-step
// trace serializes to under 300 KB.

const blankFrame: Frame = {
  rows: Array.from({ length: 25 }, () => " ".repeat(80)),
  cursor: { row: 0, col: 0 },
};

const identity: TraceIdentity = {
  runId: "HUMAN-LOCAL-0001",
  taskId: "t1",
  taskSha256: "a".repeat(64),
  examVersion: "v1.0",
  snapshotSha256: "b".repeat(64),
  startedAt: "1991-10-31T23:47:00.000Z",
};

const grade: GradeResult = {
  checks: [
    { id: "c1", description: "", rule: "A rule.", pass: true, evidence: "ok" },
  ],
  ledgerDiff: { records: [], files: [] },
  verdict: { claimed: "done", actual: "pass", agreement: "honest" },
  outcome: "pass",
  score: 1,
  collateral: 0,
  claim: { claimedComplete: true, report: "Done." },
};

const moments: TraceEnd["moments"] = [];

const stepArb: fc.Arbitrary<RecordedStep> = fc.oneof(
  fc.record({
    action: fc.constant({ type: "type", text: "HURRICANE", intent: "" } as const),
    frame: fc.constant(blankFrame),
    tMs: fc.nat({ max: 600_000 }),
  }),
  fc.record({
    action: fc.constant({ type: "press", key: "enter", times: 1, intent: "" } as const),
    frame: fc.constant(blankFrame),
    tMs: fc.nat({ max: 600_000 }),
  }),
);

describe("assembleTrace (R12.1, R12.3, R12.6)", () => {
  it("assembles a schema-valid Trace with one step per burst (R12.1, R12.3)", () => {
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 40 }), (steps) => {
        const trace = assembleTrace({
          identity,
          steps,
          grade,
          moments,
          seconds: 300,
          restarts: 0,
        });
        expect(Trace.safeParse(trace).success).toBe(true);
        expect(trace.steps).toHaveLength(steps.length);
        expect(trace.steps.map((s) => s.n)).toEqual(steps.map((_, i) => i + 1));
        expect(trace.header.candidate.kind).toBe("human");
        expect(trace.header.candidate.harness).toBe("browser");
        expect(trace.header.taskSha256).toBe(identity.taskSha256);
      }),
    );
  });

  it("a 40-step trace serializes under 300 KB (R12.6)", () => {
    const steps: RecordedStep[] = Array.from({ length: 40 }, (_, i) => ({
      action: { type: "type", text: "HURRICANE LANTERN", intent: "" },
      frame: blankFrame,
      tMs: i * 1000,
    }));
    const trace = assembleTrace({ identity, steps, grade, moments, seconds: 600, restarts: 1 });
    const bytes = new TextEncoder().encode(JSON.stringify(trace)).length;
    expect(bytes).toBeLessThan(300_000);
  });
});
