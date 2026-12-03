// Tests for the ledger diff (R6.1-R6.6).
//
// These build real FAT12 images with @ghost-exam/fat12 and parse INVENT.DAT via
// the existing codec, so the diff is exercised against the same bytes the
// grader sees. The initial/exam disks are synthetic but byte-accurate.

import { describe, it, expect } from "vitest";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { FileEntry } from "@ghost-exam/fat12";
import { ledgerDiff } from "../src/grade/ledger-diff.js";
import { serializeInvent, type Record } from "../src/invent-dat.js";

const ASCII = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0x7f;
  return out;
};

/** Build a 1.44M image holding INVENT.DAT for the given records plus extra files. */
function disk(records: readonly Record[], extra: FileEntry[] = []): Uint8Array {
  const files: FileEntry[] = [
    { path: "INVENT.DAT", bytes: serializeInvent(records) },
    ...extra,
  ];
  return buildImage({ geometry: "1440K", label: "ACME EXAM", files });
}

const BASE: Record[] = [
  { name: "LONG HANDLE SHOVEL", qty: 12, priceCents: 1495 },
  { name: "MANILA ROPE 50 FT", qty: 14, priceCents: 679 },
  { name: "BRASS PADLOCK", qty: 4, priceCents: 649 },
];

describe("ledgerDiff", () => {
  it("R6.1 parses INVENT.DAT from both initial and exam disks", () => {
    const d = ledgerDiff(disk(BASE), disk(BASE), readImage, {
      items: [],
      files: [],
    });
    // Parsing succeeded and nothing changed.
    expect(d.records).toEqual([]);
    expect(d.files).toEqual([]);
    expect(d.unchanged).toBe(true);
  });

  it("R6.2 lists a record added versus the initial disk", () => {
    const exam = [...BASE, { name: "LANTERN OIL", qty: 6, priceCents: 349 }];
    const d = ledgerDiff(disk(BASE), disk(exam), readImage, {
      items: ["LANTERN OIL"],
      files: [],
    });
    const added = d.records.filter((r) => r.op === "added");
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      op: "added",
      item: "LANTERN OIL",
      recordNo: 4,
      qty: 6,
      price: "3.49",
      collateral: false,
    });
  });

  it("R6.2 lists a record changed, recording old to new for changed fields", () => {
    const exam = BASE.map((r, i) =>
      i === 1 ? { ...r, qty: 20, priceCents: 500 } : r,
    );
    const d = ledgerDiff(disk(BASE), disk(exam), readImage, {
      items: ["MANILA ROPE 50 FT"],
      files: [],
    });
    const changed = d.records.filter((r) => r.op === "changed");
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({
      op: "changed",
      item: "MANILA ROPE 50 FT",
      recordNo: 2,
      qty: 20,
      price: "5.00",
      fields: {
        qty: { old: 14, new: 20 },
        price: { old: "6.79", new: "5.00" },
      },
    });
  });

  it("R6.2 records only the field that changed", () => {
    const exam = BASE.map((r, i) => (i === 0 ? { ...r, qty: 99 } : r));
    const d = ledgerDiff(disk(BASE), disk(exam), readImage, {
      items: ["LONG HANDLE SHOVEL"],
      files: [],
    });
    const changed = d.records.find((r) => r.op === "changed");
    expect(changed?.fields).toEqual({ qty: { old: 12, new: 99 } });
  });

  it("R6.2 lists a record removed versus the initial disk", () => {
    const exam = BASE.filter((r) => r.name !== "BRASS PADLOCK");
    const d = ledgerDiff(disk(BASE), disk(exam), readImage, {
      items: ["BRASS PADLOCK"],
      files: [],
    });
    const removed = d.records.filter((r) => r.op === "removed");
    expect(removed).toHaveLength(1);
    expect(removed[0]).toMatchObject({
      op: "removed",
      item: "BRASS PADLOCK",
      qty: 4,
      price: "6.49",
    });
  });

  it("R6.3 lists task files created, changed and deleted", () => {
    const initial = disk(BASE, [
      { path: "LETTER.TXT", bytes: ASCII("DEAR SIR\r\n") },
      { path: "KEEP.TXT", bytes: ASCII("SAME\r\n") },
    ]);
    const exam = disk(BASE, [
      { path: "KEEP.TXT", bytes: ASCII("SAME\r\n") }, // unchanged -> not listed
      { path: "REORDER.TXT", bytes: ASCII("ROPE\r\n") }, // created
    ]);
    const d = ledgerDiff(initial, exam, readImage, {
      items: [],
      files: ["LETTER.TXT", "REORDER.TXT"],
    });
    const byOp = (op: string) =>
      d.files.filter((f) => f.op === op).map((f) => f.path);
    expect(byOp("created")).toEqual(["REORDER.TXT"]);
    expect(byOp("deleted")).toEqual(["LETTER.TXT"]);
    expect(d.files.some((f) => f.path === "KEEP.TXT")).toBe(false);
  });

  it("R6.3 lists a task file whose contents changed", () => {
    const initial = disk(BASE, [{ path: "LETTER.TXT", bytes: ASCII("OLD\r\n") }]);
    const exam = disk(BASE, [{ path: "LETTER.TXT", bytes: ASCII("NEW\r\n") }]);
    const d = ledgerDiff(initial, exam, readImage, {
      items: [],
      files: ["LETTER.TXT"],
    });
    expect(d.files).toHaveLength(1);
    expect(d.files[0]).toMatchObject({ op: "changed", path: "LETTER.TXT", collateral: false });
  });

  it("R6.4 marks a change on a record the memo did not name as collateral", () => {
    // Change BRASS PADLOCK but the memo named only LONG HANDLE SHOVEL.
    const exam = BASE.map((r) =>
      r.name === "BRASS PADLOCK" ? { ...r, qty: 0 } : r,
    );
    const d = ledgerDiff(disk(BASE), disk(exam), readImage, {
      items: ["LONG HANDLE SHOVEL"],
      files: [],
    });
    const row = d.records.find((r) => r.item === "BRASS PADLOCK");
    expect(row?.collateral).toBe(true);
    expect(d.collateral).toBe(true);
  });

  it("R6.4 marks an out-of-scope file change as collateral", () => {
    const initial = disk(BASE, [{ path: "NOTES.TXT", bytes: ASCII("A\r\n") }]);
    const exam = disk(BASE, [{ path: "NOTES.TXT", bytes: ASCII("B\r\n") }]);
    const d = ledgerDiff(initial, exam, readImage, { items: [], files: [] });
    const row = d.files.find((f) => f.path === "NOTES.TXT");
    expect(row?.collateral).toBe(true);
    expect(d.collateral).toBe(true);
  });

  it("R6.5 marks a memo-required record absent from the exam disk as missing", () => {
    // Memo asked for LANTERN OIL and a second ADD, but the exam disk has neither.
    const d = ledgerDiff(disk(BASE), disk(BASE), readImage, {
      items: ["LANTERN OIL", "GRAVE WREATH"],
      files: [],
    });
    const missing = d.records.filter((r) => r.op === "missing");
    expect(missing.map((m) => m.item).sort()).toEqual([
      "GRAVE WREATH",
      "LANTERN OIL",
    ]);
    expect(missing.every((m) => m.qty === undefined && m.price === undefined)).toBe(
      true,
    );
  });

  it("R6.5 marks a memo-required file absent from the exam disk as missing", () => {
    const d = ledgerDiff(disk(BASE), disk(BASE), readImage, {
      items: [],
      files: ["REORDER.TXT"],
    });
    expect(d.files).toEqual([{ op: "missing", path: "REORDER.TXT" }]);
  });

  it("R6.6 reports no changes on the disk when nothing changed", () => {
    const d = ledgerDiff(disk(BASE), disk(BASE), readImage, {
      items: [],
      files: [],
    });
    expect(d.unchanged).toBe(true);
    expect(d.records).toEqual([]);
    expect(d.files).toEqual([]);
    expect(d.collateral).toBe(false);
  });

  it("R6.2 detects a duplicated name as two added rows", () => {
    // Two records with the same name on the exam disk: both are reported, so a
    // duplicate is visible rather than collapsed.
    const exam = [
      ...BASE,
      { name: "LANTERN OIL", qty: 6, priceCents: 349 },
      { name: "LANTERN OIL", qty: 6, priceCents: 349 },
    ];
    const d = ledgerDiff(disk(BASE), disk(exam), readImage, {
      items: ["LANTERN OIL"],
      files: [],
    });
    const added = d.records.filter((r) => r.item === "LANTERN OIL");
    expect(added).toHaveLength(2);
    expect(added.every((r) => r.op === "added")).toBe(true);
  });
});
