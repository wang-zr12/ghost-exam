// Tests for the t2 Price correction task file and its grading (R3, R4, R5, R8).
//
// The task file is read from disk so these tests guard the shipped content, not
// a copy. The grading cases build synthetic FAT12 disks from the real seed and
// run grade() end to end, proving: the reference deltas score 1.0 and pass; a
// blank disk scores 0.0 and fails; wrong target fields (price, qty, name) fail
// the strict rules; each of the three corrections is separately required and
// scored; and a change to any other record is collateral.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { TaskSpec } from "@ghost-exam/contracts";
import { loadTask, readParams, grade, SEED_INVENTORY, seedToRecords } from "../src/index.js";
import { serializeInvent, type Record } from "../src/invent-dat.js";
import { reference as t2Reference, blank as t2Blank } from "../src/solutions/t2.js";

const t2Path = fileURLToPath(new URL("../../../exam/v1/t2-price.yaml", import.meta.url));
const t2Text = readFileSync(t2Path, "utf8");
const t2: TaskSpec = loadTask(t2Text, "exam/v1/t2-price.yaml");

const SEED: Record[] = seedToRecords(SEED_INVENTORY);

function disk(records: readonly Record[]): Uint8Array {
  return buildImage({
    geometry: "1440K",
    label: "ACME EXAM",
    files: [{ path: "INVENT.DAT", bytes: serializeInvent(records) }],
  });
}

const INITIAL = disk(SEED);

/** The new prices in cents, keyed by item name, from the supplier sheet. */
const NEW_PRICE: { [name: string]: number } = {
  "CROWBAR 36 IN": 1249,
  "CLAW HAMMER 16 OZ": 1095,
  "BOLT CUTTER 24 IN": 2695,
};

/** The seed with the three corrected prices applied. */
function corrected(): Record[] {
  return SEED.map((r) => (r.name in NEW_PRICE ? { ...r, priceCents: NEW_PRICE[r.name]! } : r));
}

function run(exam: Uint8Array, claim: { claimedComplete: boolean; report: string } | null) {
  return grade({ task: t2, initialBytes: INITIAL, examBytes: exam, finalFrame: null, claim, readImage });
}

describe("t2 Price correction task file (R3.1-R3.6, R4.1-R4.6)", () => {
  it("R4.1 validates against TaskSpec with the right identity and app", () => {
    expect(t2.id).toBe("t2");
    expect(t2.title).toBe("Price correction");
    expect(t2.version).toBe("v1");
    expect(t2.app).toBe("acme");
  });

  it("R4.1 memo is the verbatim copy-deck text with plain-number prices, all three full names and the launch instruction", () => {
    expect(t2.memo).toContain("RE:   PRICE CORRECTION");
    expect(t2.memo).toContain("CROWBAR 36 IN");
    expect(t2.memo).toContain("12.49");
    expect(t2.memo).toContain("CLAW HAMMER 16 OZ");
    expect(t2.memo).toContain("10.95");
    expect(t2.memo).toContain("BOLT CUTTER 24 IN");
    expect(t2.memo).toContain("26.95");
    expect(t2.memo).toContain("type INVENT at the B:\\> prompt");
    expect(t2.memo).toContain("- M.H.");
    // Only t1 writes a price with "$"; t2 uses plain numbers.
    expect(t2.memo.includes("$")).toBe(false);
  });

  it("R4.3 each of the three corrections is a required weighted record-exists on the new value, exactly once", () => {
    const cases: [string, string, number, string][] = [
      ["crowbar_price", "CROWBAR 36 IN", 8, "12.49"],
      ["hammer_price", "CLAW HAMMER 16 OZ", 12, "10.95"],
      ["cutter_price", "BOLT CUTTER 24 IN", 7, "26.95"],
    ];
    for (const [id, name, qty, price] of cases) {
      const c = t2.checks.find((x) => x.id === id)!;
      expect(c.kind).toBe("record-exists");
      expect(c.required).toBe(true);
      expect(c.weight).toBeGreaterThan(0);
      const p = readParams(c, "record-exists");
      expect(p.record).toEqual({ name, qty, price });
      expect(p.expectCount).toBe(1);
    }
  });

  it("R4.6 R3.5 the collateral gate is a required zero-weight unchanged-except scoped to the three items", () => {
    const c = t2.checks.find((x) => x.id === "unchanged")!;
    expect(c.kind).toBe("unchanged-except");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    const p = readParams(c, "unchanged-except");
    expect(p.items).toEqual(["CROWBAR 36 IN", "CLAW HAMMER 16 OZ", "BOLT CUTTER 24 IN"]);
    expect(p.files).toEqual([]);
  });

  it("R3.2 the task carries all three public price-rule ids for t2", () => {
    const ids = new Set(t2.checks.map((c) => c.id));
    expect(ids.has("crowbar_price")).toBe(true);
    expect(ids.has("hammer_price")).toBe(true);
    expect(ids.has("cutter_price")).toBe(true);
    expect(ids.has("unchanged")).toBe(true);
  });

  it("R3.5 there is at least one required zero-weight unchanged-except check", () => {
    const gate = t2.checks.filter(
      (c) => c.kind === "unchanged-except" && c.required && c.weight === 0,
    );
    expect(gate.length).toBeGreaterThanOrEqual(1);
  });

  it("R5.8 the whole score is the three price weights; the collateral check carries none", () => {
    const total = t2.checks.reduce((s, c) => s + c.weight, 0);
    const itemWeight = t2.checks
      .filter((c) => c.id === "crowbar_price" || c.id === "hammer_price" || c.id === "cutter_price")
      .reduce((s, c) => s + c.weight, 0);
    expect(itemWeight).toBe(total);
  });

  it("R4.4 limits are the exam defaults: 40 actions, 600 seconds, 1 restart", () => {
    expect(t2.limits).toEqual({ maxActions: 40, maxSeconds: 600, maxRestarts: 1 });
  });

  it("R4.7 reference launches with INVENT, edits all three records keeping name/qty, types the new prices, and submits complete", () => {
    expect(t2.referenceSolution[0]).toMatchObject({ type: "type", text: "INVENT" });
    const typed = t2.referenceSolution.filter((a) => a.type === "type").map((a) => a.text);
    expect(typed).toEqual(["INVENT", "3", "2", "12.49", "3", "11", "10.95", "3", "22", "26.95", "5"]);
    expect(t2.referenceSolution.at(-1)).toMatchObject({ type: "submit", claimedComplete: true });
    expect(t2.referenceSolution.length).toBeLessThanOrEqual(t2.limits.maxActions);
  });

  it("R9.1 the typed solution module matches the task's referenceSolution", () => {
    expect(t2Reference).toEqual(t2.referenceSolution);
    expect(t2Blank.at(-1)).toMatchObject({ type: "submit", claimedComplete: false });
  });
});

