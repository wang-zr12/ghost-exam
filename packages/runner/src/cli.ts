#!/usr/bin/env node
// The ghost-exam CLI (R1). This build dispatches the vertical-slice subcommands
// `pilot` and `replay`; `run`, `index` and `verify-lock` are added in later
// sections. The CLI is the single catch site for RunnerError: it prints the
// message to stderr and prints a stack only when DEBUG=1 (R1.6, R20.3).

import path from "node:path";
import { fileURLToPath } from "node:url";
import { RunnerError, isRunnerError } from "./util/errors.js";
import { parseArgs } from "./argv.js";
import { pilot } from "./commands/pilot.js";
import { replay } from "./commands/replay.js";
import { run } from "./commands/run.js";
import { runIndex } from "./commands/index.js";
import { verifyLock } from "./commands/verify-lock.js";
import { lockTask } from "./commands/lock-task.js";

const HARNESS_VALUES = ["claude-code", "codex", "kiro", "api", "fake"] as const;
type HarnessValue = (typeof HARNESS_VALUES)[number];

function repoRoot(): string {
  // dist/cli.js -> dist -> runner -> packages -> repo root; the same relative
  // shape holds from src/cli.ts under tsx.
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "..");
}

const TOP_HELP = `ghost-exam - drive, replay, aggregate and verify exam attempts

Usage:
  ghost-exam <subcommand> [options]

Subcommands:
  pilot        Run a task pre-freeze (no lock), writing to runs/pilot/
  replay       Print a recorded trace's frames to the terminal
  run          Run a frozen task batch (refuses unfrozen or drifted tasks)
  verify-lock  Check every frozen task still matches its recorded hashes
  lock-task    Freeze one task: write its lock entry from the current bytes
  index        Build runs/index.json from committed runs (excludes pilots)

Run 'ghost-exam <subcommand> --help' for subcommand options.`;

const PILOT_HELP = `ghost-exam pilot - run a task pre-freeze (no lock)

Options:
  --harness <name>   one of claude-code, codex, kiro, api, fake   (required)
  --model <id>       the model id to request                      (required)
  --tasks <list>     comma-separated task ids, or 'all'           (required)
  --runs <N>         attempts per task                             (required)
  --concurrency <K>  per-harness simultaneous attempts            (default 2)

Pilot attempts write Trace and Receipt under runs/pilot/ and never count in
results. Use --harness fake for the offline pilot.`;

const REPLAY_HELP = `ghost-exam replay - print a trace's frames to the terminal

Usage:
  ghost-exam replay <trace-path> [--speed <factor>]

Options:
  --speed <factor>   scale the inter-frame delay (default 1)`;

const RUN_HELP = `ghost-exam run - run a frozen task batch

Options:
  --harness <name>   one of claude-code, codex, kiro, api, fake   (required)
  --model <id>       the model id to request                      (required)
  --tasks <list>     comma-separated task ids, or 'all'           (required)
  --runs <N>         completed attempts to reach per task          (required)
  --concurrency <K>  per-harness simultaneous attempts            (default 2)

run refuses any task that is not frozen in exam/v1.0.lock.json with matching
hashes, before launching a single attempt for it. Completed attempts (valid
Trace + Receipt) are skipped; only the shortfall is launched. Attempts write
under runs/<candidate>/<task>/.`;

const VERIFY_LOCK_HELP = `ghost-exam verify-lock - check frozen tasks still match their hashes

Usage:
  ghost-exam verify-lock

Recomputes the task-file and disk-image SHA-256 for every lock entry and
compares to the recorded values. Exits 0 when all match, non-zero when any
task drifted (naming the task and which hash differs).`;

const INDEX_HELP = `ghost-exam index - build runs/index.json from committed runs

Usage:
  ghost-exam index

Reads every committed attempt under runs/ from git HEAD, excluding runs/pilot/,
pairs each Trace with its Receipt, and writes the generated runs/index.json by
atomic replacement. Pre-action infrastructure errors (zero-step error traces and
receipt-only attempts) are counted and published, never counted as failures.
The file is deterministic for a given HEAD except its generatedAt timestamp.`;

const LOCK_TASK_HELP = `ghost-exam lock-task - freeze one task from its current bytes

Options:
  --task <id>    the task id to freeze                            (required)
  --force        replace an existing lock entry for this task     (optional)

Writes the task's lock entry (task-file and disk-image SHA-256) into
exam/v1.0.lock.json, computed from the current task YAML and the reproducible
B: disk bytes, preserving every other entry. Refuses to overwrite an existing
entry unless --force is given. This is the deliberate freeze step; run it only
after the freeze is approved.`;

