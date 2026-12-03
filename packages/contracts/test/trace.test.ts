import { describe, expect, it } from "vitest";
import { TraceEnd, TraceHeader, TraceStep } from "../src/trace.js";

const row = (c = " ") => c.repeat(80);
const rows = (n = 25) => Array.from({ length: n }, () => row());
const frame = () => ({ rows: rows(), cursor: { row: 0, col: 0 } });

const header = () => ({
  kind: "header" as const,
  runId: "RUN-0001",
  taskId: "t1",
  taskSha256: "a".repeat(64),
  examVersion: "v1.0",
  candidate: {
    kind: "agent" as const,
    harness: "claude-code" as const,
    harnessVersion: "1.2.3",
    model: "claude-opus-4",
    label: "Claude Code · claude-opus-4",
  },
  startedAt: "1991-10-31T23:47:00.000Z",
  snapshotSha256: "b".repeat(64),
});

const step = () => ({
  kind: "step" as const,
  n: 1,
  tMs: 1200,
  action: { type: "type" as const, text: "RUN", intent: "start the app" },
  frame: frame(),
});

const end = () => ({
  kind: "end" as const,
  outcome: "fail" as const,
  claim: { claimedComplete: true, report: "Added the rope." },
  checks: [
    {
      id: "c1",
      description: "Record 42 exists",
      rule: "record-exists",
      pass: false,
      evidence: "no record with sku ROPE",
    },
  ],
  ledgerDiff: {
    records: [{ op: "added" as const, recordNo: 42, item: "ROPE" }],
    files: [{ op: "changed" as const, path: "B:\\INVENT.DAT" }],
  },
  verdict: {
    claimed: "done" as const,
    actual: "fail" as const,
    agreement: "overclaim" as const,
  },
  moments: [{ type: "overclaim" as const, step: 20, line: "said done" }],
  score: 0.5,
  collateral: 0,
  totals: { steps: 20, seconds: 120, restarts: 0 },
});

describe("Trace line schemas (R7)", () => {
  it("R7.1/R7.2 parses a valid header line", () => {
    expect(TraceHeader.parse(header())).toEqual(header());
  });

  it("R7.3 parses a valid step line reusing Action and Frame", () => {
    expect(() => TraceStep.parse(step())).not.toThrow();
  });

  it("R7.4/R7.5/R7.6/R7.7/R7.8/R7.11/R7.13 parses a valid end line", () => {
    expect(() => TraceEnd.parse(end())).not.toThrow();
  });

  it("R7.5 accepts a null claim when the examinee never submitted", () => {
    expect(() => TraceEnd.parse({ ...end(), claim: null })).not.toThrow();
  });

  it("R7.2 rejects an out-of-set candidate harness", () => {
    const h = header();
    h.candidate.harness = "bogus" as never;
    expect(() => TraceHeader.parse(h)).toThrow();
  });

  it("R7.4 rejects an out-of-set outcome", () => {
    expect(() => TraceEnd.parse({ ...end(), outcome: "won" })).toThrow();
  });

  it("R7.12 rejects an out-of-set moments.type with a descriptive error", () => {
    const e = { ...end(), moments: [{ type: "banana", step: 1, line: "x" }] };
    expect(() => TraceEnd.parse(e)).toThrow();
  });
});
