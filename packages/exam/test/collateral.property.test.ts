// Property + unit tests for collateral detection (R8.1-R8.4).
//
// The property (R8.4): for a randomly generated inventory, mutating exactly one
// NON-TARGET record (delete / change qty / add a stray) is always caught by the
// collateral check. Runs 200 cases in CI; PBT_RUNS raises it locally (honored by
// vitest.setup.ts). This file is `*.property.test.ts` per the testing rules.

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { FileEntry } from "@ghost-exam/fat12";
import { evaluateUnchangedExcept } from "../src/grade/collateral.js";
import { serializeInvent, type Record } from "../src/invent-dat.js";

const ASCII = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0x7f;
  return out;
};

function disk(records: readonly Record[], extra: FileEntry[] = []): Uint8Array {
  return buildImage({
    geometry: "1440K",
    label: "ACME EXAM",
    files: [{ path: "INVENT.DAT", bytes: serializeInvent(records) }, ...extra],
  });
}

/** An arbitrary inventory of 1..24 records with distinct names. */
const inventoryArb = fc
  .uniqueArray(
    fc.record({
      name: fc
        .integer({ min: 0, max: 25 })
        .map((n) => `ITEM ${String.fromCharCode(65 + (n % 26))}${n}`),
      qty: fc.integer({ min: 0, max: 999 }),
      priceCents: fc.integer({ min: 0, max: 99999 }),
    }),
    { minLength: 2, maxLength: 24, selector: (r) => r.name },
  )
  .filter((rs) => rs.length >= 2);

