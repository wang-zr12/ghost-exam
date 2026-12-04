// Task 4.1: lock read, hashing, and the freeze gate (R8).
//
// These tests use private temp fixtures only. The freeze gate's hashing is
// exercised through an injected hasher so no real runtime binary is needed and
// no real freeze is performed: exam/v1.0.lock.json stays absent until the
// conductor freezes t1. A separate case proves the real hasher is deterministic
// over the current repo inputs (task YAML + reproducible disk bytes), without
// writing any lock.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LockFile, type LockFileT } from "../src/contracts.js";
import {
  computeHashes,
  hashMismatches,
  lockEntryFor,
  readLock,
  requireFrozen,
  type ComputedHashes,
} from "../src/freeze/lock.js";
import type { ExamDiskPaths } from "../src/freeze/examDisk.js";
import { isRunnerError } from "../src/util/errors.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ge-freeze-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function paths(): ExamDiskPaths {
  return { repoRoot: dir, examDir: path.join(dir, "exam", "v1") };
}

function writeLock(lock: LockFileT): void {
  mkdirSync(path.join(dir, "exam"), { recursive: true });
  writeFileSync(path.join(dir, "exam", "v1.0.lock.json"), JSON.stringify(lock, null, 2));
}

const FROZEN_T1 = {
  version: "v1",
  tasks: [
    {
      taskId: "t1",
      taskSha256: "a".repeat(64),
      diskSha256: "b".repeat(64),
      frozenAt: "1991-10-31T23:47:00.000Z",
    },
  ],
} satisfies LockFileT;

// The injected hasher that matches the frozen t1 entry exactly.
const matchingHasher = (taskId: string): ComputedHashes => {
  expect(taskId).toBe("t1");
  return { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) };
};

describe("freeze gate (task 4.1)", () => {
  it("R8.1 matching task and disk hashes pass the gate", () => {
    writeLock(FROZEN_T1);
    expect(() =>
      requireFrozen(paths(), "t1", { hasher: matchingHasher }),
    ).not.toThrow();
  });

  it("R8.2 a task absent from the lock is refused with an actionable message", () => {
    writeLock({ version: "v1", tasks: [] });
    let thrown: unknown;
    try {
      requireFrozen(paths(), "t1", { hasher: matchingHasher });
    } catch (e) {
      thrown = e;
    }
    expect(isRunnerError(thrown)).toBe(true);
    expect((thrown as Error).message).toMatch(/t1 is not frozen/);
    expect((thrown as Error).message).toMatch(/pilot/);
  });

  it("R8.2 an absent lock file refuses the task (no entry, no attempt)", () => {
    // No lock written at all: requireFrozen reads it as null.
    expect(() =>
      requireFrozen(paths(), "t1", { hasher: matchingHasher }),
    ).toThrow(/t1 is not frozen/);
    expect(readLock(dir)).toBeNull();
  });

  it("R8.3 a drifted task hash is refused, naming the task-file mismatch", () => {
    writeLock(FROZEN_T1);
    const driftTask = (): ComputedHashes => ({
      taskSha256: "c".repeat(64),
      diskSha256: "b".repeat(64),
    });
    let thrown: unknown;
    try {
      requireFrozen(paths(), "t1", { hasher: driftTask });
    } catch (e) {
      thrown = e;
    }
    expect(isRunnerError(thrown)).toBe(true);
    expect((thrown as Error).message).toMatch(/drifted/);
    expect((thrown as Error).message).toMatch(/task file/);
    expect((thrown as Error).message).not.toMatch(/disk image/);
  });

  it("R8.3 a drifted disk hash is refused, naming the disk-image mismatch", () => {
    writeLock(FROZEN_T1);
    const driftDisk = (): ComputedHashes => ({
      taskSha256: "a".repeat(64),
      diskSha256: "d".repeat(64),
    });
    expect(() =>
      requireFrozen(paths(), "t1", { hasher: driftDisk }),
    ).toThrow(/disk image/);
  });

  it("R8.4 one frozen task passes while an unfrozen task is refused", () => {
    writeLock(FROZEN_T1); // only t1 frozen
    // t1 (frozen) proceeds...
    expect(() =>
      requireFrozen(paths(), "t1", { hasher: matchingHasher }),
    ).not.toThrow();
    // ...while t2 (never frozen) is refused independently.
    expect(() =>
      requireFrozen(paths(), "t2", {
        hasher: () => ({ taskSha256: "x".repeat(64), diskSha256: "y".repeat(64) }),
      }),
    ).toThrow(/not frozen/);
  });

  it("R8.5 pilot never calls the gate (documented: pilot does not import requireFrozen)", async () => {
    // The pilot command module must not reference the freeze gate at all.
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync(path.join(process.cwd(), "packages/runner/src/commands/pilot.ts"), "utf8"),
    );
    expect(src).not.toMatch(/requireFrozen|freeze\/lock/);
  });
});

describe("lock helpers (task 4.1)", () => {
  it("readLock validates against the Lock_File schema", () => {
    writeLock(FROZEN_T1);
    const lock = readLock(dir);
    expect(lock).not.toBeNull();
    expect(LockFile.safeParse(lock).success).toBe(true);
  });

  it("readLock throws an actionable error on malformed JSON", () => {
    mkdirSync(path.join(dir, "exam"), { recursive: true });
    writeFileSync(path.join(dir, "exam", "v1.0.lock.json"), "{ not json");
    expect(() => readLock(dir)).toThrow(/not valid JSON/);
  });

  it("lockEntryFor returns null for an unknown task and null lock", () => {
    expect(lockEntryFor(null, "t1")).toBeNull();
    expect(lockEntryFor(FROZEN_T1, "t9")).toBeNull();
    expect(lockEntryFor(FROZEN_T1, "t1")?.taskId).toBe("t1");
  });

  it("hashMismatches reports exactly the drifted hashes", () => {
    const entry = FROZEN_T1.tasks[0];
    expect(hashMismatches(entry, { taskSha256: "a".repeat(64), diskSha256: "b".repeat(64) })).toEqual([]);
    expect(hashMismatches(entry, { taskSha256: "z".repeat(64), diskSha256: "b".repeat(64) })).toEqual(["task"]);
    expect(hashMismatches(entry, { taskSha256: "a".repeat(64), diskSha256: "z".repeat(64) })).toEqual(["disk"]);
    expect(hashMismatches(entry, { taskSha256: "z".repeat(64), diskSha256: "z".repeat(64) })).toEqual(["task", "disk"]);
  });
});

describe("real disk hashing is deterministic (task 4.1)", () => {
  // Reads the current repo inputs (task YAML + reproducible B: bytes); it never
  // reads a recorded attempt and never writes a lock. Skipped automatically if
  // the runtime binaries are not present in this checkout.
  const repoRoot = path.resolve(process.cwd());
  const realPaths: ExamDiskPaths = {
    repoRoot,
    examDir: path.join(repoRoot, "exam", "v1"),
  };
  const haveBinaries = (() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const fs = require("node:fs");
      return fs.existsSync(path.join(repoRoot, "third_party", "bwbasic", "BWBASIC.EXE"));
    } catch {
      return false;
    }
  })();

  it.skipIf(!haveBinaries)(
    "computeHashes(t1) is stable across two calls from current inputs",
    () => {
      const a = computeHashes(realPaths, "t1");
      const b = computeHashes(realPaths, "t1");
      expect(a).toEqual(b);
      expect(a.taskSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(a.diskSha256).toMatch(/^[0-9a-f]{64}$/);
    },
  );
});
