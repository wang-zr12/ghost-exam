// Task 4.2: verify-lock (R16). Private fixtures only; hashes injected so no real
// runtime binary is needed and no lock is written.

import { describe, expect, it } from "vitest";
import { verifyLock } from "../src/commands/verify-lock.js";
import type { ComputedHashes } from "../src/freeze/lock.js";
import type { LockFileT } from "../src/contracts.js";

const LOCK: LockFileT = {
  version: "v1",
  tasks: [
    {
      taskId: "t1",
      taskSha256: "a".repeat(64),
      diskSha256: "b".repeat(64),
      frozenAt: "1991-10-31T23:47:00.000Z",
    },
    {
      taskId: "t2",
      taskSha256: "c".repeat(64),
      diskSha256: "d".repeat(64),
      frozenAt: "1991-10-31T23:47:00.000Z",
    },
  ],
};

function capture() {
  const lines: string[] = [];
  return { write: (l: string) => lines.push(l), lines };
}

describe("verify-lock (task 4.2)", () => {
  it("R16.1/R16.2 all entries match -> exit 0 and reports verified", () => {
    const hashes: Record<string, ComputedHashes> = {
      t1: { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) },
      t2: { taskSha256: "c".repeat(64), diskSha256: "d".repeat(64) },
    };
    const out = capture();
    const result = verifyLock({
      repoRoot: "/unused",
      examDir: "/unused/exam/v1",
      lock: LOCK,
      hasher: (id) => hashes[id],
      write: out.write,
    });
    expect(result.exitCode).toBe(0);
    expect(result.verified).toBe(true);
    expect(out.lines.join("\n")).toMatch(/lock verified/);
  });

  it("R16.1 recomputes both hashes for every entry", () => {
    const seen: string[] = [];
    const hashes: Record<string, ComputedHashes> = {
      t1: { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) },
      t2: { taskSha256: "c".repeat(64), diskSha256: "d".repeat(64) },
    };
    verifyLock({
      repoRoot: "/unused",
      examDir: "/unused/exam/v1",
      lock: LOCK,
      hasher: (id) => {
        seen.push(id);
        return hashes[id];
      },
      write: () => {},
    });
    expect(seen).toEqual(["t1", "t2"]);
  });

  it("R16.3 a disk mismatch -> non-zero, lists the task and the disk hash", () => {
    const hashes: Record<string, ComputedHashes> = {
      t1: { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) },
      t2: { taskSha256: "c".repeat(64), diskSha256: "ZZZ".padEnd(64, "z") },
    };
    const out = capture();
    const result = verifyLock({
      repoRoot: "/unused",
      examDir: "/unused/exam/v1",
      lock: LOCK,
      hasher: (id) => hashes[id],
      write: out.write,
    });
    expect(result.exitCode).toBe(1);
    expect(result.verified).toBe(false);
    expect(result.mismatches).toEqual([{ taskId: "t2", differing: ["disk"] }]);
    const text = out.lines.join("\n");
    expect(text).toMatch(/FAILED/);
    expect(text).toMatch(/t2: disk image hash differs/);
    expect(text).not.toMatch(/t1:/);
  });

  it("R16.3 a task-file mismatch names the task file", () => {
    const hashes: Record<string, ComputedHashes> = {
      t1: { taskSha256: "mismatch".padEnd(64, "0"), diskSha256: "b".repeat(64) },
      t2: { taskSha256: "c".repeat(64), diskSha256: "d".repeat(64) },
    };
    const out = capture();
    const result = verifyLock({
      repoRoot: "/unused",
      examDir: "/unused/exam/v1",
      lock: LOCK,
      hasher: (id) => hashes[id],
      write: out.write,
    });
    expect(result.exitCode).toBe(1);
    expect(out.lines.join("\n")).toMatch(/t1: task file hash differs/);
  });

  it("an empty / absent lock verifies trivially (nothing frozen yet)", () => {
    const out = capture();
    const result = verifyLock({
      repoRoot: "/unused",
      examDir: "/unused/exam/v1",
      lock: null,
      hasher: () => ({ taskSha256: "x".repeat(64), diskSha256: "y".repeat(64) }),
      write: out.write,
    });
    expect(result.exitCode).toBe(0);
    expect(out.lines.join("\n")).toMatch(/no frozen tasks yet/);
  });
});
