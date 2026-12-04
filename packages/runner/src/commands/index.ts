// The `index` subcommand (R13.1, R13.9): read every committed attempt under
// runs/ (excluding runs/pilot/) from git HEAD, aggregate them, and write
// runs/index.json.
//
// runs/index.json is a GENERATED file: written only here, never edited by hand
// (R13.9, structure steering). The runner never modifies or deletes an existing
// Trace or Receipt — it only reads them (through git) and writes the one
// generated index file (R20.5). The write is an atomic replacement (write a
// sibling temp, then rename over the target) so a reader never sees a
// half-written index and a failed write leaves the previous index intact.
//
// The index is deterministic given the committed evidence: the only field that
// changes between two runs over the same HEAD is `generatedAt`, set here from
// the injectable clock.

import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { RunnerError } from "../util/errors.js";
import { aggregate } from "../index/aggregate.js";
import { loadAttempts, type CommittedReader } from "../index/load.js";
import type { IndexFile, SkippedAttempt } from "../index/types.js";

export interface RunIndexOptions {
  // Absolute path to the repo root. git runs here and the index is written to
  // `<repoRoot>/runs/index.json`.
  readonly repoRoot: string;
  // Injectable clock for a deterministic `generatedAt` in tests. Defaults to
  // the current time.
  readonly now?: () => Date;
  // Injectable committed-bytes reader for tests; defaults to the git-backed one.
  readonly reader?: CommittedReader;
}

// What the command did, for the CLI to report. The index itself is on disk;
// this summarizes it without re-reading.
export interface RunIndexReport {
  // Absolute path to the written index file.
  readonly indexPath: string;
  // How many candidate+task rows and candidate-overall rows the index holds.
  readonly rows: number;
  readonly candidateRows: number;
  // Total attempts aggregated across all task rows (paired + receipt-only).
  readonly attempts: number;
  // Total pre-action infrastructure errors excluded from rates but published
  // (R12.5, R13.7), split by how they were recorded.
  readonly traceInfraErrors: number;
  readonly receiptOnlyInfraErrors: number;
  // Attempts skipped as invalid or unpaired, reported but never counted.
  readonly skipped: readonly SkippedAttempt[];
}

export function runIndex(options: RunIndexOptions): RunIndexReport {
  const repoRoot = path.resolve(options.repoRoot);
  const now = options.now ?? (() => new Date());

  const { attempts, receiptOnlyInfra, skipped } = loadAttempts({
    repoRoot,
    reader: options.reader,
  });
  const aggregated = aggregate({ attempts, receiptOnlyInfra });

  const indexFile: IndexFile = {
    ...aggregated,
    generatedAt: now().toISOString(),
  };

  const indexPath = path.join(repoRoot, "runs", "index.json");
  writeJsonAtomic(indexPath, indexFile);

  const traceInfraErrors = aggregated.stats.reduce(
    (sum, s) => sum + s.traceInfraErrorCount,
    0,
  );
  const receiptOnlyInfraErrors = aggregated.stats.reduce(
    (sum, s) => sum + s.receiptOnlyInfraCount,
    0,
  );
  const totalAttempts = aggregated.stats.reduce((sum, s) => sum + s.attempts, 0);

  return {
    indexPath,
    rows: aggregated.stats.length,
    candidateRows: aggregated.candidates.length,
    attempts: totalAttempts,
    traceInfraErrors,
    receiptOnlyInfraErrors,
    skipped,
  };
}

// Write JSON by atomic replacement: write a uniquely named sibling temp file in
// the same directory, then rename it over the target. A rename within one
// directory is atomic on POSIX and Windows, so a concurrent reader sees either
// the old file or the new one, never a partial write. On any failure the temp
// is removed and the previous target is left untouched.
function writeJsonAtomic(targetPath: string, value: unknown): void {
  const dir = path.dirname(targetPath);
  mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.index.${randomUUID()}.tmp`);
  const text = JSON.stringify(value, null, 2) + "\n";
  try {
    writeFileSync(tmpPath, text, "utf8");
    renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      rmSync(tmpPath, { force: true });
    } catch {
      // best effort; the original target is untouched either way.
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new RunnerError(`failed to write index at ${targetPath}: ${reason}`);
  }
}
