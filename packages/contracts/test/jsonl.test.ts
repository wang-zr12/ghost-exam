import { describe, expect, it } from "vitest";
import { decodeTrace, encodeTrace } from "../src/jsonl.js";

const row = (c = " ") => c.repeat(80);
const rows = () => Array.from({ length: 25 }, () => row());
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

const step = (n: number) => ({
  kind: "step" as const,
  n,
  tMs: n * 1000,
  action: { type: "type" as const, text: "RUN", intent: "start the app" },
  frame: frame(),
});

const end = () => ({
  kind: "end" as const,
  outcome: "fail" as const,
  claim: { claimedComplete: true, report: "Added the rope." },
  checks: [],
  ledgerDiff: { records: [], files: [] },
  verdict: {
    claimed: "done" as const,
    actual: "fail" as const,
    agreement: "overclaim" as const,
  },
  moments: [{ type: "overclaim" as const, step: 2, line: "said done" }],
  score: 0.5,
  collateral: 0,
  totals: { steps: 2, seconds: 120, restarts: 0 },
});

const trace = (steps = [step(1), step(2)]) => ({
  header: header(),
  steps,
  end: end(),
});

describe("Trace JSONL encode/decode (R7.14)", () => {
  it("R7.14 decodes a header + steps + end sequence into a valid Trace", () => {
    const text = encodeTrace(trace());
    const decoded = decodeTrace(text);
    expect(decoded.header.kind).toBe("header");
    expect(decoded.steps).toHaveLength(2);
    expect(decoded.steps.map((s) => s.n)).toEqual([1, 2]);
    expect(decoded.end.kind).toBe("end");
  });

  it("R7.14 accepts a trace with zero steps (header then end)", () => {
    const decoded = decodeTrace(encodeTrace(trace([])));
    expect(decoded.steps).toHaveLength(0);
    expect(decoded.header.runId).toBe("RUN-0001");
    expect(decoded.end.outcome).toBe("fail");
  });

  it("R7.14 encode emits newline-delimited JSON, one object per line, in order", () => {
    const text = encodeTrace(trace());
    const lines = text.split("\n").filter((l) => l.length > 0);
    expect(lines).toHaveLength(4); // header, two steps, end
    expect(JSON.parse(lines[0]).kind).toBe("header");
    expect(JSON.parse(lines[1]).kind).toBe("step");
    expect(JSON.parse(lines[3]).kind).toBe("end");
  });

  it("R7.14 rejects an empty input with a descriptive message", () => {
    expect(() => decodeTrace("")).toThrow(/at least.*header.*end|line/i);
  });

  it("R7.14 rejects a sequence with only one line (no end)", () => {
    const text = JSON.stringify(header());
    expect(() => decodeTrace(text)).toThrow(/header.*end|at least two/i);
  });

  it("R7.14 reports the 1-based line number for a non-JSON line", () => {
    const text = [
      JSON.stringify(header()),
      "this is not json",
      JSON.stringify(end()),
    ].join("\n");
    expect(() => decodeTrace(text)).toThrow(/line 2/);
  });

  it("R7.14 rejects when the first line is not a header, naming line 1", () => {
    const text = [
      JSON.stringify(step(1)),
      JSON.stringify(step(2)),
      JSON.stringify(end()),
    ].join("\n");
    expect(() => decodeTrace(text)).toThrow(/line 1/);
  });

  it("R7.14 rejects when the last line is not an end, naming its line number", () => {
    const text = [
      JSON.stringify(header()),
      JSON.stringify(step(1)),
      JSON.stringify(step(2)),
    ].join("\n");
    expect(() => decodeTrace(text)).toThrow(/line 3/);
  });

  it("R7.14 rejects a malformed middle step line, naming its line number", () => {
    const badStep = { ...step(1), n: "not-an-int" };
    const text = [
      JSON.stringify(header()),
      JSON.stringify(badStep),
      JSON.stringify(end()),
    ].join("\n");
    expect(() => decodeTrace(text)).toThrow(/line 2/);
  });
});
