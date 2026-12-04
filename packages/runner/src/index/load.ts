// Load committed attempts for the index aggregate (R13.1).
//
// The index reflects the COMMITTED evidence, not the working tree: a half-copied
// or locally staged attempt must never change a published number. So the loader
// reads bytes from git HEAD. It lists the tracked files under `runs/`, excludes
// the `runs/pilot/` subtree (R9.3), pairs each `<runId>.jsonl` Trace with its
// sibling `<runId>.receipt.json` Receipt, and validates both against their
// contracts schemas.
//
// Three outcomes besides a counted pair are reported, never invented:
//   - a receipt that validates but has no Trace, AND whose exitStatus is a
//     FAILED exit (a status word other than "ok", or a nonzero code), is a
//     receipt-only pre-action infrastructure error (the examinee died before
//     its first action, so the server never opened a Trace). It is attributed
//     to a candidate label resolved from a complete trace in its directory, or
//     grouped by that directory, and published. A receipt-only attempt whose
//     exit SUCCEEDED ("ok" or 0) is not proof of a pre-action failure, so it is
//     skipped (`receipt-only-success`) rather than published as infra.
//   - a Trace or Receipt that fails to parse or validate is skipped as invalid,
//     and a paired Trace whose recorded identity disagrees with its path is
//     skipped as `identity-mismatch`.
//   - a Trace with no Receipt is skipped as unpaired.
//
// This module does I/O and is Node-only; the aggregation it feeds is pure.
// `runs/` is read-only here — the loader never writes or deletes under it
// (R20.5).

import { execFileSync } from "node:child_process";

import { Receipt, decodeTrace, type ReceiptT } from "../contracts.js";
import { validateHumanBaseline } from "./humanBaseline.js";
import { RunnerError } from "../util/errors.js";
import type {
  AttemptRecord,
  ReceiptOnlyInfra,
  SkippedAttempt,
} from "./types.js";

// The directory name excluded from every aggregate (R9.3).
export const PILOT_DIR = "pilot";
// The runs root, relative to the repo root, as tracked by git.
export const RUNS_DIR = "runs";

// A reader of committed bytes. `list` returns every tracked path under `runs/`
// (POSIX-separated, as git reports them); `read` returns the bytes of one such
// path at HEAD, or null when the path is not tracked at HEAD. The default
// implementation shells out to git; tests inject a map so no real repo is
// needed.
export interface CommittedReader {
  list(directory?: string): readonly string[];
  read(trackedPath: string): string | null;
}

export interface LoadAttemptsOptions {
  // Absolute path to the repo root (where git runs).
  readonly repoRoot: string;
  // Injectable committed-bytes reader. Defaults to a git-backed reader rooted
  // at `repoRoot`.
  readonly reader?: CommittedReader;
}

// An attempt counts as loadable only when BOTH its Trace and its Receipt exist
// and validate (mirrors the "completed" rule, R11.2). Everything else is
// reported, never aggregated.
export interface LoadResult {
  readonly attempts: AttemptRecord[];
  // Receipt-only pre-action infrastructure errors, grouped by directory.
  readonly receiptOnlyInfra: ReceiptOnlyInfra[];
  // Run ids whose Trace or Receipt was invalid, or whose Trace had no Receipt.
  readonly skipped: SkippedAttempt[];
}

