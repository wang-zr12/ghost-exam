// The server-owned Trace file location.
//
// The MCP server is the sole Trace writer. It is handed a runs directory via
// GHOST_EXAM_RUNS_DIR and the candidate identity via GHOST_EXAM_CANDIDATE, and
// writes the Trace at the path its own `traceFilePath` helper computes:
//
//   traceFilePath(runsDir, candidateLabel, taskId, runId)
//     = <runsDir>/<sanitize(candidateLabel)>/<taskId>/<runId>.jsonl
//
// The runner must point GHOST_EXAM_RUNS_DIR at the bare runs root (not an
// already-nested per-candidate dir) and then read the Trace back from exactly
// this path, because the server owns the file name. Mirroring the server's
// sanitization here is the only way the runner can locate the file it must read
// and place the Receipt as its sibling. The runner never writes or edits the
// Trace itself (R6.7, R12.1, R20.5).
//
// This helper is kept byte-for-byte in step with the server's trace-writer
// `candidateSegment`. The sanitization rule, matching the MCP trace writer
// exactly: lower-case the label, collapse every run of characters that are not
// a lower-case ASCII letter or digit (regex /[^a-z0-9]+/g, applied after
// toLowerCase) to a single "-", and trim leading and trailing "-". An empty
// result (a label that sanitizes to nothing) falls back to "candidate" so a
// path is always produced.
//
// This is deliberately stricter than a "keep ._- and case" rule: dots,
// underscores and upper case are NOT preserved, so a model id like
// "gpt-6.2-astra" in a label folds its "." to "-" and matches the segment the
// server actually writes the Trace under. Keeping any of those would place the
// Receipt beside a Trace path that does not exist.

import path from "node:path";

// Sanitize a candidate label into a single path segment, matching the server's
// candidateSegment exactly: toLowerCase, then /[^a-z0-9]+/g -> "-", then trim
// edge hyphens, with a "candidate" fallback for an empty result.
export function sanitizeCandidateLabel(label: string): string {
  const collapsed = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return collapsed.length > 0 ? collapsed : "candidate";
}

// The directory the server writes this attempt's Trace (and the runner writes
// the sibling Receipt) into: <runsRoot>/<sanitize(label)>/<taskId>.
export function serverCandidateDir(
  runsRoot: string,
  candidateLabel: string,
  taskId: string,
): string {
  return path.join(runsRoot, sanitizeCandidateLabel(candidateLabel), taskId);
}

export interface ServerTracePaths {
  // The directory holding the Trace and its sibling Receipt.
  readonly dir: string;
  // The Trace file the server writes: <dir>/<runId>.jsonl.
  readonly tracePath: string;
  // The Receipt the runner writes next to the Trace: <dir>/<runId>.receipt.json.
  readonly receiptPath: string;
}

// Resolve the server-owned Trace path and its sibling Receipt path. This is the
// single source of truth for where the runner looks for the server-written
// Trace and writes the Receipt (R6.7).
export function serverTracePaths(input: {
  readonly runsRoot: string;
  readonly candidateLabel: string;
  readonly taskId: string;
  readonly runId: string;
}): ServerTracePaths {
  const dir = serverCandidateDir(input.runsRoot, input.candidateLabel, input.taskId);
  return {
    dir,
    tracePath: path.join(dir, `${input.runId}.jsonl`),
    receiptPath: path.join(dir, `${input.runId}.receipt.json`),
  };
}
