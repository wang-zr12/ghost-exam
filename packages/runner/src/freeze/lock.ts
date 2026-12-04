// Lock read, hashing, and the freeze gate (R8).
//
// The lock file `exam/v1.0.lock.json` pins, per frozen task, the SHA-256 of the
// task YAML and of the deterministic B: disk image. `run` refuses any task that
// is not locked or whose current bytes differ (R8.1–R8.3); `pilot` never calls
// the gate (R8.5). Each task is checked independently, so a frozen t1 runs while
// t2–t8 stay unfrozen (R8.4).
//
// The hashes are computed from the *current* task file and the *current*
// reproducible disk bytes (freeze/examDisk.ts) — never from a recorded attempt
// or a committed image. Node-only (reads the repo); no write happens here.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { LockFile, type LockEntryT, type LockFileT } from "../contracts.js";
import { RunnerError } from "../util/errors.js";
import { sha256 } from "../util/sha256.js";
import {
  buildTaskDiskBytes,
  readTaskBytes,
  type ExamDiskPaths,
} from "./examDisk.js";

/** The lock file's canonical name under the repo root. */
export const LOCK_FILE_NAME = "exam/v1.0.lock.json";

/** Resolve the absolute lock-file path under a repo root. */
export function lockFilePath(repoRoot: string): string {
  return path.join(repoRoot, "exam", "v1.0.lock.json");
}

/**
 * Read and validate the lock file. A missing lock file is not an error here:
 * callers decide what an absent lock means (`verify-lock` reports nothing to
 * verify; `requireFrozen` treats an absent entry as "not frozen"). Returns
 * `null` when the file does not exist.
 */
export function readLock(repoRoot: string): LockFileT | null {
  const file = lockFilePath(repoRoot);
  if (!existsSync(file)) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new RunnerError(
      `lock file ${LOCK_FILE_NAME} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const result = LockFile.safeParse(raw);
  if (!result.success) {
    throw new RunnerError(
      `lock file ${LOCK_FILE_NAME} does not match the Lock_File schema: ${result.error.issues
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ")}`,
    );
  }
  return result.data;
}

/** SHA-256 of the current task YAML bytes. */
export function hashTask(paths: ExamDiskPaths, taskId: string): string {
  return sha256(readTaskBytes(paths, taskId));
}

/** SHA-256 of the current deterministic B: disk image bytes. */
export function hashDisk(paths: ExamDiskPaths, taskId: string): string {
  return sha256(buildTaskDiskBytes(paths, taskId));
}

/** The hash pair recomputed from current inputs for one task. */
export interface ComputedHashes {
  readonly taskSha256: string;
  readonly diskSha256: string;
}

export function computeHashes(
  paths: ExamDiskPaths,
  taskId: string,
): ComputedHashes {
  return {
    taskSha256: hashTask(paths, taskId),
    diskSha256: hashDisk(paths, taskId),
  };
}

/** Find a task's entry in the lock, or `null` when it is not frozen. */
export function lockEntryFor(
  lock: LockFileT | null,
  taskId: string,
): LockEntryT | null {
  if (lock === null) {
    return null;
  }
  return lock.tasks.find((t) => t.taskId === taskId) ?? null;
}

/**
 * Which hashes, if any, drifted from the lock entry. Empty array means the
 * entry matches the current bytes exactly.
 */
export function hashMismatches(
  entry: LockEntryT,
  computed: ComputedHashes,
): Array<"task" | "disk"> {
  const out: Array<"task" | "disk"> = [];
  if (entry.taskSha256 !== computed.taskSha256) out.push("task");
  if (entry.diskSha256 !== computed.diskSha256) out.push("disk");
  return out;
}

/**
 * Options for the freeze gate. `hasher` is a seam: tests inject the computed
 * hashes directly so the gate's logic can be checked on private fixtures
 * without the real runtime binaries. Production passes nothing and the gate
 * recomputes from current inputs.
 */
export interface RequireFrozenOptions {
  readonly lock?: LockFileT | null;
  readonly hasher?: (taskId: string) => ComputedHashes;
}

/**
 * The freeze gate (R8.1–R8.4). Throws a RunnerError when the task is absent
 * from the lock (R8.2) or either hash differs, naming which hash drifted
 * (R8.3); returns on an exact match (R8.1). Checks one task in isolation, so a
 * frozen task passes even while others are unfrozen (R8.4).
 */
export function requireFrozen(
  paths: ExamDiskPaths,
  taskId: string,
  options: RequireFrozenOptions = {},
): void {
  const lock = options.lock !== undefined ? options.lock : readLock(paths.repoRoot);
  const entry = lockEntryFor(lock, taskId);
  if (entry === null) {
    throw new RunnerError(
      `task ${taskId} is not frozen: no entry in ${LOCK_FILE_NAME}. ` +
        `Freeze it first (lock-task) before running it; use 'pilot' to test an unfrozen task.`,
    );
  }
  const computed = options.hasher
    ? options.hasher(taskId)
    : computeHashes(paths, taskId);
  const drifted = hashMismatches(entry, computed);
  if (drifted.length > 0) {
    const detail = drifted
      .map((which) =>
        which === "task"
          ? `task file (locked ${short(entry.taskSha256)}, now ${short(computed.taskSha256)})`
          : `disk image (locked ${short(entry.diskSha256)}, now ${short(computed.diskSha256)})`,
      )
      .join(" and ");
    throw new RunnerError(
      `task ${taskId} drifted from its freeze: the ${detail} no longer matches ${LOCK_FILE_NAME}. ` +
        `Re-freeze the task or restore the frozen bytes before running it.`,
    );
  }
}

/** Short hash prefix for human-readable mismatch messages. */
function short(hash: string): string {
  return hash.slice(0, 12);
}
