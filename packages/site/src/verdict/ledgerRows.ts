// Pure ledger-row transform for the Verdict screen's "The disk says" column
// (R3.4, R3.5). No DOM, no I/O.
//
// The grader emits a `LedgerDiff` of record and file changes read from the
// floppy after the run (added / changed / removed). The Verdict screen shows
// five row operators:
//
//   +  added     a new record the run put on the disk
//   ~  changed   an existing record whose fields changed (old -> new)
//   -  removed   a record the run took off the disk
//   /  missing   a record the memo required that is NOT on the disk
//   =  same      "Every other record unchanged"
//
// Only `added`, `changed` and `removed` come from the `LedgerDiff`. The
// **missing** rows are DERIVED from a small display projection, never guessed: a
// `record-exists` check names the record the memo asked for, and when that
// record is not among the added records the row is marked missing using the
// expected name the projection declares. An expected item is shown as truly
// missing ONLY when its absence is supported by the disk (it is not among the
// added records); an item that exists with a wrong price or as a duplicate is
// never shown as missing. For a wrong value the row stays `added` and carries a
// `wrong` marker with the actual disk values and the memo's expected value.
//
// A change outside the task's declared scope (the `unchanged-except` check's
// allowed item list) is flagged `collateral`, because a pass requires zero
// collateral damage.
//
// The VerdictCard consumes `ledgerRowsFromPresentation`, which takes only the
// `LedgerPresentation` projection and never a raw `TaskSpec`, so the browser
// does not fetch raw YAML to display an existing run. The build step (and
// human-mode local grading) derive that projection once from the full task with
// `toLedgerPresentation`.

import type {
  LedgerDiff,
  LedgerRecord,
  CheckResult,
  TaskSpec,
  LedgerPresentation,
  ExpectedRecordView,
} from "../data/types.js";

// The display operator for a ledger row. Each carries a glyph and a word so the
// row never relies on color alone.
export type LedgerOp = "added" | "changed" | "removed" | "missing" | "same";

// The glyph for each operator, matching the design system's ledger component.
export const ledgerGlyph: Record<LedgerOp, string> = {
  added: "+",
  changed: "~",
  removed: "\u2212", // minus sign
  missing: "\u2205", // empty set
  same: "=",
};

// One displayed field value (qty or price), formatted by the caller elsewhere.
// Here the raw contract value is carried through unchanged; a missing row's
// fields are left blank per the design (dashed blank lines).
export type FieldValue = number | string | null;

// One row in the ledger-diff display.
export interface LedgerRow {
  op: LedgerOp;
  glyph: string;
  // Upper-case item name, or the "same" summary text for the `same` row.
  label: string;
  recordNo: number | null;
  qty: FieldValue;
  price: FieldValue;
  // For a `changed` row: the field names that changed, so the view can
  // underline them. Empty for other ops.
  changedFields: string[];
  // A change outside the task's scope. A collateral row carries this flag and a
  // tag in the view; it is still rendered under its real operator.
  collateral: boolean;
  // Only set on a `missing` row: the trailing "— not on disk" note text source.
  missing: boolean;
  // A `wrong` row is an added record that matches an expected item by name but
  // whose qty or price differs from the memo. It is NOT missing (the record is
  // on the disk), so it stays an `added` op; the view shows the actual disk
  // values and, under the differing field, the memo's expected value. The named
  // fields here are the ones that differ from the memo.
  wrongFields: string[];
  // The memo's expected qty/price for a `wrong` row, shown as meta under the
  // actual disk values. `null` when the row is not `wrong`.
  expectedQty: FieldValue;
  expectedPrice: FieldValue;
}

// The big-count summary over the top of the column: how many of the memo's new
// items reached the disk, how many are missing.
export interface LedgerSummary {
  // Expected new items the memo asked for (from `record-exists` checks).
  expectedNew: number;
  // Of those, how many are on the disk (added and matching the expected name).
  newOnDisk: number;
  // Expected new items not on the disk.
  missing: number;
  // Whether any change fell outside the task's declared scope.
  hasCollateral: boolean;
}

// The full mapping result: the big count, the record rows in display order, and
// whether a "same" row should be shown.
export interface LedgerRowsResult {
  files: LedgerDiff["files"];
  scopeFiles: string[];
  fileTask: boolean;
  summary: LedgerSummary;
  rows: LedgerRow[];
}