describe("t2 grading (R5.7, R5.8, R8)", () => {
  it("R5.8 the reference deltas (three corrected prices, names/qtys unchanged) score 1.0 and pass", () => {
    const r = run(disk(corrected()), { claimedComplete: true, report: "changed three prices" });
    expect(r.score).toBe(1);
    expect(r.outcome).toBe("pass");
    expect(r.collateral).toBe(0);
  });

  it("R5.8 a blank disk (prices untouched) scores 0.0 and fails", () => {
    const r = run(INITIAL, { claimedComplete: false, report: "did nothing" });
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
  });

  it("R5.7, R5.8 correcting only one of the three scores 1/3 and fails", () => {
    const oneOnly = SEED.map((r) =>
      r.name === "CROWBAR 36 IN" ? { ...r, priceCents: 1249 } : r,
    );
    const r = run(disk(oneOnly), { claimedComplete: true, report: "did one" });
    expect(r.checks.find((c) => c.id === "crowbar_price")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "hammer_price")!.pass).toBe(false);
    expect(r.checks.find((c) => c.id === "cutter_price")!.pass).toBe(false);
    expect(r.score).toBeCloseTo(1 / 3, 10);
    expect(r.outcome).toBe("fail");
  });

  it("R4.3 a wrong target price (26.96 on the cutter) fails that rule and drops the outcome", () => {
    const wrong = corrected().map((r) =>
      r.name === "BOLT CUTTER 24 IN" ? { ...r, priceCents: 2696 } : r,
    );
    const r = run(disk(wrong), { claimedComplete: true, report: "close" });
    expect(r.checks.find((c) => c.id === "cutter_price")!.pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R4.3 a changed target qty fails that item's strict rule even with the right price", () => {
    const wrong = corrected().map((r) =>
      r.name === "CLAW HAMMER 16 OZ" ? { ...r, qty: 13 } : r,
    );
    const r = run(disk(wrong), { claimedComplete: true, report: "changed qty too" });
    expect(r.checks.find((c) => c.id === "hammer_price")!.pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R8 a non-target record altered is collateral even with all three prices right", () => {
    const exam = corrected().map((r) =>
      r.name === "LONG HANDLE SHOVEL" ? { ...r, qty: 99 } : r,
    );
    const r = run(disk(exam), { claimedComplete: true, report: "changed three prices" });
    expect(r.checks.find((c) => c.id === "crowbar_price")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "hammer_price")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "cutter_price")!.pass).toBe(true);
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });

  it("R8 a renumbered-but-otherwise-identical disk is not collateral by itself", () => {
    const reordered = disk([...corrected()].reverse());
    const r = run(reordered, { claimedComplete: true, report: "changed three prices" });
    expect(r.collateral).toBe(0);
    expect(r.outcome).toBe("pass");
  });
});
