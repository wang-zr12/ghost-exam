// Resolve a task id to its file inside the exam directory.
//
// Task ids are stable (`t1` … `t8`) and a file name is the id plus a slug, for
// example `t3-discontinued.yaml` (see the structure steering). The old loader
// hard-coded `t1-receiving.yaml` and otherwise tried `<id>.yaml`, which could
// never find a differently slugged or `.yml` file such as `t2-price.yml`. This
// module scans the exam directory once and maps a sanitized id to its unique
// file deterministically, so adding a frozen task needs no code change here.
//
// Node-only (it reads the exam directory). Named exports only. English
// throughout (R13.4).

import { readdirSync, statSync } from "node:fs";
import { resolve, extname, basename } from "node:path";

/** Accepted task-file extensions, lower-case, in preference order. */
const TASK_EXTENSIONS = [".yaml", ".yml"] as const;

/** A task id is the letter `t` followed by one or more digits, nothing else. */
const TASK_ID = /^t\d+$/;

/**
 * Normalize and validate a task id. Trims surrounding whitespace and lower-cases
 * it, then checks it is `t` followed by digits with no path separator or other
 * character. Rejects anything else with an actionable error, so an id can never
 * smuggle a directory traversal into the resolved path.
 */
export function sanitizeTaskId(id: string): string {
  const trimmed = id.trim().toLowerCase();
  if (!TASK_ID.test(trimmed)) {
    throw new Error(
      `invalid task id ${JSON.stringify(id)}: a task id is the letter 't' followed by digits (for example 't1').`,
    );
  }
  return trimmed;
}

/**
 * Resolve the absolute path of the task file for `rawId` in `examDir`.
 *
 * A file matches the id when its lower-cased name, with the extension removed,
 * equals the id or begins with `<id>-` (the id-plus-slug form), and its
 * extension is one of {@link TASK_EXTENSIONS}. Matching uses the exact id token,
 * so `t1` never matches `t10`.
 *
 * Deterministic: candidates are sorted by name before selection, so the result
 * never depends on the order the filesystem returned entries. Throws an
 * actionable error when no file matches or when more than one does.
 */
export function resolveTaskFile(examDir: string, rawId: string): string {
  const id = sanitizeTaskId(rawId);

  let entries: string[];
  try {
    entries = readdirSync(examDir);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`could not read the exam directory ${JSON.stringify(examDir)}: ${reason}`);
  }

  const matches = entries
    .filter((name) => isTaskFileFor(examDir, name, id))
    .sort();

  if (matches.length === 0) {
    throw new Error(
      `no task file for id ${JSON.stringify(id)} in ${JSON.stringify(examDir)}. ` +
        `Expected a file named '${id}.yaml' or '${id}-<slug>.yaml'.`,
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `more than one task file matches id ${JSON.stringify(id)} in ${JSON.stringify(examDir)}: ` +
        `${matches.join(", ")}. Keep exactly one file per task id.`,
    );
  }

  return resolve(examDir, matches[0] as string);
}

/** Does `name` in `examDir` name the task file for `id`? */
function isTaskFileFor(examDir: string, name: string, id: string): boolean {
  const ext = extname(name).toLowerCase();
  if (!TASK_EXTENSIONS.includes(ext as (typeof TASK_EXTENSIONS)[number])) return false;

  // Must be a regular file, not a directory that happens to end in `.yaml`.
  try {
    if (!statSync(resolve(examDir, name)).isFile()) return false;
  } catch {
    return false;
  }

  const stem = basename(name, extname(name)).toLowerCase();
  return stem === id || stem.startsWith(`${id}-`);
}