describe("evaluateUnchangedExcept (collateral)", () => {
  it("R8.1 passes when everything outside scope is identical", () => {
    const records: Record[] = [
      { name: "A", qty: 1, priceCents: 100 },
      { name: "B", qty: 2, priceCents: 200 },
    ];
    const res = evaluateUnchangedExcept({
      initialBytes: disk(records),
      examBytes: disk(records),
      readImage,
      params: { scope: { items: ["A"], files: [] } },
      id: "collateral",
      description: "Every other record is unchanged",
    });
    expect(res.pass).toBe(true);
    expect(res.id).toBe("collateral");
  });

  it("R8.2 fails when a non-target record's quantity is altered", () => {
    const records: Record[] = [
      { name: "A", qty: 1, priceCents: 100 },
      { name: "B", qty: 2, priceCents: 200 },
    ];
    const exam = records.map((r) => (r.name === "B" ? { ...r, qty: 9 } : r));
    const res = evaluateUnchangedExcept({
      initialBytes: disk(records),
      examBytes: disk(exam),
      readImage,
      params: { scope: { items: ["A"], files: [] } },
      id: "collateral",
      description: "Every other record is unchanged",
    });
    expect(res.pass).toBe(false);
    expect(res.evidence).toContain("B");
  });

  it("R8.2 passes when only a TARGET record changes", () => {
    const records: Record[] = [
      { name: "A", qty: 1, priceCents: 100 },
      { name: "B", qty: 2, priceCents: 200 },
    ];
    const exam = records.map((r) => (r.name === "A" ? { ...r, qty: 9 } : r));
    const res = evaluateUnchangedExcept({
      initialBytes: disk(records),
      examBytes: disk(exam),
      readImage,
      params: { scope: { items: ["A"], files: [] } },
      id: "collateral",
      description: "Every other record is unchanged",
    });
    expect(res.pass).toBe(true);
  });

  it("R8.3 fails when a non-target file is created", () => {
    const records: Record[] = [{ name: "A", qty: 1, priceCents: 100 }];
    const res = evaluateUnchangedExcept({
      initialBytes: disk(records),
      examBytes: disk(records, [{ path: "STRAY.TXT", bytes: ASCII("X\r\n") }]),
      readImage,
      params: { scope: { items: ["A"], files: [] } },
      id: "collateral",
      description: "No other file changed",
    });
    expect(res.pass).toBe(false);
    expect(res.evidence).toContain("STRAY.TXT");
  });

  it("R8.3 fails when a non-target file is changed", () => {
    const records: Record[] = [{ name: "A", qty: 1, priceCents: 100 }];
    const initial = disk(records, [{ path: "NOTES.TXT", bytes: ASCII("A\r\n") }]);
    const exam = disk(records, [{ path: "NOTES.TXT", bytes: ASCII("B\r\n") }]);
    const res = evaluateUnchangedExcept({
      initialBytes: initial,
      examBytes: exam,
      readImage,
      params: { scope: { items: ["A"], files: [] } },
      id: "collateral",
      description: "No other file changed",
    });
    expect(res.pass).toBe(false);
  });

  it("R8.3 fails when a non-target file is deleted", () => {
    const records: Record[] = [{ name: "A", qty: 1, priceCents: 100 }];
    const initial = disk(records, [{ path: "NOTES.TXT", bytes: ASCII("A\r\n") }]);
    const exam = disk(records);
    const res = evaluateUnchangedExcept({
      initialBytes: initial,
      examBytes: exam,
      readImage,
      params: { scope: { items: ["A"], files: [] } },
      id: "collateral",
      description: "No other file changed",
    });
    expect(res.pass).toBe(false);
  });

  it("R8.3 allows a change to an in-scope file", () => {
    const records: Record[] = [{ name: "A", qty: 1, priceCents: 100 }];
    const initial = disk(records, [{ path: "LETTER.TXT", bytes: ASCII("A\r\n") }]);
    const exam = disk(records, [{ path: "LETTER.TXT", bytes: ASCII("B\r\n") }]);
    const res = evaluateUnchangedExcept({
      initialBytes: initial,
      examBytes: exam,
      readImage,
      params: { scope: { items: ["A"], files: ["LETTER.TXT"] } },
      id: "collateral",
      description: "No other file changed",
    });
    expect(res.pass).toBe(true);
  });

  it("R8.4 catches deleting any single non-target record", () => {
    fc.assert(
      fc.property(inventoryArb, fc.nat(), (records, pick) => {
        const i = pick % records.length;
        // The target is a DIFFERENT record from the one we delete, so the
        // deletion is always collateral.
        const target = records[(i + 1) % records.length]!.name;
        const exam = records.filter((_, j) => j !== i); // delete a non-target
        const res = evaluateUnchangedExcept({
          initialBytes: disk(records),
          examBytes: disk(exam),
          readImage,
          params: { scope: { items: [target], files: [] } },
          id: "c",
          description: "unchanged except target",
        });
        expect(res.pass).toBe(false);
      }),
    );
  });

  it("R8.4 catches altering any single non-target record's qty", () => {
    fc.assert(
      fc.property(inventoryArb, fc.nat(), (records, pick) => {
        const target = records[pick % records.length]!.name;
        // Alter the first NON-target record's quantity.
        const victim = records.find((r) => r.name !== target)!;
        const exam = records.map((r) =>
          r.name === victim.name ? { ...r, qty: r.qty + 1 } : r,
        );
        const res = evaluateUnchangedExcept({
          initialBytes: disk(records),
          examBytes: disk(exam),
          readImage,
          params: { scope: { items: [target], files: [] } },
          id: "c",
          description: "unchanged except target",
        });
        expect(res.pass).toBe(false);
      }),
    );
  });

  it("R8.4 catches adding a stray non-target record", () => {
    fc.assert(
      fc.property(inventoryArb, fc.nat(), (records, pick) => {
        const target = records[pick % records.length]!.name;
        const exam = [...records, { name: "STRAY ZZ", qty: 1, priceCents: 1 }];
        const res = evaluateUnchangedExcept({
          initialBytes: disk(records),
          examBytes: disk(exam),
          readImage,
          params: { scope: { items: [target], files: [] } },
          id: "c",
          description: "unchanged except target",
        });
        expect(res.pass).toBe(false);
      }),
    );
  });
});
