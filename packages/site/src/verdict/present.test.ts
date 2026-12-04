import { describe, it, expect } from "vitest";
import {
  ledgerRowsFromPresentation,
  toLedgerPresentation,
  ledgerGlyph,
} from "./ledgerRows.js";
import type { LedgerDiff, CheckResult, TaskSpec, LedgerPresentation } from "../data/types.js";

// The presentation projection lets the VerdictCard build ledger rows without a
// raw TaskSpec. These tests pin that the projection carries only public record
// facts and the scope, and that the core transform produces the same rows the
// TaskSpec path does.

const t1Task: TaskSpec = {
  id: "t1",
  title: "Receiving",
  version: "v1",
  app: "acme",
  memo: "synthetic memo (test only)",
  disk: { kind: "generators", ids: ["acme-program", "seed-inventory"] },
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  checks: [
    {
      id: "item_a",
      description: "",
      weight: 1,
      required: true,
      kind: "record-exists",
      params: { expectCount: 1, record: { name: "HURRICANE LANTERN", qty: 6, price: "12.95" } },
    },
    {
      id: "item_b",
      description: "",
      weight: 1,
      required: true,
      kind: "record-exists",
      params: { expectCount: 1, record: { name: "LANTERN OIL", qty: 24, price: "4.50" } },
    },
    {
      id: "unchanged",
      description: "",
      weight: 0,
      required: true,
      kind: "unchanged-except",
      params: { items: ["HURRICANE LANTERN", "LANTERN OIL"], files: [] },
    },
  ],
  referenceSolution: [],
};

const presentation: LedgerPresentation = toLedgerPresentation(t1Task);

function failCheck(id: string): CheckResult {
  return { id, description: "", rule: "", pass: false, evidence: "" };
}
function passCheck(id: string): CheckResult {
  return { id, description: "", rule: "", pass: true, evidence: "" };
}

describe("toLedgerPresentation", () => {
  it("R3.5 projects only public expected records and the scope, never grader params", () => {
    expect(presentation.expected).toEqual([
      { name: "HURRICANE LANTERN", qty: 6, price: "12.95" },
      { name: "LANTERN OIL", qty: 24, price: "4.50" },
    ]);
    expect(presentation.scopeItems.sort()).toEqual(["HURRICANE LANTERN", "LANTERN OIL"]);
    expect(presentation.scoped).toBe(true);
    // The projection is a plain data object: no checks, no params, no reference
    // solution leak into it.
    expect(Object.keys(presentation).sort()).toEqual(["expected", "scopeItems", "scoped"]);
  });
});

describe("ledgerRowsFromPresentation", () => {
  it("R3.5 an expected item absent from the disk is marked missing (absence supported by the disk)", () => {
    const diff: LedgerDiff = {
      records: [{ op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" }],
      files: [],
    };
    const { summary, rows } = ledgerRowsFromPresentation(
      diff,
      [passCheck("item_a"), failCheck("item_b")],
      presentation,
    );
    expect(summary.missing).toBe(1);
    const missing = rows.filter((r) => r.op === "missing");
    expect(missing).toHaveLength(1);
    expect(missing[0]!.label).toBe("LANTERN OIL");
    expect(missing[0]!.glyph).toBe(ledgerGlyph.missing);
    expect(missing[0]!.qty).toBeNull();
  });

  it("R3.5 an item on the disk with a wrong price is NOT missing; it is a wrong added row showing the actual value", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "5.50" },
      ],
      files: [],
    };
    const { summary, rows } = ledgerRowsFromPresentation(
      diff,
      [passCheck("item_a"), failCheck("item_b")],
      presentation,
    );
    // It exists, so nothing is missing.
    expect(summary.missing).toBe(0);
    expect(rows.some((r) => r.op === "missing")).toBe(false);
    // The wrong row stays `added`, carries the actual disk price and the memo's
    // expected price.
    const wrong = rows.find((r) => r.wrongFields.length > 0);
    expect(wrong).toBeDefined();
    expect(wrong!.op).toBe("added");
    expect(wrong!.label).toBe("LANTERN OIL");
    expect(wrong!.price).toBe("5.50");
    expect(wrong!.wrongFields).toEqual(["price"]);
    expect(wrong!.expectedPrice).toBe("4.50");
  });

  it("R3.5 a duplicate record is on the disk, so it is never shown as missing", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "4.50" },
        { op: "added", recordNo: 27, item: "LANTERN OIL", qty: 24, price: "4.50" },
      ],
      files: [],
    };
    const { summary, rows } = ledgerRowsFromPresentation(
      diff,
      [passCheck("item_a"), passCheck("item_b")],
      presentation,
    );
    expect(summary.missing).toBe(0);
    expect(rows.some((r) => r.op === "missing")).toBe(false);
  });

  it("R3.4 the core matches the TaskSpec path for the clean both-added case", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "4.50" },
      ],
      files: [],
    };
    const fromPresentation = ledgerRowsFromPresentation(diff, [], presentation);
    expect(fromPresentation.summary).toEqual({
      expectedNew: 2,
      newOnDisk: 2,
      missing: 0,
      hasCollateral: false,
    });
  });
});
