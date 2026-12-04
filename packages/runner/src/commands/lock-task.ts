// `lock-task` (R8.1 companion): the single operator command that CREATES a lock
// entry for one task from its actual current bytes, after the conductor has
// approved the freeze. It hashes the current task YAML and the current
// reproducible B: disk bytes (freeze/examDisk.ts) — never a recorded attempt —
// and writes/updates `exam/v1.0.lock.json`, PRESERVING every existing entry.
//
// This command performs no freeze on its own: it runs only when the operator
// invokes it, and it refuses to overwrite an existing entry unless `--force` is
// given, so re-freezing is always an explicit, deliberate act. It never runs in
// a test and never freezes the real t1 implicitly; the conductor calls it once
// t1 is approved.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  LockFile,
  type LockEntryT,
  type LockFileT,
} from "../contracts.js";
import {
  computeHashes,
  lockFilePath,
  readLock,
  LOCK_FILE_NAME,
  type ComputedHashes,
} from "../freeze/lock.js";
import type { ExamDiskPaths } from "../freeze/examDisk.js";
import { RunnerError } from "../util/errors.js";

export interface LockTaskOptions {
  readonly repoRoot: string;
  readonly examDir: string;
  readonly taskId: string;
  // The lock file version string when creating a fresh lock (default "v1.0").
  readonly lockVersion?: string;
  // Re-freeze an already-locked task in place. Off by default: a task is never
  // silently re-frozen.
  readonly force?: boolean;
  // The freeze timestamp (defaults to now), recorded as ISO 8601.
  readonly frozenAt?: string;
  // Seams for tests: inject the current lock and the hasher so the write logic
  // is exercised without real runtime binaries.
  readonly lock?: LockFileT | null;
  readonly hasher?: (taskId: string) => ComputedHashes;
  // Output sink and write seam (tests capture instead of touching disk).
  readonly write?: (line: string) => void;
  readonly persist?: (lock: LockFileT) => void;
}

export interface LockTaskResult {
  readonly lock: LockFileT;
  readonly entry: LockEntryT;
  readonly created: boolean; // true if a new entry, false if replaced
}

/**
 * Create or replace one task's lock entry from its actual current bytes,
 * preserving all other entries. Refuses an existing entry without `--force`.
 */
export function lockTask(options: LockTaskOptions): LockTaskResult {
  const write = options.write ?? ((l: string) => void process.stdout.write(l + "\n"));
  const paths: ExamDiskPaths = { repoRoot: options.repoRoot, examDir: options.examDir };
  const hasher = options.hasher ?? ((id: string) => computeHashes(paths, id));

  const current =
    options.lock !== undefined ? options.lock : readLock(options.repoRoot);
  const existing = current?.tasks.find((t) => t.taskId === options.taskId) ?? null;

  if (existing !== null && !options.force) {
    throw new RunnerError(
      `task ${options.taskId} already has a ${LOCK_FILE_NAME} entry; ` +
        `re-freezing is deliberate — pass --force to replace it.`,
    );
  }

  const computed = hasher(options.taskId);
  const entry: LockEntryT = {
    taskId: options.taskId,
    taskSha256: computed.taskSha256,
    diskSha256: computed.diskSha256,
    frozenAt: options.frozenAt ?? new Date().toISOString(),
  };

  // Preserve every existing entry; replace only this task's. Keep entries
  // sorted by task id so the generated lock is stable regardless of write order.
  const others = (current?.tasks ?? []).filter((t) => t.taskId !== options.taskId);
  const tasks = [...others, entry].sort((a, b) =>
    a.taskId < b.taskId ? -1 : a.taskId > b.taskId ? 1 : 0,
  );

  const lock: LockFileT = {
    version: current?.version ?? options.lockVersion ?? "v1.0",
    tasks,
  };

  // Validate the assembled lock before writing, so no malformed file lands.
  const parsed = LockFile.safeParse(lock);
  if (!parsed.success) {
    throw new RunnerError(
      `assembled lock is invalid: ${parsed.error.issues
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ")}`,
    );
  }

  const persist = options.persist ?? ((l: LockFileT) => persistLock(options.repoRoot, l));
  persist(parsed.data);

  const created = existing === null;
  write(
    `${created ? "froze" : "re-froze"} ${options.taskId} in ${LOCK_FILE_NAME}: ` +
      `task=${entry.taskSha256.slice(0, 12)} disk=${entry.diskSha256.slice(0, 12)} ` +
      `(${parsed.data.tasks.length} task(s) locked)`,
  );

  return { lock: parsed.data, entry, created };
}

function persistLock(repoRoot: string, lock: LockFileT): void {
  const file = lockFilePath(repoRoot);
  mkdirSync(path.dirname(file), { recursive: true });
  if (existsSync(file)) {
    // Appending a new frozen task updates the generated file in place; the file
    // is written whole (it is generated, never hand-merged).
  }
  writeFileSync(file, JSON.stringify(lock, null, 2) + "\n", "utf8");
}
