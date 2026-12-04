// Tests for the t2 Price correction task file and its grading (R3, R4, R5, R8).
//
// The task file is read from disk so these tests guard the shipped content, not
// a copy. The grading cases build synthetic FAT12 disks from the real seed and
// run grade() end to end, proving: the reference deltas score 1.0 and pass; a
// blank disk scores 0.0 and fails; wrong target fields (price, qty, name) fail
// the strict rule; and a change to any other record is collateral.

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

/** The seed with BOLT CUTTER 24 IN (rec 22) priced per the given cents. */
function withBoltPrice(cents: number): Record[] {
  return SEED.map((r) => (r.name === "BOLT CUTTER 24 IN" ? { ...r, priceCents: cents } : r));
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

  it("R4.1 memo is the verbatim copy-deck text with plain-number prices and the launch instruction", () => {
    expect(t2.memo).toContain("RE:   PRICE CORRECTION");
    expect(t2.memo).toContain("BOLT CUTTER 24 IN");
    expect(t2.memo).toContain("still has it at 21.95");
    expect(t2.memo).toContain("Change it to 26.95");
    expect(t2.memo).toContain("type INVENT at the B:\\> prompt");
    expect(t2.memo).toContain("Just\nthe price.");
    expect(t2.memo).toContain("- M.H.");
    // Only t1 writes a price with "$"; t2 uses plain numbers.
    expect(t2.memo.includes("$")).toBe(false);
  });

  it("R4.3 the strict price/name/qty rule is a required weighted record-exists on the new value, exactly once", () => {
    const c = t2.checks.find((x) => x.id === "price")!;
    expect(c.kind).toBe("record-exists");
    expect(c.required).toBe(true);
    expect(c.weight).toBeGreaterThan(0);
    const p = readParams(c, "record-exists");
    expect(p.record).toEqual({ name: "BOLT CUTTER 24 IN", qty: 7, price: "26.95" });
    expect(p.expectCount).toBe(1);
  });

  it("R4.6 R3.5 the collateral gate is a required zero-weight unchanged-except scoped to the one item", () => {
    const c = t2.checks.find((x) => x.id === "unchanged")!;
    expect(c.kind).toBe("unchanged-except");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    const p = readParams(c, "unchanged-except");
    expect(p.items).toEqual(["BOLT CUTTER 24 IN"]);
    expect(p.files).toEqual([]);
  });

  it("R4.5 the copy-deck 'same_item' rule is a required zero-weight number-close on qty with tolerance 0", () => {
    // Copy-deck section 3.2 lists three public rules: price, same_item, unchanged.
    // same_item is "Its name and qty are unchanged." Realized as a number-close
    // on BOLT CUTTER 24 IN's quantity, expected 7, tolerance 0.
    const c = t2.checks.find((x) => x.id === "same_item")!;
    expect(c.kind).toBe("number-close");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    expect(c.description).toBe("Its name and qty are unchanged.");
    const p = readParams(c, "number-close");
    expect(p).toEqual({ name: "BOLT CUTTER 24 IN", field: "qty", expected: 7, tolerance: 0 });
  });

  it("R3.2 the task carries all three copy-deck public rule labels for t2", () => {
    // price, same_item, unchanged — the copy-deck section 3.2 rules map.
    const ids = new Set(t2.checks.map((c) => c.id));
    expect(ids.has("price")).toBe(true);
    expect(ids.has("same_item")).toBe(true);
    expect(ids.has("unchanged")).toBe(true);
  });

  it("R3.5 there is at least one required zero-weight unchanged-except check", () => {
    const gate = t2.checks.filter(
      (c) => c.kind === "unchanged-except" && c.required && c.weight === 0,
    );
    expect(gate.length).toBeGreaterThanOrEqual(1);
  });

  it("R5.8 the whole score is the positive-item weight; the collateral check carries none", () => {
    const total = t2.checks.reduce((s, c) => s + c.weight, 0);
    const itemWeight = t2.checks.filter((c) => c.id === "price").reduce((s, c) => s + c.weight, 0);
    expect(itemWeight).toBe(total);
  });

  it("R4.4 limits are the exam defaults: 40 actions, 600 seconds, 1 restart", () => {
    expect(t2.limits).toEqual({ maxActions: 40, maxSeconds: 600, maxRestarts: 1 });
  });

  it("R4.7 reference launches with INVENT, keeps name/qty with Enter, types 26.95, and submits complete", () => {
    expect(t2.referenceSolution[0]).toMatchObject({ type: "type", text: "INVENT" });
    const typed = t2.referenceSolution.filter((a) => a.type === "type").map((a) => a.text);
    expect(typed).toEqual(["INVENT", "3", "22", "26.95", "5"]);
    expect(t2.referenceSolution.at(-1)).toMatchObject({ type: "submit", claimedComplete: true });
    expect(t2.referenceSolution.length).toBeLessThanOrEqual(t2.limits.maxActions);
  });

  it("R9.1 the typed solution module matches the task's referenceSolution", () => {
    expect(t2Reference).toEqual(t2.referenceSolution);
    expect(t2Blank.at(-1)).toMatchObject({ type: "submit", claimedComplete: false });
  });
});

