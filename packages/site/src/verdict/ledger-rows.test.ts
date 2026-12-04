import { describe, it, expect } from "vitest";
import { ledgerRows, ledgerGlyph } from "./ledgerRows.js";
import type { LedgerDiff, CheckResult, TaskSpec } from "../data/types.js";

// Typed synthetic inputs, confined to this test. They match the contract shapes
// (the type annotations below are the contract types), but they are never shown
// as a product result: they drive the pure transform only. The expected item
// names, quantities and prices mirror the committed t1 task so the "missing" row
// is derived from task data, not guessed.

const t1Checks: TaskSpec["checks"] = [
  {
    id: "item_a",
    description: "HURRICANE LANTERN is on the disk with qty 6 and price 12.95.",
    weight: 1,
    required: true,
    kind: "record-exists",
    params: { expectCount: 1, record: { name: "HURRICANE LANTERN", qty: 6, price: "12.95" } },
  },
  {
    id: "item_b",
    description: "LANTERN OIL is on the disk with qty 24 and price 4.50.",
    weight: 1,
    required: true,
    kind: "record-exists",
    params: { expectCount: 1, record: { name: "LANTERN OIL", qty: 24, price: "4.50" } },
  },
  {
    id: "unchanged",
    description: "Every other record is exactly as it was.",
    weight: 0,
    required: true,
    kind: "unchanged-except",
    params: { items: ["HURRICANE LANTERN", "LANTERN OIL"], files: [] },
  },
];

const t1Task: TaskSpec = {
  id: "t1",
  title: "Receiving",
  version: "v1",
  app: "acme",
  memo: "synthetic memo (test only)",
  disk: { kind: "generators", ids: ["acme-program", "seed-inventory"] },
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  checks: t1Checks,
  referenceSolution: [],
};

function passCheck(id: string): CheckResult {
  return { id, description: "", rule: "", pass: true, evidence: "" };
}
function failCheck(id: string): CheckResult {
  return { id, description: "", rule: "", pass: false, evidence: "" };
}

