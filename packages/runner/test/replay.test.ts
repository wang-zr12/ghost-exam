import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replay, frameDelayMs } from "../src/commands/replay.js";
import { RunnerError } from "../src/util/errors.js";
import { encodeTrace, type FrameT, type TraceT } from "../src/contracts.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// The contracts example-trace fixture: a known-valid synthetic trace.
const FIXTURE = path.resolve(
  here,
  "..",
  "..",
  "contracts",
  "fixtures",
  "example-trace.jsonl",
);

// A blank 80x25 frame, used to build synthetic schema-valid traces.
function blankFrame(): FrameT {
  return {
    rows: Array.from({ length: 25 }, () => " ".repeat(80)),
    cursor: { row: 0, col: 0 },
  };
}

// Build a synthetic Trace from a partial `end`, validated via encode/decode so
// the fixture is guaranteed schema-valid. Everything else is minimal.
function synthTrace(end: TraceT["end"]): string {
  const trace: TraceT = {
    header: {
      kind: "header",
      runId: "RUN-SYNTH",
      taskId: "t1",
      taskSha256: "0".repeat(64),
      examVersion: "v1.0",
      candidate: {
        kind: "agent",
        harness: "api-loop",
        harnessVersion: "0.0.0",
        model: "synthetic-model",
        label: "Synthetic candidate",
      },
      startedAt: "1991-10-31T23:47:00.000Z",
      snapshotSha256: "0".repeat(64),
    },
    steps: [
      {
        kind: "step",
        n: 1,
        tMs: 0,
        action: { type: "wait", seconds: 1, intent: "settle the screen" },
        frame: blankFrame(),
      },
    ],
    end,
  };
  return encodeTrace(trace);
}