export function loadAttempts(options: LoadAttemptsOptions): LoadResult {
  const reader = options.reader ?? gitCommittedReader(options.repoRoot);

  const tracked = reader
    .list()
    .filter((p) => isUnderRuns(p) && !isPilot(p))
    .filter((p) => p.endsWith(".jsonl") || p.endsWith(".receipt.json"));

  // Group tracked files by run id within their directory so a receipt without a
  // trace and a trace without a receipt are both visible.
  const byRun = new Map<string, { tracePath?: string; receiptPath?: string }>();
  for (const p of tracked) {
    const parsed = parseRunPath(p);
    if (parsed === null) {
      continue;
    }
    const key = `${parsed.dir}\u0000${parsed.runId}`;
    const entry = byRun.get(key) ?? {};
    if (parsed.kind === "trace") {
      entry.tracePath = p;
    } else {
      entry.receiptPath = p;
    }
    byRun.set(key, entry);
  }

  const humanFiles = new Map<string, number>();
  for (const file of tracked) {
    if (!file.startsWith("runs/human-") || !file.endsWith(".jsonl")) continue;
    const directory = file.slice(0, file.lastIndexOf("/"));
    humanFiles.set(directory, (humanFiles.get(directory) ?? 0) + 1);
  }
  const attempts: AttemptRecord[] = [];
  const receiptOnlyInfra: ReceiptOnlyInfra[] = [];
  const skipped: SkippedAttempt[] = [];

  // Pending receipt-only infra errors, deferred until every paired attempt has
  // been read, so each can be attributed to a candidate label resolved from a
  // complete, identity-valid trace in the same directory (R12.5). The directory
  // (candidateDir+taskDir) is the key; the receipt's own "<harness>/<model>" is
  // the stable fallback if no such trace exists.
  interface PendingReceiptOnly {
    readonly receipt: ReceiptT;
    readonly candidateDir: string;
    readonly taskDir: string;
  }
  const pendingReceiptOnly: PendingReceiptOnly[] = [];
  // dir key -> candidate label from a paired, identity-valid trace in that dir.
  const dirLabel = new Map<string, string>();

  // Stable iteration order so the loader's reporting (and the aggregate it
  // feeds) is deterministic regardless of git's listing order.
  const keys = [...byRun.keys()].sort();
  for (const key of keys) {
    const { tracePath, receiptPath } = byRun.get(key)!;
    const anyPath = tracePath ?? receiptPath!;
    const { candidateDir, taskDir, runId } = splitRunPath(anyPath);

    const trace = tracePath ? tryDecodeTrace(reader, tracePath) : undefined;
    const receipt = receiptPath ? tryReadReceipt(reader, receiptPath) : undefined;

    if (tracePath && trace === null) {
      skipped.push({ runId, candidateDir, taskDir, reason: "invalid-trace" });
      continue;
    }
    if (receiptPath && receipt === null) {
      skipped.push({ runId, candidateDir, taskDir, reason: "invalid-receipt" });
      continue;
    }

    if (candidateDir.startsWith("human-") || trace?.header.candidate.kind === "human") {
      const directory = `runs/${candidateDir}/${taskDir}`;
      try {
        if (!trace || receiptPath || tracePath !== `${directory}/${runId}.jsonl` ||
            humanFiles.get(directory) !== 1) throw Error("Expected one browser download");
        validateHumanBaseline(reader, trace, candidateDir, taskDir, runId);
        attempts.push({ trace, receipt: null });
      } catch {
        skipped.push({ runId, candidateDir, taskDir, reason: "invalid-human-baseline" });
      }
      continue;
    }

    if (trace && receipt) {
      // A paired trace must sit where its own recorded identity says it does. A
      // mismatch means the file was misplaced or mislabeled; counting it would
      // attribute an attempt to the wrong candidate or task, so skip it.
      if (!traceMatchesPath(trace, { candidateDir, taskDir, runId })) {
        skipped.push({ runId, candidateDir, taskDir, reason: "identity-mismatch" });
        continue;
      }
      dirLabel.set(dirKey(candidateDir, taskDir), trace.header.candidate.label);
      attempts.push({ trace, receipt });
      continue;
    }
    if (!trace && receipt) {
      // Receipt-only. A success exit ("ok" or 0) is not proof of a pre-action
      // infrastructure failure: the trace is missing for an unexplained reason,
      // so skip it rather than publish it as an infra error. Only a failed exit
      // (any non-success status word or nonzero code) is counted as a pre-action
      // infrastructure error, grouped by directory.
      if (isSuccessExit(receipt.exitStatus)) {
        skipped.push({ runId, candidateDir, taskDir, reason: "receipt-only-success" });
        continue;
      }
      pendingReceiptOnly.push({ receipt, candidateDir, taskDir });
      continue;
    }
    // Trace with no receipt: skipped as unpaired, never counted.
    skipped.push({ runId, candidateDir, taskDir, reason: "trace-without-receipt" });
  }

  // Attribute each receipt-only infra error to the candidate label resolved
  // from a complete, identity-valid trace in the same directory, if any;
  // otherwise leave it undefined so the aggregate falls back to the directory
  // via the receipt's own "<harness>/<model>".
  for (const p of pendingReceiptOnly) {
    const label = dirLabel.get(dirKey(p.candidateDir, p.taskDir));
    receiptOnlyInfra.push({
      receipt: p.receipt,
      candidateDir: p.candidateDir,
      taskDir: p.taskDir,
      ...(label !== undefined ? { candidateLabel: label } : {}),
    });
  }

  return { attempts, receiptOnlyInfra, skipped };
}

// The grouping key for receipt-only attribution: the candidate+task directory.
function dirKey(candidateDir: string, taskDir: string): string {
  return `${candidateDir}\u0000${taskDir}`;
}

