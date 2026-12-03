import { z } from "zod";

// One frozen task's entry in the lock file (R8.2). Every field is required:
// both SHA-256 hashes pin the task file and its built disk image, so `run` can
// refuse a task whose bytes no longer match what was frozen.
export const LockEntry = z.object({
  taskId: z.string(),
  taskSha256: z.string(),
  diskSha256: z.string(),
  // ISO 8601 datetime the task was frozen.
  frozenAt: z.string().datetime(),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type LockEntry = z.infer<typeof LockEntry>;

// The exam lock file (R8.1): a version string and the list of frozen task
// entries. `exam/v1.0.lock.json` is generated at freeze time and written once;
// it is never hand-edited. Tasks freeze one at a time (t1 first), so the list
// grows entry by entry until every task is locked.
export const LockFile = z.object({
  version: z.string(),
  tasks: z.array(LockEntry),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type LockFile = z.infer<typeof LockFile>;
