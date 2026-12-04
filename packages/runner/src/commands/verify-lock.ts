// `verify-lock` (R16): recompute both hashes for every lock entry and compare
// to the recorded values. All match -> exit 0, "lock verified" (R16.2). Any
// mismatch -> exit non-zero, reporting each mismatched task and which hash
// (task vs disk) differs (R16.3).
//
// The hashes come from the current task YAML and the current reproducible disk
// bytes (freeze/examDisk.ts), never from a recorded attempt. `verify-lock` only
// reads; it never writes the lock.

import {
  computeHashes,
  hashMismatches,
  readLock,
  LOCK_FILE_NAME,
  type ComputedHashes,
} from "../freeze/lock.js";
import type { ExamDiskPaths } from "../freeze/examDisk.js";
import type { LockFileT } from "../contracts.js";

export interface VerifyLockOptions {
  readonly repoRoot: string;
  readonly examDir: string;
  // Seams for tests: supply the lock and the hasher directly so verify-lock's
  // logic is checked on private fixtures without real runtime binaries.
  readonly lock?: LockFileT | null;
  readonly hasher?: (taskId: string) => ComputedHashes;
  // Output sink (defaults to process.stdout.write).
  readonly write?: (line: string) => void;
}

export interface VerifyLockResult {
  readonly exitCode: number;
  readonly verified: boolean;
  readonly mismatches: ReadonlyArray<{
    readonly taskId: string;
    readonly differing: ReadonlyArray<"task" | "disk">;
  }>;
}

export function verifyLock(options: VerifyLockOptions): VerifyLockResult {
  const write = options.write ?? ((line: string) => void process.stdout.write(line + "\n"));
  const paths: ExamDiskPaths = {
    repoRoot: options.repoRoot,
    examDir: options.examDir,
  };
  const hasher = options.hasher ?? ((taskId: string) => computeHashes(paths, taskId));
  const lock = options.lock !== undefined ? options.lock : readLock(options.repoRoot);

  if (lock === null || lock.tasks.length === 0) {
    write(`lock verified: ${LOCK_FILE_NAME} holds no frozen tasks yet`);
    return { exitCode: 0, verified: true, mismatches: [] };
  }

  const mismatches: Array<{
    taskId: string;
    differing: Array<"task" | "disk">;
  }> = [];

  for (const entry of lock.tasks) {
    const differing = hashMismatches(entry, hasher(entry.taskId));
    if (differing.length > 0) {
      mismatches.push({ taskId: entry.taskId, differing });
    }
  }

  if (mismatches.length === 0) {
    write(`lock verified: ${lock.tasks.length} task(s) match ${LOCK_FILE_NAME}`);
    return { exitCode: 0, verified: true, mismatches: [] };
  }

  write(`lock verification FAILED: ${mismatches.length} task(s) drifted from ${LOCK_FILE_NAME}`);
  for (const m of mismatches) {
    const which = m.differing
      .map((d) => (d === "task" ? "task file" : "disk image"))
      .join(" and ");
    write(`  ${m.taskId}: ${which} hash differs`);
  }
  return { exitCode: 1, verified: false, mismatches };
}