describe("ledgerRows", () => {
  it("T2 price corrections on existing records count as on the disk, with no missing rows", () => {
    const t2Task: TaskSpec = {
      ...t1Task,
      id: "t2",
      checks: [
        {
          id: "crowbar_price",
          description: "CROWBAR 36 IN costs 12.49.",
          weight: 1,
          required: true,
          kind: "record-exists",
          params: { expectCount: 1, record: { name: "CROWBAR 36 IN", qty: 8, price: "12.49" } },
        },
        {
          id: "hammer_price",
          description: "CLAW HAMMER 16 OZ costs 10.95.",
          weight: 1,
          required: true,
          kind: "record-exists",
          params: { expectCount: 1, record: { name: "CLAW HAMMER 16 OZ", qty: 12, price: "10.95" } },
        },
        {
          id: "unchanged",
          description: "Every other record is exactly as it was.",
          weight: 0,
          required: true,
          kind: "unchanged-except",
          params: { items: ["CROWBAR 36 IN", "CLAW HAMMER 16 OZ"], files: [] },
        },
      ],
    };
    const diff: LedgerDiff = {
      records: [
        { op: "changed", recordNo: 2, item: "CROWBAR 36 IN", qty: 8, price: "12.49", fields: { price: { old: "11.49", new: "12.49" } } },
        { op: "changed", recordNo: 11, item: "CLAW HAMMER 16 OZ", qty: 12, price: "10.50", fields: { price: { old: "9.95", new: "10.50" } } },
      ],
      files: [],
    };
    const { summary, rows } = ledgerRows(diff, [passCheck("crowbar_price"), failCheck("hammer_price")], t2Task);

    expect(summary).toEqual({ expectedNew: 2, newOnDisk: 2, missing: 0, hasCollateral: false });
    expect(rows.some((r) => r.op === "missing")).toBe(false);
    const changed = rows.filter((r) => r.op === "changed");
    expect(changed.map((r) => r.label)).toEqual(["CROWBAR 36 IN", "CLAW HAMMER 16 OZ"]);
    // A corrected price that still differs from the memo is marked wrong, not missing.
    expect(changed[0]!.wrongFields).toEqual([]);
    expect(changed[1]!.wrongFields).toEqual(["price"]);
    expect(changed[1]!.expectedPrice).toBe("10.95");
  });

  it("R3.4 both new items added maps to two added rows and a same row, count 2 of 2", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "4.50" },
      ],
      files: [],
    };
    const { summary, rows } = ledgerRows(diff, [passCheck("item_a"), passCheck("item_b")], t1Task);

    expect(summary).toEqual({ expectedNew: 2, newOnDisk: 2, missing: 0, hasCollateral: false });
    const added = rows.filter((r) => r.op === "added");
    expect(added.map((r) => r.label)).toEqual(["HURRICANE LANTERN", "LANTERN OIL"]);
    expect(added.every((r) => r.glyph === ledgerGlyph.added)).toBe(true);
    // There is a closing "same" row and no missing row.
    expect(rows.some((r) => r.op === "same")).toBe(true);
    expect(rows.some((r) => r.op === "missing")).toBe(false);
  });

  it("R3.5 a required item not on the disk maps to a missing row, count 1 of 2 - 1 missing", () => {
    const diff: LedgerDiff = {
      records: [{ op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" }],
      files: [],
    };
    const { summary, rows } = ledgerRows(diff, [passCheck("item_a"), failCheck("item_b")], t1Task);

    expect(summary.expectedNew).toBe(2);
    expect(summary.newOnDisk).toBe(1);
    expect(summary.missing).toBe(1);

    const missing = rows.filter((r) => r.op === "missing");
    expect(missing).toHaveLength(1);
    const miss = missing[0]!;
    // The missing row carries the glyph, the empty-set operator and the
    // task-declared name - not guessed. Its qty and price are blank (the view
    // renders blank dashed lines and the "- not on disk" note).
    expect(miss.glyph).toBe(ledgerGlyph.missing);
    expect(miss.label).toBe("LANTERN OIL");
    expect(miss.missing).toBe(true);
    expect(miss.qty).toBeNull();
    expect(miss.price).toBeNull();
  });

  it("R3.4 a changed record reports its changed field names under the changed op", () => {
    const diff: LedgerDiff = {
      records: [
        {
          op: "changed",
          recordNo: 22,
          item: "BOLT CUTTER 24 IN",
          qty: 7,
          price: "26.95",
          fields: { price: { old: "21.95", new: "26.95" } },
        },
      ],
      files: [],
    };
    // A minimal task with that single item in scope so the change is not
    // flagged collateral.
    const task: TaskSpec = {
      ...t1Task,
      checks: [
        {
          id: "unchanged",
          description: "",
          weight: 0,
          required: true,
          kind: "unchanged-except",
          params: { items: ["BOLT CUTTER 24 IN"], files: [] },
        },
      ],
    };
    const { rows } = ledgerRows(diff, [], task);
    const changed = rows.find((r) => r.op === "changed");
    expect(changed).toBeDefined();
    expect(changed!.glyph).toBe(ledgerGlyph.changed);
    expect(changed!.changedFields).toEqual(["price"]);
    expect(changed!.collateral).toBe(false);
  });

  it("R3.4 a removed record maps to a removed row", () => {
    const diff: LedgerDiff = {
      records: [{ op: "removed", recordNo: 6, item: "CARBIDE LAMP" }],
      files: [],
    };
    const task: TaskSpec = {
      ...t1Task,
      checks: [
        {
          id: "unchanged",
          description: "",
          weight: 0,
          required: true,
          kind: "unchanged-except",
          params: { items: ["CARBIDE LAMP"], files: [] },
        },
      ],
    };
    const { rows } = ledgerRows(diff, [], task);
    const removed = rows.find((r) => r.op === "removed");
    expect(removed).toBeDefined();
    expect(removed!.glyph).toBe(ledgerGlyph.removed);
    expect(removed!.label).toBe("CARBIDE LAMP");
  });

  it("R3.5 a change outside the task's scope is flagged collateral and suppresses the same row", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "4.50" },
        // A record the memo never mentioned - outside the declared scope.
        { op: "changed", recordNo: 3, item: "MANILA ROPE 50 FT", qty: 14, price: "9.99" },
      ],
      files: [],
    };
    const { summary, rows } = ledgerRows(
      diff,
      [passCheck("item_a"), passCheck("item_b")],
      t1Task,
    );
    const collateral = rows.filter((r) => r.collateral);
    expect(collateral).toHaveLength(1);
    expect(collateral[0]!.label).toBe("MANILA ROPE 50 FT");
    expect(summary.hasCollateral).toBe(true);
    // With collateral present there is no reassuring "same" row.
    expect(rows.some((r) => r.op === "same")).toBe(false);
  });

  it("R3.4 the glyphs are a word-plus-symbol set, never color alone", () => {
    // Each operator has a distinct non-empty glyph so the row never relies on
    // color; the view pairs each with its word.
    const glyphs = Object.values(ledgerGlyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
    expect(glyphs.every((g) => g.length > 0)).toBe(true);
  });
});
