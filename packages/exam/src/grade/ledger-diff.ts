// The ledger diff: the display-ready "The disk says" comparison (R6.1-R6.6).
//
// Given the initial B: image, the exam B: image and the task's declared scope
// (the record names and file paths the memo mentioned), this computes what
// changed on the disk: records added, changed and removed, and task files
// created, changed and deleted. Changes outside the declared scope are marked
// collateral (R6.4); records the memo asked for but that are not on the exam
// disk are marked missing (R6.5).
//
// The shape of the result matches the `ledgerDiff` shape fixed in the contracts
// design (records/files rows). `LedgerDiff` below is a LOCAL alias for that
// shape, not a new shared type: the shared type lives in @ghost-exam/contracts
// and is consumed unchanged once its trace exports land. This spec defines no
// new shared type.
//
// Pure and isomorphic: no I/O and no Node built-in. The FAT12 reader is injected
// as `readImage` so this module never imports the fat12 package directly, which
// keeps it decoupled during the parallel build and trivially testable with the
// real reader.

import type { ReadImage } from "../fat12-api.js";
import { parseInvent, type Record } from "../invent-dat.js";
import { centsToPrice } from "../seed.js";

/** The task's declared scope: the record names and file paths the memo named. */
export interface LedgerScope {
  /** Upper-case record names the memo asked the examinee to touch. */
  items: readonly string[];
  /** Upper-case DOS 8.3 file paths the memo asked the examinee to touch. */
  files: readonly string[];
}

/** One field's before/after values on a changed record. Prices are strings. */
export interface FieldChange<T> {
  old: T;
  new: T;
}

/** A display-ready record row in the ledger diff. */
export interface LedgerRecordRow {
  /**
   * added    — on the exam disk, not on the initial disk.
   * changed  — on both, but a field differs.
   * removed  — on the initial disk, not on the exam disk.
   * missing  — the memo asked for it, but it is on neither disk's exam side.
   */
  op: "added" | "changed" | "removed" | "missing";
  /** 1-based record number in display (file) order on the relevant disk. */
  recordNo?: number;
  /** The item name. Always present. */
  item: string;
  /** Quantity: the exam value for added/changed, the initial value for removed. */
  qty?: number;
  /** Two-decimal price string, matching the same disk side as `qty`. */
  price?: string;
  /** For `changed`, the fields that differ, with old and new values. */
  fields?: { qty?: FieldChange<number>; price?: FieldChange<string> };
  /** True when this record is outside the memo's declared scope. */
  collateral: boolean;
}

/** A display-ready file row in the ledger diff. */
export interface LedgerFileRow {
  /**
   * created — on the exam disk, not on the initial disk.
   * changed — on both, bytes differ.
   * deleted — on the initial disk, not on the exam disk.
   * missing — the memo asked for it, but it is not on the exam disk.
   */
  op: "created" | "changed" | "deleted" | "missing";
  path: string;
  /** True when this file is outside the memo's declared scope. */
  collateral?: boolean;
}

/** The display-ready ledger diff shown under "The disk says". */
export interface LedgerDiff {
  records: LedgerRecordRow[];
  files: LedgerFileRow[];
  /** True when no records and no files changed on the disk (R6.6). */
  unchanged: boolean;
  /** True when any listed change is collateral (outside the declared scope). */
  collateral: boolean;
}

/** The on-disk path that holds the inventory records. */
const INVENT_PATH = "INVENT.DAT";

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Read INVENT.DAT from an image; an absent file reads as no records. */
function readInventory(bytes: Uint8Array, readImage: ReadImage): Record[] {
  const file = readImage(bytes).files.find((f) => f.path === INVENT_PATH);
  if (!file) return [];
  return parseInvent(file.bytes);
}

/** Read non-INVENT.DAT files as a path -> bytes map. */
function readFileMap(
  bytes: Uint8Array,
  readImage: ReadImage,
): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  for (const f of readImage(bytes).files) {
    if (f.path === INVENT_PATH) continue;
    out.set(f.path, f.bytes);
  }
  return out;
}

/**
 * Index records by name, keeping their display order (record number) and
 * allowing duplicate names: each name maps to the list of its occurrences.
 */
function indexByName(records: readonly Record[]): Map<string, { rec: Record; no: number }[]> {
  const out = new Map<string, { rec: Record; no: number }[]>();
  records.forEach((rec, i) => {
    const list = out.get(rec.name) ?? [];
    list.push({ rec, no: i + 1 });
    out.set(rec.name, list);
  });
  return out;
}

