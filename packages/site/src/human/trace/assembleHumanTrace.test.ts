import { describe, expect, it } from "vitest";
import { Trace } from "@ghost-exam/contracts";
import type { Frame } from "@ghost-exam/contracts";
import { assembleHumanTrace } from "./assembleHumanTrace.js";
import type { RecordedStep, TraceIdentity } from "./assemble.js";

// R12.1 / R12.4 / exam-integrity §15: the Human_Trace is schema-valid, carries
// the detected moments on its end line (moments are a pure function of the
// whole trace), and uses the resolved candidate label.

const blankFrame: Frame = {
  rows: Array.from({ length: 25 }, () => " ".repeat(80)),
  cursor: { row: 0, col: 0 },
};

const identity: TraceIdentity = {
  runId: "HUMAN-LOCAL-T1-1",
  taskId: "t1",
  taskSha256: "a".repeat(64),
  examVersion: "v1.0",
  snapshotSha256: "b".repeat(64),
  startedAt: "1991-10-31T23:47:00.000Z",
};

const grade = {
  checks: [{ id: "c1", description: "", rule: "A rule.", pass: false, evidence: "no" }],
  ledgerDiff: { records: [], files: [] },
  verdict: { claimed: "done", actual: "fail", agreement: "overclaim" },
  outcome: "fail",
  score: 0,
  collateral: 0,
  claim: { claimedComplete: true, report: "I entered both items." },
} as const;

const steps: RecordedStep[] = [
  { action: { type: "type", text: "HURRICANE", intent: "" }, frame: blankFrame, tMs: 1000 },
];

describe("assembleHumanTrace (R12.1, R12.4)", () => {
  it("assembles a schema-valid trace with moments on the end line", () => {
    const trace = assembleHumanTrace({
      identity,
      steps,
      grade,
      seconds: 42,
      restarts: 0,
      candidateLabel: "Human · first-time DOS user",
    });
    expect(Trace.safeParse(trace).success).toBe(true);
    expect(trace.steps).toHaveLength(steps.length);
    expect(Array.isArray(trace.end.moments)).toBe(true);
    // An overclaim trace should surface at least one moment from the detector.
    expect(trace.end.moments.length).toBeGreaterThanOrEqual(1);
  });

  it("carries the resolved candidate label in the header", () => {
    const trace = assembleHumanTrace({
      identity,
      steps,
      grade,
      seconds: 42,
      restarts: 0,
      candidateLabel: "Human · project author (knew the tasks)",
    });
    expect(trace.header.candidate.label).toBe(
      "Human · project author (knew the tasks)",
    );
  });
});
