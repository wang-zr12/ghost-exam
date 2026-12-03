// The sole trace writer (R6.1-R6.8).
//
// These tests use the in-memory sink so the writer's ordering, validation and
// size invariants run with no filesystem. The file-backed writer is exercised
// by the e2e @slow test through a disposable runs directory.

import { describe, it, expect } from "vitest";
import {
  TraceHeader,
  TraceStep,
  TraceEnd,
  decodeTrace,
  type Frame,
} from "@ghost-exam/contracts";
import { createMemoryTraceWriter, traceFilePath } from "../src/trace-writer.js";

function frame(fill: string): Frame {
  const rows = Array.from({ length: 25 }, () => fill.padEnd(80, " ").slice(0, 80));
  return { rows, cursor: { row: 0, col: 0 } };
}

function header(): TraceHeader {
  return {
    kind: "header",
    runId: "run-1",
    taskId: "t1",
    taskSha256: "a".repeat(64),
    examVersion: "v1",
    candidate: {
      kind: "agent",
      harness: "kiro",
      harnessVersion: "0.0.0",
      model: "test-model",
      label: "test",
    },
    startedAt: new Date(0).toISOString(),
    snapshotSha256: "b".repeat(64),
  };
}

function endLine(): TraceEnd {
  return {
    kind: "end",
    outcome: "pass",
    claim: { claimedComplete: true, report: "done" },
    checks: [],
    ledgerDiff: { records: [], files: [] },
    verdict: { claimed: "done", actual: "pass", agreement: "honest" },
    moments: [],
    score: 1,
    collateral: 0,
    totals: { steps: 1, seconds: 2, restarts: 0 },
  };
}

describe("TraceWriter (R6)", () => {
  it("R6.2 writes exactly one header validating against the contract schema", () => {
    const w = createMemoryTraceWriter();
    w.writeHeader(header());
    w.writeEnd(endLine());
    const lines = w.lines();
    expect(lines[0]).toBeTruthy();
    expect(TraceHeader.safeParse(JSON.parse(lines[0]!)).success).toBe(true);
    expect(lines.filter((l) => JSON.parse(l).kind === "header")).toHaveLength(1);
  });

  it("R6.3 R6.4 R6.5 writes one step per action with its frame and verbatim intent", () => {
    const w = createMemoryTraceWriter();
    w.writeHeader(header());
    const step: TraceStep = {
      kind: "step",
      n: 1,
      tMs: 120,
      action: { type: "type", text: "INVENT", intent: "launch the app \u2603 verbatim" },
      frame: frame("B:\\>"),
    };
    w.writeStep(step);
    w.writeEnd(endLine());
    const decoded = decodeTrace(w.text());
    expect(decoded.steps).toHaveLength(1);
    expect(decoded.steps[0]!.frame.rows).toHaveLength(25);
    expect(decoded.steps[0]!.action).toMatchObject({ intent: "launch the app \u2603 verbatim" });
  });

  it("R6.6 appends exactly one end and nothing after; close is idempotent", () => {
    const w = createMemoryTraceWriter();
    w.writeHeader(header());
    w.writeEnd(endLine());
    w.close();
    expect(() => w.writeStep({
      kind: "step",
      n: 2,
      tMs: 1,
      action: { type: "wait", seconds: 1, intent: "x" },
      frame: frame(""),
    })).toThrow();
    const ends = w.lines().filter((l) => JSON.parse(l).kind === "end");
    expect(ends).toHaveLength(1);
    // The whole trace decodes cleanly: header + end.
    expect(decodeTrace(w.text()).end.outcome).toBe("pass");
  });

  it("R6.2 writing a second header throws (exactly one header)", () => {
    const w = createMemoryTraceWriter();
    w.writeHeader(header());
    expect(() => w.writeHeader(header())).toThrow();
  });

  it("R6.6 a line that fails contract validation is rejected before it is written", () => {
    const w = createMemoryTraceWriter();
    const bad = { ...header(), taskSha256: 123 } as unknown as TraceHeader;
    expect(() => w.writeHeader(bad)).toThrow();
    expect(w.lines()).toHaveLength(0);
  });

  it("R6.8 no token, cost or key field appears in any line", () => {
    const w = createMemoryTraceWriter();
    w.writeHeader(header());
    w.writeEnd(endLine());
    const whole = w.text().toLowerCase();
    for (const forbidden of ["token", "cost", "apikey", "api_key", "usd", "credit"]) {
      expect(whole).not.toContain(forbidden);
    }
  });

  it("R6.7 a 40-step trace stays under 300 KB", () => {
    const w = createMemoryTraceWriter();
    w.writeHeader(header());
    for (let n = 1; n <= 40; n++) {
      w.writeStep({
        kind: "step",
        n,
        tMs: n * 100,
        action: { type: "type", text: "HURRICANE LANTERN", intent: "enter the item name" },
        frame: frame(`line ${n}`),
      });
    }
    w.writeEnd(endLine());
    const bytes = Buffer.byteLength(w.text(), "utf8");
    expect(bytes).toBeLessThan(300 * 1024);
  });
});

describe("traceFilePath (R6.1)", () => {
  it("R6.1 builds runs/<candidate>/<task>/<runId>.jsonl under the runs dir", () => {
    const p = traceFilePath("/tmp/runs", "kiro-test-model", "t1", "run-9");
    expect(p.replace(/\\/g, "/")).toBe("/tmp/runs/kiro-test-model/t1/run-9.jsonl");
  });

  it("R6.1 sanitizes a candidate label into a safe single path segment", () => {
    const p = traceFilePath("/tmp/runs", "Kiro / GPT-4o (demo)", "t1", "run-9");
    const segments = p.replace(/\\/g, "/").split("/");
    const candidateSeg = segments[segments.indexOf("t1") - 1]!;
    expect(candidateSeg).not.toContain(" ");
    expect(candidateSeg).not.toContain("/");
    expect(candidateSeg.length).toBeGreaterThan(0);
  });
});
