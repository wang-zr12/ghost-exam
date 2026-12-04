// Task 4.3: `run` (frozen-only batch). Fake harness + temp lock; no real
// harness. The freeze gate is driven through an injected hasher so these run on
// private fixtures with no runtime binaries, and no real freeze is performed.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../src/commands/run.js";
import { createFakeHarness } from "../src/harness/fake.js";
import { emptyPriceTable } from "../src/receipt/priceTable.js";
import { runAttempt } from "../src/attempt/runAttempt.js";
import type { LockFileT } from "../src/contracts.js";
import type { ComputedHashes } from "../src/freeze/lock.js";
import type { RunOneArgs } from "../src/commands/run.js";
import { isRunnerError } from "../src/util/errors.js";

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "ge-run-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const T1_HASHES: ComputedHashes = { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) };

const LOCK: LockFileT = {
  version: "v1",
  tasks: [
    {
      taskId: "t1",
      taskSha256: T1_HASHES.taskSha256,
      diskSha256: T1_HASHES.diskSha256,
      frozenAt: "1991-10-31T23:47:00.000Z",
    },
  ],
};

// A hasher that returns the frozen t1 hashes and arbitrary (non-matching)
// hashes for any other task.
const hasher = (taskId: string): ComputedHashes =>
  taskId === "t1" ? T1_HASHES : { taskSha256: "x".repeat(64), diskSha256: "y".repeat(64) };

// Records each attempt driven, so we can assert the scheduler was/wasn't
// invoked for a task.
function recordingRunner() {
  const launched: string[] = [];
  const runOne = (args: RunOneArgs) => {
    launched.push(args.taskId);
    // Still produce a real Trace+Receipt via the fake pipeline so resume on a
    // follow-up run would see them.
    return runAttempt({
      harness: args.harness,
      runId: args.runId,
      taskId: args.taskId,
      requestedModel: args.model,
      candidate: {
        kind: "other",
        harness: "api-loop",
        harnessVersion: args.harness.version,
        model: args.model,
        label: `fake/${args.model}`,
      },
      examDir: args.examDir,
      runsRoot: args.runsRoot,
      rawRoot: args.rawRoot,
      priceTable: args.priceTable,
    });
  };
  return { launched, runOne };
}

describe("run (task 4.3)", () => {
  it("R8.2 an unfrozen target is refused with no attempt launched", async () => {
    const rec = recordingRunner();
    let thrown: unknown;
    try {
      await run({
        harness: "fake",
        model: "fake-model",
        tasks: ["t2"], // never frozen
        runs: 1,
        concurrency: 2,
        repoRoot: root,
        freezeOptions: { lock: LOCK, hasher },
        runOne: rec.runOne,
      });
    } catch (e) {
      thrown = e;
    }
    expect(isRunnerError(thrown)).toBe(true);
    expect((thrown as Error).message).toMatch(/t2 is not frozen/);
    expect(rec.launched).toEqual([]); // scheduler never ran for t2
  });

  it("R8.3 a drifted target is refused naming the mismatch, no attempt launched", async () => {
    const rec = recordingRunner();
    const driftedHasher = (taskId: string): ComputedHashes =>
      taskId === "t1"
        ? { taskSha256: "a".repeat(64), diskSha256: "WRONG".padEnd(64, "0") }
        : hasher(taskId);
    let thrown: unknown;
    try {
      await run({
        harness: "fake",
        model: "fake-model",
        tasks: ["t1"],
        runs: 1,
        concurrency: 2,
        repoRoot: root,
        freezeOptions: { lock: LOCK, hasher: driftedHasher },
        runOne: rec.runOne,
      });
    } catch (e) {
      thrown = e;
    }
    expect(isRunnerError(thrown)).toBe(true);
    expect((thrown as Error).message).toMatch(/drifted/);
    expect((thrown as Error).message).toMatch(/disk image/);
    expect(rec.launched).toEqual([]);
  });

  it("R8.2/R8.3 one unfrozen target among frozen ones aborts the whole run before any launch", async () => {
    const rec = recordingRunner();
    await expect(
      run({
        harness: "fake",
        model: "fake-model",
        tasks: ["t1", "t2"], // t1 frozen, t2 not
        runs: 1,
        concurrency: 2,
        repoRoot: root,
        freezeOptions: { lock: LOCK, hasher },
        runOne: rec.runOne,
      }),
    ).rejects.toThrow(/t2 is not frozen/);
    // The gate runs for every target before any attempt, so nothing launched.
    expect(rec.launched).toEqual([]);
  });

  it("R8.1/R8.4/R12.1 a frozen target plans attempts through resume and launches them", async () => {
    const rec = recordingRunner();
    const report = await run({
      harness: "fake",
      model: "fake-model",
      tasks: ["t1"],
      runs: 2,
      concurrency: 2,
      repoRoot: root,
      freezeOptions: { lock: LOCK, hasher },
      runOne: rec.runOne,
    });
    expect(rec.launched).toEqual(["t1", "t1"]);
    expect(report.perTask).toEqual([{ taskId: "t1", alreadyComplete: 0, launched: 2 }]);
    expect(report.results).toHaveLength(2);
    // Every attempt produced a Trace and a Receipt.
    for (const r of report.results) {
      expect(r.trace).not.toBeNull();
      expect(r.receipt).toBeDefined();
    }
  });

  it("R11 a second run resumes: only the shortfall is launched", async () => {
    const first = recordingRunner();
    await run({
      harness: "fake",
      model: "fake-model",
      tasks: ["t1"],
      runs: 2,
      concurrency: 2,
      repoRoot: root,
      freezeOptions: { lock: LOCK, hasher },
      runOne: first.runOne,
    });
    // Second run to 3: 2 already complete, only 1 new attempt.
    const second = recordingRunner();
    const report = await run({
      harness: "fake",
      model: "fake-model",
      tasks: ["t1"],
      runs: 3,
      concurrency: 2,
      repoRoot: root,
      freezeOptions: { lock: LOCK, hasher },
      runOne: second.runOne,
    });
    expect(report.perTask).toEqual([{ taskId: "t1", alreadyComplete: 2, launched: 1 }]);
    expect(second.launched).toEqual(["t1"]);
  });

  it("uses the resolved harness version in the candidate (not 'unknown')", async () => {
    // Drive run with the default runner but a custom harness via runOne that
    // echoes the candidate's harness version.
    const report = await run({
      harness: "fake",
      model: "fake-model",
      tasks: ["t1"],
      runs: 1,
      concurrency: 1,
      repoRoot: root,
      freezeOptions: { lock: LOCK, hasher },
      runOne: (args) =>
        runAttempt({
          harness: args.harness,
          runId: args.runId,
          taskId: args.taskId,
          requestedModel: args.model,
          candidate: {
            kind: "other",
            harness: "api-loop",
            harnessVersion: args.harness.version,
            model: args.model,
            label: `fake/${args.model}`,
          },
          examDir: args.examDir,
          runsRoot: args.runsRoot,
          rawRoot: args.rawRoot,
          priceTable: args.priceTable,
        }),
    });
    const version = createFakeHarness().version;
    expect(report.results[0].trace?.header.candidate.harnessVersion).toBe(version);
    expect(version).not.toBe("unknown");
  });
});

// Keep emptyPriceTable referenced for type-check parity with other suites.
void emptyPriceTable;