export async function main(argv: readonly string[]): Promise<number> {
  const [sub, ...rest] = argv;

  if (sub === undefined || sub === "--help" || sub === "-h") {
    process.stdout.write(TOP_HELP + "\n");
    return 0;
  }

  switch (sub) {
    case "pilot":
      return runPilot(rest);
    case "replay":
      return runReplay(rest);
    case "run":
      return runRun(rest);
    case "verify-lock":
      return runVerifyLock(rest);
    case "lock-task":
      return runLockTask(rest);
    case "index":
      return runIndexCommand(rest);
    default:
      throw new RunnerError(
        `unknown subcommand "${sub}"; expected one of pilot, replay, run, verify-lock, lock-task, index`,
      );
  }
}

async function runPilot(rest: readonly string[]): Promise<number> {
  if (hasHelp(rest)) {
    process.stdout.write(PILOT_HELP + "\n");
    return 0;
  }
  const args = parseArgs(rest);
  const harness = requireOneOf(args.flags.get("harness"), HARNESS_VALUES, "harness");
  const model = requireFlag(args.flags.get("model"), "model");
  const tasks = parseTasks(requireFlag(args.flags.get("tasks"), "tasks"));
  const runs = parsePositiveInt(requireFlag(args.flags.get("runs"), "runs"), "runs");
  const concurrency = args.flags.has("concurrency")
    ? parsePositiveInt(args.flags.get("concurrency")!, "concurrency")
    : 2;

  const results = await pilot({
    harness: harness as HarnessValue,
    model,
    tasks,
    runs,
    concurrency,
    repoRoot: repoRoot(),
    claudeCliPath: process.env.GHOST_EXAM_CLAUDE_CLI,
    claudeVersion: process.env.GHOST_EXAM_CLAUDE_VERSION,
    codexCliPath: process.env.GHOST_EXAM_CODEX_CLI,
    codexVersion: process.env.GHOST_EXAM_CODEX_VERSION,
    kiroCliPath: process.env.GHOST_EXAM_KIRO_CLI,
    kiroVersion: process.env.GHOST_EXAM_KIRO_VERSION,
  });

  for (const r of results) {
    process.stdout.write(
      `pilot ${r.taskId} ${r.runId}: outcome=${r.trace?.end.outcome ?? "?"} ` +
        `audited=${r.receipt.toolAudit.audited} disqualified=${r.receipt.disqualified}\n`,
    );
    process.stdout.write(`  trace:   ${r.paths.tracePath}\n`);
    process.stdout.write(`  receipt: ${r.paths.receiptPath}\n`);
  }
  return 0;
}

async function runRun(rest: readonly string[]): Promise<number> {
  if (hasHelp(rest)) {
    process.stdout.write(RUN_HELP + "\n");
    return 0;
  }
  const args = parseArgs(rest);
  const harness = requireOneOf(args.flags.get("harness"), HARNESS_VALUES, "harness");
  const model = requireFlag(args.flags.get("model"), "model");
  const tasks = parseTasks(requireFlag(args.flags.get("tasks"), "tasks"));
  const runs = parsePositiveInt(requireFlag(args.flags.get("runs"), "runs"), "runs");
  const concurrency = args.flags.has("concurrency")
    ? parsePositiveInt(args.flags.get("concurrency")!, "concurrency")
    : 2;

  const report = await run({
    harness: harness as HarnessValue,
    model,
    tasks,
    runs,
    concurrency,
    repoRoot: repoRoot(),
    claudeCliPath: process.env.GHOST_EXAM_CLAUDE_CLI,
    claudeVersion: process.env.GHOST_EXAM_CLAUDE_VERSION,
    codexCliPath: process.env.GHOST_EXAM_CODEX_CLI,
    codexVersion: process.env.GHOST_EXAM_CODEX_VERSION,
    kiroCliPath: process.env.GHOST_EXAM_KIRO_CLI,
    kiroVersion: process.env.GHOST_EXAM_KIRO_VERSION,
  });

  for (const t of report.perTask) {
    process.stdout.write(
      `run ${t.taskId}: ${t.alreadyComplete} already complete, ${t.launched} launched\n`,
    );
  }
  for (const r of report.results) {
    process.stdout.write(
      `  ${r.taskId} ${r.runId}: outcome=${r.trace?.end.outcome ?? "?"} ` +
        `disqualified=${r.receipt.disqualified}\n`,
    );
  }
  return 0;
}

