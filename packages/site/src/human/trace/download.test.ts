import { describe, expect, it } from "vitest";
import { Trace, decodeTrace } from "@ghost-exam/contracts";
import type { Frame } from "@ghost-exam/contracts";
import { assembleTrace, type RecordedStep, type TraceIdentity } from "./assemble.js";
import { buildTraceDownload } from "./download.js";

// R13.2 / R13.3: the downloaded Human_Trace is valid JSONL that round-trips
// back to a schema-valid Trace, and its filename names the task and run.

const blankFrame: Frame = {
  rows: Array.from({ length: 25 }, () => " ".repeat(80)),
  cursor: { row: 0, col: 0 },
};

const identity: TraceIdentity = {
  runId: "HUMAN-LOCAL-T1-123",
  taskId: "t1",
  taskSha256: "a".repeat(64),
  examVersion: "v1.0",
  snapshotSha256: "b".repeat(64),
  startedAt: "1991-10-31T23:47:00.000Z",
};

const grade = {
  checks: [{ id: "c1", description: "", rule: "A rule.", pass: true, evidence: "ok" }],
  ledgerDiff: { records: [], files: [] },
  verdict: { claimed: "done", actual: "pass", agreement: "honest" },
  outcome: "pass",
  score: 1,
  collateral: 0,
  claim: { claimedComplete: true, report: "Done." },
} as const;

const steps: RecordedStep[] = [
  { action: { type: "type", text: "HURRICANE", intent: "" }, frame: blankFrame, tMs: 1000 },
  { action: { type: "press", key: "enter", times: 1, intent: "" }, frame: blankFrame, tMs: 2000 },
];

describe("buildTraceDownload (R13.2, R13.3)", () => {
  const trace = assembleTrace({ identity, steps, grade, moments: [], seconds: 10, restarts: 0 });

  it("names the file after the task and run id", () => {
    const dl = buildTraceDownload(trace);
    expect(dl.filename).toBe("ghost-exam_t1_HUMAN-LOCAL-T1-123.jsonl");
    expect(dl.mime).toBe("application/jsonl");
  });

  it("emits JSONL that decodes back to a schema-valid Trace with the same steps", () => {
    const dl = buildTraceDownload(trace);
    const lines = dl.body.trimEnd().split("\n");
    expect(lines).toHaveLength(1 + steps.length + 1); // header + steps + end
    for (const line of lines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
    const round = decodeTrace(dl.body);
    expect(Trace.safeParse(round).success).toBe(true);
    expect(round.steps).toHaveLength(steps.length);
    expect(round.header.candidate.kind).toBe("human");
  });
});