// An expected record the memo asked for, read strictly from a `record-exists`
// check's params on the task. Returns `null` when the check is not a
// record-exists check or its params do not carry a well-formed record.

function readExpectedRecord(check: TaskSpec["checks"][number]): ExpectedRecordView | null {
  if (check.kind !== "record-exists") return null;
  const params = check.params;
  if (params === undefined || params === null || typeof params !== "object") {
    return null;
  }
  const record = (params as Record<string, unknown>)["record"];
  if (record === undefined || record === null || typeof record !== "object") {
    return null;
  }
  const r = record as Record<string, unknown>;
  const name = r["name"];
  if (typeof name !== "string") return null;
  const qty = r["qty"];
  const price = r["price"];
  return {
    name,
    qty: typeof qty === "number" || typeof qty === "string" ? qty : null,
    price: typeof price === "number" || typeof price === "string" ? price : null,
  };
}

// The task's declared scope: the item names it is allowed to add, change or
// remove, read from the `unchanged-except` check. A record whose name is not in
// this set is collateral. When no `unchanged-except` check is present, every
// change is in scope (an empty scope is only applied when the task declares one).
function readScope(task: TaskSpec): { items: Set<string>; files: string[]; scoped: boolean } {
  for (const check of task.checks) {
    if (check.kind !== "unchanged-except") continue;
    const params = check.params;
    if (params === undefined || params === null || typeof params !== "object") {
      continue;
    }
    const items = (params as Record<string, unknown>)["items"];
    const files = (params as Record<string, unknown>)["files"];
    if (Array.isArray(items)) {
      return {
        items: new Set(items.filter((i): i is string => typeof i === "string")),
        files: Array.isArray(files) ? files.filter((f): f is string => typeof f === "string") : [],
        scoped: true,
      };
    }
  }
  return { items: new Set<string>(), files: [], scoped: false };
}

// toLedgerPresentation: derive the small display-only projection from the full
// `TaskSpec`. The build step (and human-mode local grading) call this once so
// the browser never receives the raw task. Pure.
export function toLedgerPresentation(task: TaskSpec): LedgerPresentation {
  const expected: ExpectedRecordView[] = [];
  for (const check of task.checks) {
    const e = readExpectedRecord(check);
    if (e !== null) expected.push(e);
  }
  const scope = readScope(task);
  return {
    expected,
    scopeItems: [...scope.items],
    ...(scope.files.length > 0 ? { scopeFiles: scope.files } : {}),
    scoped: scope.scoped,
  };
}

function recordLabel(record: LedgerRecord): string {
  return record.item ?? "";
}

function changedFieldNames(record: LedgerRecord): string[] {
  if (record.op !== "changed" || record.fields === undefined) return [];
  return Object.keys(record.fields);
}

// Whether two field values differ for the "wrong" comparison. Both are compared
// as strings so "12.95" and 12.95 compare equal; a null expected value never
// marks a field wrong (the memo did not pin it).
function fieldDiffers(expected: FieldValue, actual: FieldValue): boolean {
  if (expected === null || expected === undefined) return false;
  if (actual === null || actual === undefined) return true;
  return String(expected) !== String(actual);
}

