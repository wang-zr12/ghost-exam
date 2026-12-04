// The operator freeze command: creates/updates one task's lock entry from its
// actual bytes, preserving existing entries, refusing accidental re-freeze.
// Private fixtures only; hashes injected, writes captured — no real freeze, and
// the real exam/v1.0.lock.json is never touched.

import { describe, expect, it } from "vitest";
import { lockTask } from "../src/commands/lock-task.js";
import type { ComputedHashes } from "../src/freeze/lock.js";
import type { LockFileT } from "../src/contracts.js";
import { isRunnerError } from "../src/util/errors.js";

const T1: ComputedHashes = { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) };
const T2: ComputedHashes = { taskSha256: "c".repeat(64), diskSha256: "d".repeat(64) };

function harness(current: LockFileT | null) {
  let persisted: LockFileT | null = null;
  const lines: string[] = [];
  const common = {
    repoRoot: "/unused",
    examDir: "/unused/exam/v1",
    frozenAt: "1991-10-31T23:47:00.000Z",
    lock: current,
    hasher: (id: string) => (id === "t1" ? T1 : T2),
    write: (l: string) => lines.push(l),
    persist: (l: LockFileT) => {
      persisted = l;
    },
  };
  return { common, get persisted() { return persisted; }, lines };
}

describe("lock-task operator freeze command", () => {
  it("creates a lock entry from the actual current hashes", () => {
    const h = harness(null);
    const result = lockTask({ ...h.common, taskId: "t1" });
    expect(result.created).toBe(true);
    expect(result.entry).toEqual({
      taskId: "t1",
      taskSha256: T1.taskSha256,
      diskSha256: T1.diskSha256,
      frozenAt: "1991-10-31T23:47:00.000Z",
    });
    expect(h.persisted?.tasks).toHaveLength(1);
  });

  it("preserves existing entries when freezing a new task", () => {
    const existing: LockFileT = {
      version: "v1.0",
      tasks: [
        {
          taskId: "t1",
          taskSha256: T1.taskSha256,
          diskSha256: T1.diskSha256,
          frozenAt: "1991-10-31T23:47:00.000Z",
        },
      ],
    };
    const h = harness(existing);
    const result = lockTask({ ...h.common, taskId: "t2" });
    expect(result.created).toBe(true);
    const ids = h.persisted!.tasks.map((t) => t.taskId);
    expect(ids).toEqual(["t1", "t2"]); // t1 preserved, sorted
    // t1's recorded hashes are untouched.
    const t1 = h.persisted!.tasks.find((t) => t.taskId === "t1")!;
    expect(t1.taskSha256).toBe(T1.taskSha256);
  });

  it("refuses to re-freeze an existing task without --force", () => {
    const existing: LockFileT = {
      version: "v1.0",
      tasks: [
        {
          taskId: "t1",
          taskSha256: "old".padEnd(64, "0"),
          diskSha256: "old".padEnd(64, "1"),
          frozenAt: "1991-10-31T23:47:00.000Z",
        },
      ],
    };
    const h = harness(existing);
    let thrown: unknown;
    try {
      lockTask({ ...h.common, taskId: "t1" });
    } catch (e) {
      thrown = e;
    }
    expect(isRunnerError(thrown)).toBe(true);
    expect((thrown as Error).message).toMatch(/--force/);
    expect(h.persisted).toBeNull(); // nothing written
  });

  it("replaces an existing entry with --force, preserving the rest", () => {
    const existing: LockFileT = {
      version: "v1.0",
      tasks: [
        {
          taskId: "t1",
          taskSha256: "old".padEnd(64, "0"),
          diskSha256: "old".padEnd(64, "1"),
          frozenAt: "1990-01-01T00:00:00.000Z",
        },
        {
          taskId: "t2",
          taskSha256: T2.taskSha256,
          diskSha256: T2.diskSha256,
          frozenAt: "1991-10-31T23:47:00.000Z",
        },
      ],
    };
    const h = harness(existing);
    const result = lockTask({ ...h.common, taskId: "t1", force: true });
    expect(result.created).toBe(false);
    const t1 = h.persisted!.tasks.find((t) => t.taskId === "t1")!;
    expect(t1.taskSha256).toBe(T1.taskSha256); // refreshed to current bytes
    expect(h.persisted!.tasks.map((t) => t.taskId)).toEqual(["t1", "t2"]);
  });
});
