import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { encodeTrace, type Trace } from "@ghost-exam/contracts";
import { gitCommittedReader, loadAttempts } from "../src/index/load.js";
import { aggregate } from "../src/index/aggregate.js";
import { loadTask } from "@ghost-exam/exam";
import { buildAttempt } from "./helpers/attempts.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const release = gitCommittedReader(root);
const taskPath = "exam/v1/t1-receiving.yaml";
const task = loadTask(release.read(taskPath)!, taskPath);
const lock = JSON.parse(release.read("exam/v1.0.lock.json")!).tasks.find((x: {taskId: string}) => x.taskId === "t1");
const snapshot = release.list("exam/assets/snapshots").filter(f => f.endsWith(".json"))
  .map(f => JSON.parse(release.read(f)!)).find(s => s.examVersion === task.version && s.inputs.freshDisk === lock.diskSha256);

function fixture(): Trace {
  const { trace } = buildAttempt({ taskId: "t1", outcome: "fail", claimedComplete: false, zeroSteps: true });
  trace.header = {
    ...trace.header, runId: "HUMAN-LOCAL-T1-1796360000000", taskSha256: lock.taskSha256,
    examVersion: task.version, startedAt: lock.frozenAt, snapshotSha256: snapshot.stateSha256,
    candidate: { kind: "human", model: "human", harnessVersion: "1", harness: "browser", label: "Human · first-time DOS user" },
  };
  trace.end.checks = task.checks.map(c => ({ id: c.id, description: c.description, evidence: "", rule: "", pass: false }));
  trace.end.score = 0;
  trace.end.collateral = 0;
  trace.end.totals = { steps: 0, restarts: 0, seconds: 27 };
  return trace;
}

function load(traces: Trace[]) {
  const local = new Map(traces.map(t => [`runs/human-friend/t1/${t.header.runId}.jsonl`, encodeTrace(t)]));
  return loadAttempts({ repoRoot: root, reader: {
    list: dir => dir ? release.list(dir) : [...local.keys()],
    read: file => local.get(file) ?? release.read(file),
  } });
}

describe("committed browser baselines", () => {
  it("counts a validated browser download with time, no receipt and unreported cost and tokens", () => {
    const result = load([fixture()]);
    expect(result.skipped).toEqual([]);
    expect(result.attempts[0]?.receipt).toBeNull();
    const row = aggregate(result).candidates[0]!;
    expect(row).toMatchObject({ counted: 1, passedCount: 0, medianSeconds: 27, totalApiEquivalentUsd: null, disqualifiedCount: 0 });
    expect(Object.values(row.totalTokens)).toEqual([null, null, null, null]);
  });

  it("rejects a mislabeled participant, wrong snapshot, invalid start date or agent without a receipt", () => {
    for (const change of [
      (t: Trace) => { t.header.candidate.label = "YOU · human run"; },
      (t: Trace) => { t.header.snapshotSha256 = "a".repeat(64); },
      (t: Trace) => { t.header.startedAt = "invalid"; },
      (t: Trace) => { t.header.candidate.kind = "agent"; },
    ]) {
      const trace = fixture();
      change(trace);
      expect(load([trace]).attempts).toEqual([]);
    }
  });

  it("reports both files if a participant has two downloads for the same task", () => {
    const other = fixture();
    other.header.runId = "HUMAN-LOCAL-T1-1796360000001";
    const result = load([fixture(), other]);
    expect(result.attempts).toHaveLength(0);
    expect(result.skipped).toHaveLength(2);
  });
});