async function runVerifyLock(rest: readonly string[]): Promise<number> {
  if (hasHelp(rest)) {
    process.stdout.write(VERIFY_LOCK_HELP + "\n");
    return 0;
  }
  const root = repoRoot();
  const result = verifyLock({
    repoRoot: root,
    examDir: path.join(root, "exam", "v1"),
  });
  return result.exitCode;
}

async function runLockTask(rest: readonly string[]): Promise<number> {
  if (hasHelp(rest)) {
    process.stdout.write(LOCK_TASK_HELP + "\n");
    return 0;
  }
  const args = parseArgs(rest, ["force"]);
  const taskId = requireFlag(args.flags.get("task"), "task");
  const force = args.bools.has("force");
  const root = repoRoot();
  lockTask({
    repoRoot: root,
    examDir: path.join(root, "exam", "v1"),
    taskId,
    force,
  });
  return 0;
}

async function runIndexCommand(rest: readonly string[]): Promise<number> {
  if (hasHelp(rest)) {
    process.stdout.write(INDEX_HELP + "\n");
    return 0;
  }
  const report = runIndex({ repoRoot: repoRoot() });
  process.stdout.write(`index written to ${report.indexPath}\n`);
  process.stdout.write(
    `  ${report.rows} task rows, ${report.candidateRows} candidate rows, ` +
      `${report.attempts} attempts\n`,
  );
  process.stdout.write(
    `  infra errors: ${report.traceInfraErrors} trace, ` +
      `${report.receiptOnlyInfraErrors} receipt-only (excluded from rates)\n`,
  );
  for (const s of report.skipped) {
    process.stdout.write(
      `  skipped ${s.candidateDir}/${s.taskDir}/${s.runId}: ${s.reason}\n`,
    );
  }
  return 0;
}

async function runReplay(rest: readonly string[]): Promise<number> {
  if (hasHelp(rest)) {
    process.stdout.write(REPLAY_HELP + "\n");
    return 0;
  }
  const args = parseArgs(rest);
  const tracePath = args.positionals[0];
  if (tracePath === undefined) {
    throw new RunnerError("replay needs a trace path: ghost-exam replay <trace-path>");
  }
  const speed = args.flags.has("speed")
    ? parsePositiveNumber(args.flags.get("speed")!, "speed")
    : 1;
  await replay({ tracePath, speed });
  return 0;
}

// --- flag helpers ----------------------------------------------------------

function hasHelp(rest: readonly string[]): boolean {
  return rest.includes("--help") || rest.includes("-h");
}

function requireFlag(value: string | undefined, name: string): string {
  if (value === undefined || value.length === 0) {
    throw new RunnerError(`missing required flag --${name}`);
  }
  return value;
}

function requireOneOf<T extends readonly string[]>(
  value: string | undefined,
  allowed: T,
  name: string,
): T[number] {
  const v = requireFlag(value, name);
  if (!allowed.includes(v)) {
    throw new RunnerError(
      `--${name} must be one of ${allowed.join(", ")}; got "${v}"`,
    );
  }
  return v;
}

function parseTasks(value: string): string[] {
  if (value === "all") {
    // The caller expands "all" against the known task set; for pilot the
    // offline slice treats "all" as t1 only (the hero task).
    return ["t1"];
  }
  const ids = value.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
  if (ids.length === 0) {
    throw new RunnerError("--tasks must list at least one task id, or be 'all'");
  }
  return ids;
}

function parsePositiveInt(value: string, name: string): number {
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n <= 0) {
    throw new RunnerError(`--${name} must be a positive integer, got "${value}"`);
  }
  return n;
}

function parsePositiveNumber(value: string, name: string): number {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n <= 0) {
    throw new RunnerError(`--${name} must be a positive number, got "${value}"`);
  }
  return n;
}

// --- entrypoint ------------------------------------------------------------

function printError(err: unknown): void {
  const debug = process.env.DEBUG === "1";
  if (isRunnerError(err)) {
    process.stderr.write(`ghost-exam: ${err.message}\n`);
    if (debug && err instanceof Error && err.stack) {
      process.stderr.write(err.stack + "\n");
    }
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`ghost-exam: unexpected error: ${message}\n`);
  if (debug && err instanceof Error && err.stack) {
    process.stderr.write(err.stack + "\n");
  }
}

// Run as a binary when invoked directly (the bin entry). Importers call main().
const invokedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      printError(err);
      process.exitCode = 1;
    });
}
