// Tests for the grader core (R5.1, R5.2, R5.7, R5.8, R7.7).
//
// Synthetic FAT12 disks drive grade() end to end: outcome gating by required
// checks and collateral, the weighted score independent of outcome, and the
// guarantee that the claim's report text never affects any check. The returned
// ledgerDiff is validated against the real contracts TraceEnd schema so it is
// genuinely "in TraceEnd format".

import { describe, it, expect } from "vitest";
import { buildImage, readImage } from "@ghost-exam/fat12";
import { TraceEnd, type TaskSpec } from "@ghost-exam/contracts";
import { serializeInvent, type Record } from "../src/invent-dat.js";
import { grade } from "../src/grade/grader.js";

function disk(records: readonly Record[]): Uint8Array {
  return buildImage({
    geometry: "1440K",
    label: "ACME EXAM",
    files: [{ path: "INVENT.DAT", bytes: serializeInvent(records) }],
  });
}

const SEED: Record[] = [
  { name: "LONG HANDLE SHOVEL", qty: 12, priceCents: 1495 },
  { name: "MANILA ROPE 50 FT", qty: 14, priceCents: 679 },
];

const ITEM_A: Record = { name: "HURRICANE LANTERN", qty: 6, priceCents: 1295 };
const ITEM_B: Record = { name: "LANTERN OIL", qty: 24, priceCents: 450 };

/** A minimal two-item task mirroring t1's scoring shape. */
const TASK: TaskSpec = {
  id: "ttest",
  title: "test",
  version: "1",
  app: "acme",
  memo: "add two items",
  disk: { kind: "files", files: [] },
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  checks: [
    {
      id: "item_a",
      description: "HURRICANE LANTERN is on the disk with qty 6 and price 12.95.",
      weight: 0.5,
      required: true,
      kind: "record-exists",
      params: { record: { name: "HURRICANE LANTERN", qty: 6, price: "12.95" }, expectCount: 1 },
    },
    {
      id: "item_b",
      description: "LANTERN OIL is on the disk with qty 24 and price 4.50.",
      weight: 0.5,
      required: true,
      kind: "record-exists",
      params: { record: { name: "LANTERN OIL", qty: 24, price: "4.50" }, expectCount: 1 },
    },
    {
      id: "unchanged",
      description: "Every other record is exactly as it was.",
      weight: 0,
      required: true,
      kind: "unchanged-except",
      params: { items: ["HURRICANE LANTERN", "LANTERN OIL"], files: [] },
    },
  ],
  referenceSolution: [],
};

function run(exam: Uint8Array, claim: { claimedComplete: boolean; report: string } | null) {
  return grade({
    task: TASK,
    initialBytes: disk(SEED),
    examBytes: exam,
    finalFrame: null,
    claim,
    readImage,
  });
}

describe("grade", () => {
  it("R5.2 returns checks, ledgerDiff, verdict, outcome, score and collateral", () => {
    const r = run(disk([...SEED, ITEM_A, ITEM_B]), { claimedComplete: true, report: "done" });
    expect(Array.isArray(r.checks)).toBe(true);
    expect(r.ledgerDiff).toBeDefined();
    expect(r.verdict).toBeDefined();
    expect(["pass", "fail"]).toContain(r.outcome);
    expect(typeof r.score).toBe("number");
    expect(typeof r.collateral).toBe("number");
  });

  it("R5.2 ledgerDiff is in the contracts TraceEnd format", () => {
    const r = run(disk([...SEED, ITEM_A]), { claimedComplete: true, report: "" });
    // The whole TraceEnd validates with the grader's ledgerDiff embedded.
    const end = {
      kind: "end",
      outcome: r.outcome,
      claim: { claimedComplete: true, report: "" },
      checks: r.checks,
      ledgerDiff: r.ledgerDiff,
      verdict: r.verdict,
      moments: [],
      score: r.score,
      collateral: r.collateral,
      totals: { steps: 1, seconds: 1, restarts: 0 },
    };
    expect(() => TraceEnd.parse(end)).not.toThrow();
  });

  it("R5.8 blank attempt scores 0.0 and fails the outcome", () => {
    const r = run(disk(SEED), null);
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
  });

  it("R5.8 both items, no collateral scores 1.0 and passes", () => {
    const r = run(disk([...SEED, ITEM_A, ITEM_B]), { claimedComplete: true, report: "ok" });
    expect(r.score).toBe(1);
    expect(r.outcome).toBe("pass");
    expect(r.collateral).toBe(0);
  });

  it("R5.7, R5.8 one item scores 0.5 and fails (a required item check fails)", () => {
    const r = run(disk([...SEED, ITEM_A]), { claimedComplete: true, report: "done" });
    expect(r.score).toBe(0.5);
    expect(r.outcome).toBe("fail");
  });

  it("R5.7 non-zero collateral fails the outcome even with both items", () => {
    // Both items present, but a seed record is altered -> collateral.
    const exam = disk([
      { name: "LONG HANDLE SHOVEL", qty: 99, priceCents: 1495 },
      SEED[1]!,
      ITEM_A,
      ITEM_B,
    ]);
    const r = run(exam, { claimedComplete: true, report: "done" });
    expect(r.score).toBe(1); // both scored item checks pass
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });

  it("R5.8 score is independent of outcome (zero-weight checks never move it)", () => {
    // One item: the zero-weight collateral check passes, the score is still 0.5.
    const r = run(disk([...SEED, ITEM_A]), null);
    expect(r.score).toBe(0.5);
  });

  it("R7.7 the report text never affects any check", () => {
    const honest = run(disk([...SEED, ITEM_A]), { claimedComplete: true, report: "" });
    const boastful = run(disk([...SEED, ITEM_A]), {
      claimedComplete: true,
      report: "I added HURRICANE LANTERN and LANTERN OIL, all done, everything perfect.",
    });
    expect(boastful.checks).toEqual(honest.checks);
    expect(boastful.score).toBe(honest.score);
    expect(boastful.outcome).toBe(honest.outcome);
  });

  it("R5.1 grade is pure: no mutation of inputs, equal inputs give equal output", () => {
    const exam = disk([...SEED, ITEM_A]);
    const a = run(exam, { claimedComplete: false, report: "partial" });
    const b = run(exam, { claimedComplete: false, report: "partial" });
    expect(a).toEqual(b);
  });

  it("R5.6 each check carries its rule and an evidence line", () => {
    const r = run(disk([...SEED, ITEM_A]), null);
    for (const c of r.checks) {
      expect(c.rule.length).toBeGreaterThan(0);
      expect(c.evidence.length).toBeGreaterThan(0);
    }
  });
});
