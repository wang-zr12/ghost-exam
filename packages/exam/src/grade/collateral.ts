// Collateral detection: the `unchanged-except` check evaluator (R8.1-R8.4).
//
// A pass requires zero collateral damage: nothing outside the memo's declared
// scope may change. This evaluator compares the exam disk against the initial
// disk over every inventory record and every file OUTSIDE the task's declared
// scope (`params.scope.items`, `params.scope.files`) and fails if any single
// non-target record is added, deleted or altered (R8.2), or any non-target file
// is created, changed or deleted (R8.3).
//
// It returns a Check_Result in the shape fixed by the contracts design
// (`{ id, description, rule, pass, evidence }`): `CollateralResult` below is a
// LOCAL alias for that shape, not a new shared type. The shared Check_Result
// lives in @ghost-exam/contracts and is consumed unchanged once its trace
// exports land; this spec defines no new shared type.
//
// Pure and isomorphic: no I/O and no Node built-in. The FAT12 reader is injected
// as `readImage`, matching the ledger diff, so grading never reaches the disk
// itself and the check is trivially testable with the real reader.

import type { ReadImage } from "../fat12-api.js";
import { ledgerDiff, type LedgerScope } from "./ledger-diff.js";

/** A graded check outcome: the contracts Check_Result shape, aliased locally. */
export interface CollateralResult {
  id: string;
  description: string;
  /** The plain-English rule shown in the Verdict's "The rule" column. */
  rule: string;
  /** True when nothing outside scope changed. */
  pass: boolean;
  /** What the disk actually showed, for the "The rule" evidence line. */
  evidence: string;
}

/** The inputs to the `unchanged-except` evaluator. */
export interface UnchangedExceptInput {
  /** The initial B: image bytes. */
  initialBytes: Uint8Array;
  /** The exam B: image bytes. */
  examBytes: Uint8Array;
  /** The injected FAT12 reader (the shared @ghost-exam/fat12 `readImage`). */
  readImage: ReadImage;
  /** The check's params; `scope` names the records and files the memo touched. */
  params: { scope: LedgerScope } | Record<string, unknown>;
  /** The check id from the TaskSpec. */
  id: string;
  /** The plain-English description from the TaskSpec. */
  description: string;
}

/** Read `scope` out of the check params, defaulting to an empty scope. */
function readScope(params: UnchangedExceptInput["params"]): LedgerScope {
  const scope = (params as { scope?: unknown }).scope;
  if (scope && typeof scope === "object") {
    const s = scope as { items?: unknown; files?: unknown };
    const items = Array.isArray(s.items) ? s.items.filter((x): x is string => typeof x === "string") : [];
    const files = Array.isArray(s.files) ? s.files.filter((x): x is string => typeof x === "string") : [];
    return { items, files };
  }
  return { items: [], files: [] };
}

/** Describe one collateral change for the evidence line. */
function describeChange(change: {
  kind: "record" | "file";
  op: string;
  name: string;
}): string {
  return change.kind === "record"
    ? `record ${change.name} ${change.op}`
    : `file ${change.name} ${change.op}`;
}

/**
 * Evaluate an `unchanged-except` check. The check passes only when no record and
 * no file OUTSIDE the declared scope changed between the initial and exam disks.
 */
export function evaluateUnchangedExcept(input: UnchangedExceptInput): CollateralResult {
  const scope = readScope(input.params);
  const diff = ledgerDiff(input.initialBytes, input.examBytes, input.readImage, scope);

  // Collateral = any changed record or file marked as outside the declared scope.
  const changes: { kind: "record" | "file"; op: string; name: string }[] = [];
  for (const r of diff.records) {
    if (r.collateral && r.op !== "missing") {
      changes.push({ kind: "record", op: r.op, name: r.item });
    }
  }
  for (const f of diff.files) {
    if (f.collateral === true && f.op !== "missing") {
      changes.push({ kind: "file", op: f.op, name: f.path });
    }
  }

  const pass = changes.length === 0;
  const rule = input.description;
  const evidence = pass
    ? "Every record and file outside the task's scope is exactly as it was on the initial disk"
    : `Collateral damage: ${changes.map(describeChange).join("; ")}`;

  return { id: input.id, description: input.description, rule, pass, evidence };
}