// A paired trace is only counted where its own identity agrees with the file's
// position under runs/: the recorded runId must be the file's basename, the
// recorded taskId must be the task directory, and the recorded harness must be
// the leading segment of the candidate directory (candidate dirs are named from
// the harness, e.g. "claude-code-haiku" for harness "claude-code"). This stays
// loose on the model/alias tail while catching a trace dropped into an unrelated
// candidate's or task's directory.
function traceMatchesPath(
  trace: AttemptRecord["trace"],
  file: { candidateDir: string; taskDir: string; runId: string },
): boolean {
  const header = trace.header;
  if (header.runId !== file.runId) {
    return false;
  }
  if (header.taskId !== file.taskDir) {
    return false;
  }
  const harness = header.candidate.harness;
  return file.candidateDir === harness || file.candidateDir.startsWith(`${harness}-`);
}

// A success exit status: the "ok" word or the numeric code 0. Any other status
// word ("error", "timeout", "killed") or nonzero code is a failed exit.
function isSuccessExit(exitStatus: ReceiptT["exitStatus"]): boolean {
  return exitStatus === "ok" || exitStatus === 0;
}

// --- path parsing ----------------------------------------------------------

function isUnderRuns(p: string): boolean {
  return p === RUNS_DIR || p.startsWith(`${RUNS_DIR}/`);
}

function isPilot(p: string): boolean {
  return p.startsWith(`${RUNS_DIR}/${PILOT_DIR}/`);
}

interface ParsedRunPath {
  readonly dir: string;
  readonly runId: string;
  readonly kind: "trace" | "receipt";
}

function parseRunPath(p: string): ParsedRunPath | null {
  const slash = p.lastIndexOf("/");
  const dir = slash === -1 ? "" : p.slice(0, slash);
  const base = slash === -1 ? p : p.slice(slash + 1);
  if (base.endsWith(".receipt.json")) {
    return { dir, runId: base.slice(0, -".receipt.json".length), kind: "receipt" };
  }
  if (base.endsWith(".jsonl")) {
    return { dir, runId: base.slice(0, -".jsonl".length), kind: "trace" };
  }
  return null;
}

// Split a tracked runs path into its candidate directory, task directory and
// run id. A path shorter than runs/<candidate>/<task>/<file> yields "" for the
// missing segments so the report still has a stable shape.
function splitRunPath(p: string): {
  candidateDir: string;
  taskDir: string;
  runId: string;
} {
  const parts = p.split("/");
  // parts[0] === "runs"
  const candidateDir = parts[1] ?? "";
  const taskDir = parts[2] ?? "";
  const base = parts[parts.length - 1] ?? "";
  const runId = base.endsWith(".receipt.json")
    ? base.slice(0, -".receipt.json".length)
    : base.replace(/\.jsonl$/, "");
  return { candidateDir, taskDir, runId };
}

// --- validation -------------------------------------------------------------

function tryDecodeTrace(
  reader: CommittedReader,
  tracePath: string,
): AttemptRecord["trace"] | null {
  const text = reader.read(tracePath);
  if (text === null) {
    return null;
  }
  try {
    return decodeTrace(text);
  } catch {
    return null;
  }
}

function tryReadReceipt(
  reader: CommittedReader,
  receiptPath: string,
): ReceiptT | null {
  const text = reader.read(receiptPath);
  if (text === null) {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const result = Receipt.safeParse(json);
  return result.success ? result.data : null;
}

// --- git-backed committed reader -------------------------------------------

// Read committed bytes from git HEAD. `list` enumerates the runs subtree from
// the HEAD commit itself (`git ls-tree`), not the index: `git ls-files` reports
// the staged index, which hides a committed file that is staged for deletion
// and so would silently drop a published attempt. Listing the tree guarantees
// every file committed at HEAD is seen regardless of the working tree or index
// state. `read` is one `git show HEAD:<path>` per file. Both run with the repo
// root as cwd. A git failure is turned into an actionable RunnerError.
export function gitCommittedReader(repoRoot: string): CommittedReader {
  return {
    list(directory = RUNS_DIR): readonly string[] {
      // -r recurses into subtrees, --name-only prints paths, -z NUL-delimits
      // them so a path with any unusual byte is still parsed unambiguously.
      const out = git(repoRoot, [
        "ls-tree",
        "-r",
        "-z",
        "--name-only",
        "HEAD",
        "--",
        directory,
      ]);
      return out.split("\u0000").filter((s) => s.length > 0);
    },
    read(trackedPath: string): string | null {
      try {
        return git(repoRoot, ["show", `HEAD:${trackedPath}`]);
      } catch {
        // Not present at HEAD (e.g. staged-only), treated as "no committed bytes".
        return null;
      }
    },
  };
}

function git(repoRoot: string, args: readonly string[]): string {
  try {
    return execFileSync("git", [...args], {
      cwd: repoRoot,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new RunnerError(
      `failed to read committed runs with git (${args.join(" ")}): ${reason}`,
    );
  }
}