/**
 * Compute the ledger diff between the initial and exam disks for a task's scope.
 *
 * Records are matched by name (R: "map initial-to-final inventory by name").
 * A name present on both sides with differing qty/price is a `changed` row; a
 * name only on the exam side is `added`; a name only on the initial side is
 * `removed`. Duplicate names are reported as separate rows so a duplicate is
 * visible, never collapsed. A name in `scope.items` that is on neither the
 * exam side is reported `missing`.
 */
export function ledgerDiff(
  initialBytes: Uint8Array,
  examBytes: Uint8Array,
  readImage: ReadImage,
  scope: LedgerScope,
): LedgerDiff {
  const itemScope = new Set(scope.items);
  const fileScope = new Set(scope.files);

  const initialRecords = readInventory(initialBytes, readImage);
  const examRecords = readInventory(examBytes, readImage);
  const initialByName = indexByName(initialRecords);
  const examByName = indexByName(examRecords);

  const records: LedgerRecordRow[] = [];
  const names = new Set<string>([...initialByName.keys(), ...examByName.keys()]);

  for (const name of names) {
    const before = initialByName.get(name) ?? [];
    const after = examByName.get(name) ?? [];
    const collateral = !itemScope.has(name);
    const pairs = Math.min(before.length, after.length);

    // Matched occurrences: report a `changed` row where a field differs.
    for (let i = 0; i < pairs; i++) {
      const b = before[i]!;
      const a = after[i]!;
      const fields: LedgerRecordRow["fields"] = {};
      if (b.rec.qty !== a.rec.qty) fields.qty = { old: b.rec.qty, new: a.rec.qty };
      if (b.rec.priceCents !== a.rec.priceCents) {
        fields.price = {
          old: centsToPrice(b.rec.priceCents),
          new: centsToPrice(a.rec.priceCents),
        };
      }
      if (fields.qty || fields.price) {
        records.push({
          op: "changed",
          recordNo: a.no,
          item: name,
          qty: a.rec.qty,
          price: centsToPrice(a.rec.priceCents),
          fields,
          collateral,
        });
      }
    }

    // Surplus exam occurrences are additions.
    for (let i = pairs; i < after.length; i++) {
      const a = after[i]!;
      records.push({
        op: "added",
        recordNo: a.no,
        item: name,
        qty: a.rec.qty,
        price: centsToPrice(a.rec.priceCents),
        collateral,
      });
    }

    // Surplus initial occurrences are removals.
    for (let i = pairs; i < before.length; i++) {
      const b = before[i]!;
      records.push({
        op: "removed",
        recordNo: b.no,
        item: name,
        qty: b.rec.qty,
        price: centsToPrice(b.rec.priceCents),
        collateral,
      });
    }
  }

  // Missing records: a memo-named item that is on neither the exam side.
  for (const item of itemScope) {
    if (!examByName.has(item)) {
      records.push({ op: "missing", item, collateral: false });
    }
  }

  // Deterministic order: by record number when known, missing rows last.
  records.sort((a, b) => {
    const an = a.recordNo ?? Number.MAX_SAFE_INTEGER;
    const bn = b.recordNo ?? Number.MAX_SAFE_INTEGER;
    if (an !== bn) return an - bn;
    return a.item < b.item ? -1 : a.item > b.item ? 1 : 0;
  });

  // Files.
  const initialFiles = readFileMap(initialBytes, readImage);
  const examFiles = readFileMap(examBytes, readImage);
  const files: LedgerFileRow[] = [];
  const paths = new Set<string>([...initialFiles.keys(), ...examFiles.keys()]);

  for (const path of paths) {
    const before = initialFiles.get(path);
    const after = examFiles.get(path);
    const collateral = !fileScope.has(path);
    if (before && after) {
      if (!sameBytes(before, after)) files.push({ op: "changed", path, collateral });
    } else if (after && !before) {
      files.push({ op: "created", path, collateral });
    } else if (before && !after) {
      files.push({ op: "deleted", path, collateral });
    }
  }

  // Missing files: a memo-named file that is not on the exam disk.
  for (const path of fileScope) {
    if (!examFiles.has(path)) files.push({ op: "missing", path });
  }

  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const collateral =
    records.some((r) => r.collateral) || files.some((f) => f.collateral === true);
  const unchanged = records.length === 0 && files.length === 0;

  return { records, files, unchanged, collateral };
}
