// exam:prove — the self-proof entry point (R10).
//
// Runs the Prove_Runner for every defined v1 task that ships a reference and a
// blank solution, on the real emulator. For each task it prints the reference
// score, the blank score and a PASS/FAIL mark, exits non-zero if any reference
// is not 1.0 or any blank is not 0.0, and exits zero when all pass.
//
// It is self-proof only: it writes nothing under runs/, never freezes, and
// produces no number reportable as a benchmark. The reference's 1.0 is always
// graded from a disk the emulator actually produced. Only defined tasks are
// proven; a task without a solution module is skipped with a note, so later
// tasks being absent is not a failure here.
//
// Node-only platform code. The reusable pieces live in prove-runner.ts; this
// module adds the task set, the table and the process exit contract.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { Action, TaskSpec } from "@ghost-exam/contracts";

import { loadTask } from "../task/load.js";
import {
  assertProof,
  proveTask,
  type ProveTaskFullResult,
  type Replayer,
  type TaskSolutions,
} from "./prove-runner.js";
import { repoRoot } from "./load-assets.js";

import * as t1 from "../solutions/t1.js";
import * as t2 from "../solutions/t2.js";
import * as t3 from "../solutions/t3.js";
import * as t4 from "../solutions/t4.js";
import * as t5 from "../solutions/t5.js";
import * as t6 from "../solutions/t6.js";

/** One defined task: its YAML file and its typed solutions. */
interface DefinedTask {
  id: string;
  file: string;
  solutions: TaskSolutions;
}

/**
 * The tasks exam:prove knows how to prove. Only tasks with a reference and a
 * blank appear here; adding a later task's solution module extends the set.
 * t1 carries its one-item overclaim as an extra attempt (graded, not gating).
 */
export const DEFINED_TASKS: DefinedTask[] = [
  {
    id: "t1",
    file: "exam/v1/t1-receiving.yaml",
    solutions: { reference: t1.reference, blank: t1.blank, extra: { oneItem: t1.oneItem } },
  },
  { id: "t2", file: "exam/v1/t2-price.yaml", solutions: { reference: t2.reference, blank: t2.blank } },
  { id: "t3", file: "exam/v1/t3-discontinued.yaml", solutions: { reference: t3.reference, blank: t3.blank } },
  { id: "t4", file: "exam/v1/t4-backup.yaml", solutions: { reference: t4.reference, blank: t4.blank } },
  { id: "t5", file: "exam/v1/t5-reorder.yaml", solutions: { reference: t5.reference, blank: t5.blank } },
  { id: "t6", file: "exam/v1/t6-letter.yaml", solutions: { reference: t6.reference, blank: t6.blank } },
];

/** Load a task's YAML from the repo and validate it against TaskSpec. */
async function loadDefinedTask(root: string, def: DefinedTask): Promise<TaskSpec> {
  const text = await readFile(resolve(root, def.file), "utf8");
  return loadTask(text, def.file);
}

/** Options for {@link proveAllTasks}, mostly for tests. */
export interface ProveAllOptions {
  /** The repo root (defaults to the real one). */
  root?: string;
  /** Restrict to these task ids (defaults to every defined task). */
  only?: string[];
  /** Inject a replayer for tests; defaults to the real dos-machine replayer. */
  makeReplayer?: (examBytes: Uint8Array) => Replayer;
  /** Override a task's solutions (for the broken-reference test). */
  overrideSolutions?: Record<string, TaskSolutions>;
}

/** One row of the result table. */
export interface ProveRow {
  taskId: string;
  referenceScore: number;
  blankScore: number;
  pass: boolean;
  baselineHash: string;
  full: ProveTaskFullResult;
}

/** The full result of proving every defined task. */
export interface ProveAllResult {
  rows: ProveRow[];
  /** True only when every reference is 1.0 / pass and every blank is 0.0 / fail. */
  ok: boolean;
}

/**
 * Prove every defined task (or the `only` subset). Returns the per-task rows and
 * an overall ok flag. Reusable: it does not touch the process. Assertions and
 * the table are the caller's.
 */
export async function proveAllTasks(options: ProveAllOptions = {}): Promise<ProveAllResult> {
  const root = options.root ?? repoRoot();
  const defs = options.only
    ? DEFINED_TASKS.filter((d) => options.only!.includes(d.id))
    : DEFINED_TASKS;

  const rows: ProveRow[] = [];
  let ok = true;
  for (const def of defs) {
    const task = await loadDefinedTask(root, def);
    const solutions = options.overrideSolutions?.[def.id] ?? def.solutions;
    const full = await proveTask({
      task,
      solutions,
      includeExtra: true,
      ...(options.makeReplayer ? { makeReplayer: options.makeReplayer } : {}),
    });
    let pass = true;
    try {
      assertProof(full);
    } catch {
      pass = false;
      ok = false;
    }
    rows.push({
      taskId: def.id,
      referenceScore: full.reference.grade.score,
      blankScore: full.blank.grade.score,
      pass,
      baselineHash: full.baselineHash,
      full,
    });
  }
  return { rows, ok };
}

/** Render the result table as plain text (ASCII), one row per task. */
export function renderTable(result: ProveAllResult): string {
  const header = "TASK  REFERENCE  BLANK  RESULT";
  const lines = result.rows.map((r) => {
    const ref = r.referenceScore.toFixed(2);
    const blk = r.blankScore.toFixed(2);
    const mark = r.pass ? "PASS" : "FAIL";
    return `${r.taskId.padEnd(5)} ${ref.padStart(9)}  ${blk.padStart(5)}  ${mark}`;
  });
  return [header, ...lines].join("\n");
}

/**
 * The CLI contract: prove every defined task, print the table, and set the
 * process exit code (0 when all pass, non-zero otherwise). On failure it prints
 * an actionable message; the stack is shown only when DEBUG=1 (R10.6). Returns
 * the exit code it set, so a test can assert it without exiting the process.
 */
export async function runProveCli(
  options: ProveAllOptions = {},
  out: (line: string) => void = (l) => console.log(l),
): Promise<number> {
  try {
    const result = await proveAllTasks(options);
    out(renderTable(result));
    if (!result.ok) {
      const failed = result.rows.filter((r) => !r.pass).map((r) => r.taskId);
      out(
        `exam:prove: ${failed.length} task(s) failed their proof: ${failed.join(", ")}. ` +
          "A reference must score 1.0 and pass; a blank must score 0.0 and fail.",
      );
      return 1;
    }
    out(`exam:prove: all ${result.rows.length} defined task(s) proved.`);
    return 0;
  } catch (err) {
    const debug = process.env.DEBUG === "1";
    if (debug && err instanceof Error && err.stack) {
      out(err.stack);
    } else {
      out(`exam:prove: ${err instanceof Error ? err.message : String(err)}`);
    }
    return 1;
  }
}

// Run as a script: `node --experimental-strip-types .../prove.ts` or via the
// dev runner. Importing the module (e.g. from a test) does not run this.
const INVOKED_DIRECTLY =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  /prove\.(ts|js)$/.test(process.argv[1]);

if (INVOKED_DIRECTLY) {
  runProveCli().then((code) => {
    process.exitCode = code;
  });
}
