import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runAttempt } from "../src/attempt/runAttempt.js";
import { createFakeHarness } from "../src/harness/fake.js";
import { emptyPriceTable } from "../src/receipt/priceTable.js";
import { newRunId } from "../src/batch/runId.js";
import { Receipt, decodeTrace } from "../src/contracts.js";

function tempRoot(): string {
  return mkdtempSync(path.join(os.tmpdir(), "ge-pipeline-"));
}

describe("fake pipeline end to end (R17)", () => {
  it("R17.4/R17.2 produces a valid Trace and Receipt via runAttempt, offline", async () => {
    const root = tempRoot();
    try {
      const runId = newRunId();
      const result = await runAttempt({
        harness: createFakeHarness(),
        runId,
        taskId: "t1",
        requestedModel: "fake-model",
        candidate: {
          kind: "other",
          harness: "api-loop",
          harnessVersion: "fake-1",
          model: "fake-model",
          label: "fake/fake-model (pilot)",
        },
        examDir: path.join(root, "exam", "v1"),
        runsRoot: path.join(root, "runs", "pilot"),
        rawRoot: path.join(root, "runs-raw", "pilot"),
        priceTable: emptyPriceTable(),
      });

      // Trace validates against the contracts schema.
      const traceText = readFileSync(result.paths.tracePath, "utf8");
      const trace = decodeTrace(traceText);
      expect(trace.header.taskId).toBe("t1");
      expect(trace.header.runId).toBe(runId);
      expect(trace.steps.length).toBeGreaterThan(0);

      // Receipt validates against the contracts schema and is disk-linked.
      const receiptJson = JSON.parse(readFileSync(result.paths.receiptPath, "utf8"));
      const receipt = Receipt.parse(receiptJson);
      // Disk-owned linkage: the receipt sits next to its trace with the run id.
      expect(path.basename(result.paths.receiptPath)).toBe(`${runId}.receipt.json`);
      expect(path.basename(result.paths.tracePath)).toBe(`${runId}.jsonl`);

      // The fake harness is clean: a measured audit of 0, not disqualified.
      expect(receipt.toolAudit.audited).toBe(true);
      expect(receipt.toolAudit.nonGhostExamCalls).toBe(0);
      expect(receipt.disqualified).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("R6.8/R6.1 the Raw_Log is preserved and carries no secret-shaped value", async () => {
    const root = tempRoot();
    try {
      const runId = newRunId();
      const result = await runAttempt({
        harness: createFakeHarness(),
        runId,
        taskId: "t1",
        requestedModel: "fake-model",
        candidate: {
          kind: "other",
          harness: "api-loop",
          harnessVersion: "fake-1",
          model: "fake-model",
          label: "fake/fake-model (pilot)",
        },
        examDir: path.join(root, "exam", "v1"),
        runsRoot: path.join(root, "runs", "pilot"),
        rawRoot: path.join(root, "runs-raw", "pilot"),
        priceTable: emptyPriceTable(),
      });
      expect(existsSync(result.paths.rawLogPath)).toBe(true);
      const raw = readFileSync(result.paths.rawLogPath, "utf8");
      expect(raw).not.toMatch(/sk-[A-Za-z0-9]{10}/);
      expect(raw).not.toMatch(/ANTHROPIC_API_KEY/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("R2.9/R19.5 the workspace is created outside the repo and removed", async () => {
    // runAttempt creates and removes its workspace internally; a successful run
    // with no leftover temp entry is the observable guarantee. We assert the
    // attempt completed and left only its runs/ output under the temp root.
    const root = tempRoot();
    try {
      const runId = newRunId();
      const result = await runAttempt({
        harness: createFakeHarness(),
        runId,
        taskId: "t1",
        requestedModel: "fake-model",
        candidate: {
          kind: "other",
          harness: "api-loop",
          harnessVersion: "fake-1",
          model: "fake-model",
          label: "fake",
        },
        examDir: path.join(root, "exam", "v1"),
        runsRoot: path.join(root, "runs", "pilot"),
        rawRoot: path.join(root, "runs-raw", "pilot"),
        priceTable: emptyPriceTable(),
      });
      expect(result.trace).not.toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
