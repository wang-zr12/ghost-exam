// Task 3.3: resumable batches (R11). Uses the Fake_Harness through runAttempt to
// seed schema-valid completed attempts, then asserts the resume planner skips
// them and plans exactly the shortfall. Private temp runs/ only.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runAttempt } from "../src/attempt/runAttempt.js";
import { createFakeHarness } from "../src/harness/fake.js";
import { emptyPriceTable } from "../src/receipt/priceTable.js";
import { newRunId } from "../src/batch/runId.js";
import { planResume, completedRunIds, isCompleted } from "../src/batch/resume.js";
import { serverCandidateDir } from "../src/attempt/serverTrace.js";

let root: string;
const LABEL = "fake/fake-model (pilot)";

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "ge-resume-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

async function seedCompleted(runsRoot: string, taskId: string): Promise<string> {
  const runId = newRunId();
  await runAttempt({
    harness: createFakeHarness(),
    runId,
    taskId,
    requestedModel: "fake-model",
    candidate: {
      kind: "other",
      harness: "api-loop",
      harnessVersion: "fake-1",
      model: "fake-model",
      label: LABEL,
    },
    examDir: path.join(root, "exam", "v1"),
    runsRoot,
    rawRoot: path.join(root, "runs-raw"),
    priceTable: emptyPriceTable(),
  });
  return runId;
}

describe("resumable batches (task 3.3)", () => {
  it("R11.2 a Trace without a valid Receipt is NOT completed", async () => {
    const runsRoot = path.join(root, "runs");
    const dir = serverCandidateDir(runsRoot, LABEL, "t1");
    // Seed a real completed attempt, then drop a bare .jsonl with no receipt.
    await seedCompleted(runsRoot, "t1");
    const orphan = newRunId();
    mkdirSync(dir, { recursive: true });
    // Copy a valid trace's bytes but omit the receipt.
    const completed = completedRunIds(dir);
    const goodTrace = path.join(dir, `${completed[0]}.jsonl`);
    const fs = await import("node:fs");
    writeFileSync(path.join(dir, `${orphan}.jsonl`), fs.readFileSync(goodTrace));
    // The orphan trace exists but has no receipt -> not completed.
    expect(isCompleted(dir, orphan)).toBe(false);
    expect(completedRunIds(dir)).not.toContain(orphan);
  });

  it("R11.2 a Receipt that fails validation does not mark the run completed", async () => {
    const runsRoot = path.join(root, "runs");
    const dir = serverCandidateDir(runsRoot, LABEL, "t1");
    await seedCompleted(runsRoot, "t1");
    const completed = completedRunIds(dir);
    const runId = completed[0];
    // Corrupt the receipt so it no longer validates.
    writeFileSync(path.join(dir, `${runId}.receipt.json`), '{"garbage":true}');
    expect(isCompleted(dir, runId)).toBe(false);
  });

  it("R11.1/R11.3 with M valid attempts and runs=N, plans max(0, N-M) new", async () => {
    const runsRoot = path.join(root, "runs");
    await seedCompleted(runsRoot, "t1");
    await seedCompleted(runsRoot, "t1"); // M = 2

    const planUnder = planResume({
      runsRoot,
      candidateLabel: LABEL,
      taskId: "t1",
      targetRuns: 3,
    });
    expect(planUnder.completed.length).toBe(2);
    expect(planUnder.toLaunch).toBe(1); // 3 - 2

    const planMet = planResume({
      runsRoot,
      candidateLabel: LABEL,
      taskId: "t1",
      targetRuns: 2,
    });
    expect(planMet.toLaunch).toBe(0); // already at target

    const planOver = planResume({
      runsRoot,
      candidateLabel: LABEL,
      taskId: "t1",
      targetRuns: 1,
    });
    expect(planOver.toLaunch).toBe(0); // max(0, 1-2) == 0, never negative
  });

  it("R11.1 an empty Candidate_Dir plans the full N", () => {
    const runsRoot = path.join(root, "runs");
    const plan = planResume({
      runsRoot,
      candidateLabel: LABEL,
      taskId: "t1",
      targetRuns: 3,
    });
    expect(plan.completed).toEqual([]);
    expect(plan.toLaunch).toBe(3);
  });
});