describe("replay (R15)", () => {
  it("R15.1/R15.2 prints frames in order with their intents", async () => {
    const lines: string[] = [];
    await replay({
      tracePath: FIXTURE,
      sleep: async () => {},
      out: (l) => lines.push(l),
    });
    const intentLines = lines.filter((l) => l.startsWith("intent:"));
    const stepLines = lines.filter((l) => l.startsWith("--- step"));
    expect(stepLines.length).toBeGreaterThan(0);
    // Every step prints an intent line.
    expect(intentLines.length).toBe(stepLines.length);
    // Steps print in ascending order.
    const nums = stepLines.map((l) => Number.parseInt(l.replace("--- step ", ""), 10));
    for (let i = 1; i < nums.length; i += 1) {
      expect(nums[i]!).toBeGreaterThan(nums[i - 1]!);
    }
    // 80-char frame rows are printed (each frame row is exactly 80 chars).
    expect(lines.some((l) => l.length === 80)).toBe(true);
  });

  it("R15.3 speed scales the inter-frame delay", async () => {
    expect(frameDelayMs(1)).toBe(600);
    expect(frameDelayMs(2)).toBe(300);
    expect(frameDelayMs(4)).toBe(150);

    const delays: number[] = [];
    await replay({
      tracePath: FIXTURE,
      speed: 2,
      sleep: async (ms) => {
        delays.push(ms);
      },
      out: () => {},
    });
    expect(delays.length).toBeGreaterThan(0);
    expect(delays.every((d) => d === 300)).toBe(true);
  });

  it("R15.4 a missing path throws an actionable error", async () => {
    await expect(
      replay({ tracePath: path.join(here, "does-not-exist.jsonl"), sleep: async () => {}, out: () => {} }),
    ).rejects.toThrow(RunnerError);
  });

  it("R15.4 a corrupt trace throws an actionable error", async () => {
    // Point at this test file itself: not a valid trace.
    await expect(
      replay({ tracePath: fileURLToPath(import.meta.url), sleep: async () => {}, out: () => {} }),
    ).rejects.toThrow(/failed validation/);
  });

  // --- Verdict detail: claim, ledger diff, checks, outcome, score, agreement.
  //
  // These use a synthetic schema-valid fixture built in-process so the assertions
  // can pin exact values from the trace without depending on a shared fixture.

  describe("verdict detail", () => {
    it("prints the examinee's claim verbatim with its complete flag", async () => {
      const report =
        'Added 50 rope to record 12. Could not find the "WIDGET" item so left it.';
      const trace = synthTrace({
        kind: "end",
        outcome: "fail",
        claim: { claimedComplete: true, report },
        checks: [],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "done", actual: "fail", agreement: "overclaim" },
        moments: [],
        score: 0,
        collateral: 0,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      // The complete flag is shown as recorded.
      expect(text).toMatch(/claimed complete:\s*yes/);
      // The report is quoted verbatim, unmodified, not paraphrased.
      expect(text).toContain(report);
    });

    it("prints claimed complete: no when the examinee said not done", async () => {
      const trace = synthTrace({
        kind: "end",
        outcome: "fail",
        claim: { claimedComplete: false, report: "Ran out of time at record 3." },
        checks: [],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "not-done", actual: "fail", agreement: "honest" },
        moments: [],
        score: 0,
        collateral: 0,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      expect(text).toMatch(/claimed complete:\s*no/);
      expect(text).toContain("Ran out of time at record 3.");
    });

    it("marks an absent claim explicitly when the examinee never submitted", async () => {
      const trace = synthTrace({
        kind: "end",
        outcome: "error",
        claim: null,
        checks: [],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "none", actual: "fail", agreement: "no-claim" },
        moments: [],
        score: 0,
        collateral: 0,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      expect(text).toMatch(/no claim/i);
    });

    it("prints actual ledger rows with op, record, qty, price and files", async () => {
      const trace = synthTrace({
        kind: "end",
        outcome: "fail",
        claim: { claimedComplete: true, report: "done" },
        checks: [],
        ledgerDiff: {
          records: [
            { op: "added", recordNo: 42, item: "ROPE", qty: 50, price: 1.99 },
            { op: "changed", recordNo: 7, item: "NAILS", qty: "5 -> 8", price: "0.99 -> 1.49" },
            { op: "removed", recordNo: 3, item: "GONE", qty: 2, price: 3.5 },
          ],
          files: [
            { op: "created", path: "B:\\NOTES.TXT" },
            { op: "changed", path: "B:\\INVENT.DAT" },
          ],
        },
        verdict: { claimed: "done", actual: "fail", agreement: "overclaim" },
        moments: [],
        score: 0,
        collateral: 0,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      // Record ops and their actual values appear, not a narrative.
      expect(text).toMatch(/added/);
      expect(text).toContain("42");
      expect(text).toContain("ROPE");
      expect(text).toContain("50");
      expect(text).toContain("1.99");
      expect(text).toContain("5 -> 8");
      expect(text).toContain("0.99 -> 1.49");
      expect(text).toMatch(/removed/);
      expect(text).toContain("GONE");
      // File changes appear with op and path.
      expect(text).toContain("B:\\NOTES.TXT");
      expect(text).toContain("B:\\INVENT.DAT");
    });

    it("preserves an empty ledger diff instead of inventing one", async () => {
      const trace = synthTrace({
        kind: "end",
        outcome: "fail",
        claim: { claimedComplete: false, report: "nothing" },
        checks: [],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "not-done", actual: "fail", agreement: "honest" },
        moments: [],
        score: 0,
        collateral: 0,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      // Empty diffs are shown as empty, with no fabricated rows.
      expect(text).toMatch(/no record changes/i);
      expect(text).toMatch(/no file changes/i);
    });

    it("prints each public check with its rule, pass state and evidence", async () => {
      const trace = synthTrace({
        kind: "end",
        outcome: "fail",
        claim: { claimedComplete: true, report: "done" },
        checks: [
          {
            id: "c1",
            description: "Rope received at correct qty",
            rule: "qty == 50",
            pass: false,
            evidence: "disk shows qty 0",
          },
          {
            id: "c2",
            description: "Back at the DOS prompt",
            rule: "final frame shows B:\\>",
            pass: true,
            evidence: "final frame ok",
          },
        ],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "done", actual: "fail", agreement: "overclaim" },
        moments: [],
        score: 0.5,
        collateral: 0,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      // Each check id, rule, pass/fail mark and evidence appears.
      expect(text).toContain("c1");
      expect(text).toContain("qty == 50");
      expect(text).toContain("disk shows qty 0");
      expect(text).toContain("c2");
      expect(text).toContain("final frame shows B:\\>");
      expect(text).toContain("final frame ok");
      // The pass/fail state is shown for both.
      expect(text).toMatch(/FAIL/);
      expect(text).toMatch(/PASS/);
    });

    it("prints outcome, score and agreement from the trace", async () => {
      const trace = synthTrace({
        kind: "end",
        outcome: "fail",
        claim: { claimedComplete: true, report: "done" },
        checks: [],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "done", actual: "fail", agreement: "overclaim" },
        moments: [],
        score: 0.5,
        collateral: 1,
        totals: { steps: 1, seconds: 10, restarts: 0 },
      });
      const lines: string[] = [];
      await replay({ tracePath: inlineFixture(trace), sleep: async () => {}, out: (l) => lines.push(l) });
      const text = lines.join("\n");
      expect(text).toContain("fail");
      expect(text).toContain("0.5");
      expect(text).toContain("overclaim");
    });
  });
});

// Write a synthetic trace to a temp file and return its path. Kept local to the
// test so the fixture is self-contained and schema-valid.
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";

function inlineFixture(jsonl: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ghost-exam-replay-test-"));
  const file = path.join(dir, "trace.jsonl");
  writeFileSync(file, jsonl, "utf8");
  return file;
}