// Build the ledger rows and the big count from the diff, the graded checks and
// the display projection. This is the core the VerdictCard consumes: it never
// needs a raw TaskSpec. Pure.
//
// An expected item is shown as truly **missing** only when it is absent from
// the added records (its absence supported by the disk), never when it exists
// with a wrong price or as a duplicate. When an expected item IS on the disk but
// a field differs from the memo, the row stays `added` and is marked `wrong`
// with the actual disk values and the memo's expected value underneath.
export function ledgerRowsFromPresentation(
  ledgerDiff: LedgerDiff,
  checks: CheckResult[],
  presentation: LedgerPresentation,
): LedgerRowsResult {
  const scopeItems = new Set(presentation.scopeItems);
  const scoped = presentation.scoped;
  const rows: LedgerRow[] = [];

  const expected = presentation.expected;
  const expectedByName = new Map<string, ExpectedRecordView>();
  for (const e of expected) expectedByName.set(e.name, e);

  // Record rows from the grader's diff, each under its own operator. A memo
  // item is on the disk when an added record (a new item, T1) or a changed
  // record (a corrected existing item, T2) carries its name.
  const presentNames = new Set<string>();
  for (const record of ledgerDiff.records) {
    const label = recordLabel(record);
    if (record.op === "added" || record.op === "changed") presentNames.add(label);
    const inScope = scoped ? scopeItems.has(label) : true;
    const op: LedgerOp =
      record.op === "added" ? "added" : record.op === "changed" ? "changed" : "removed";

    // A "wrong" row: an added record the memo named, but a field on the disk
    // differs from what the memo asked. Compared against the projected expected
    // values; shows the actual disk values with the memo's expected underneath.
    const wrongFields: string[] = [];
    let expectedQty: FieldValue = null;
    let expectedPrice: FieldValue = null;
    if (record.op === "added" || record.op === "changed") {
      const exp = expectedByName.get(label);
      if (exp !== undefined) {
        if (fieldDiffers(exp.qty, record.qty ?? null)) {
          wrongFields.push("qty");
          expectedQty = exp.qty;
        }
        if (fieldDiffers(exp.price, record.price ?? null)) {
          wrongFields.push("price");
          expectedPrice = exp.price;
        }
      }
    }

    rows.push({
      op,
      glyph: ledgerGlyph[op],
      label,
      recordNo: record.recordNo ?? null,
      qty: record.qty ?? null,
      price: record.price ?? null,
      changedFields: changedFieldNames(record),
      collateral: !inScope,
      missing: false,
      wrongFields,
      expectedQty,
      expectedPrice,
    });
  }

  // Missing rows: an expected record that is not on the disk. Absence is decided
  // by the grader's own verdict for that record's check (a failed record-exists
  // check) AND the record being absent from the added set, so a wrong-price or
  // duplicate record (which IS on the disk) is never shown as missing. The
  // displayed name comes from the projection, so nothing is guessed.
  let missingCount = 0;
  for (const e of expected) {
    // The check proving this record, matched by name through the projection.
    const present = presentNames.has(e.name);
    if (!present) {
      missingCount += 1;
      rows.push({
        op: "missing",
        glyph: ledgerGlyph.missing,
        label: e.name,
        recordNo: null,
        qty: null,
        price: null,
        changedFields: [],
        collateral: false,
        missing: true,
        wrongFields: [],
        expectedQty: null,
        expectedPrice: null,
      });
    }
  }

  const scopeFiles = presentation.scopeFiles ?? [];
  const hasCollateral = rows.some((r) => r.collateral) ||
    (scoped && ledgerDiff.files.some(f => !scopeFiles.includes(f.path)));

  // The "same" row closes the column when nothing outside scope changed. It is a
  // summary row, not a record.
  if (!hasCollateral) {
    rows.push({
      op: "same",
      glyph: ledgerGlyph.same,
      label: "Every other record unchanged",
      recordNo: null,
      qty: null,
      price: null,
      changedFields: [],
      collateral: false,
      missing: false,
      wrongFields: [],
      expectedQty: null,
      expectedPrice: null,
    });
  }

  const newOnDisk = expected.filter((e) => presentNames.has(e.name)).length;

  // `checks` is accepted for parity with the grader's own view and future use;
  // the missing decision is made from the diff and the projection above so the
  // ledger stays consistent with what the disk actually holds.
  void checks;

  return {
    files: ledgerDiff.files,
    scopeFiles,
    fileTask: scopeFiles.length > 0 && !scopeItems.size && !expected.length,
    summary: {
      expectedNew: expected.length,
      newOnDisk,
      missing: missingCount,
      hasCollateral,
    },
    rows,
  };
}

// Build the ledger rows and the big count for the "The disk says" column from a
// full `TaskSpec`. Kept for the build step and the pure tests that start from a
// task; it derives the projection and delegates to the core. Pure.
export function ledgerRows(
  ledgerDiff: LedgerDiff,
  checks: CheckResult[],
  task: TaskSpec,
): LedgerRowsResult {
  return ledgerRowsFromPresentation(ledgerDiff, checks, toLedgerPresentation(task));
}