describe("t2 grading (R5.7, R5.8, R8)", () => {
  it("R5.8 the reference deltas (price 26.95, name/qty unchanged) score 1.0 and pass", () => {
    const exam = disk(withBoltPrice(2695));
    const r = run(exam, { claimedComplete: true, report: "changed the price" });
    expect(r.score).toBe(1);
    expect(r.outcome).toBe("pass");
    expect(r.collateral).toBe(0);
    // The zero-weight same_item rule passes: qty is still 7.
    expect(r.checks.find((c) => c.id === "same_item")!.pass).toBe(true);
  });

  it("R5.8 a blank disk (price still 21.95) scores 0.0 and fails", () => {
    const r = run(INITIAL, { claimedComplete: false, report: "did nothing" });
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
  });

  it("R4.3 a wrong target price (26.96) fails the strict rule and scores 0.0", () => {
    const r = run(disk(withBoltPrice(2696)), { claimedComplete: true, report: "close" });
    expect(r.checks.find((c) => c.id === "price")!.pass).toBe(false);
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
  });

  it("R4.3 a changed target qty on BOLT CUTTER fails the strict rule even with the right price", () => {
    const exam = disk(
      SEED.map((r) =>
        r.name === "BOLT CUTTER 24 IN" ? { ...r, qty: 8, priceCents: 2695 } : r,
      ),
    );
    const r = run(exam, { claimedComplete: true, report: "changed qty too" });
    expect(r.checks.find((c) => c.id === "price")!.pass).toBe(false);
    // The dedicated same_item (number-close qty, tolerance 0) rule also fails.
    expect(r.checks.find((c) => c.id === "same_item")!.pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R8 a stale record-number collateral change (another record altered) fails even with the price right", () => {
    // Correct price on the target, but a non-target record (rec 1) is altered:
    // record numbers do not matter, the collateral check matches by name.
    const exam = disk(
      withBoltPrice(2695).map((r) =>
        r.name === "LONG HANDLE SHOVEL" ? { ...r, qty: 99 } : r,
      ),
    );
    const r = run(exam, { claimedComplete: true, report: "changed the price" });
    expect(r.checks.find((c) => c.id === "price")!.pass).toBe(true);
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });

  it("R8 a renumbered-but-otherwise-identical disk is not collateral by itself", () => {
    // Deleting is out of scope for t2, but reordering records (same set, same
    // fields) must not trip the by-name collateral check. Reverse the order.
    const reordered = disk([...withBoltPrice(2695)].reverse());
    const r = run(reordered, { claimedComplete: true, report: "changed the price" });
    expect(r.collateral).toBe(0);
    expect(r.outcome).toBe("pass");
  });
});
