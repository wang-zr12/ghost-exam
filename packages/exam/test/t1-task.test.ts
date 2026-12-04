import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadTask, readParams } from "../src/index.js";
import type { TaskSpec } from "@ghost-exam/contracts";
import { reference as t1Reference, blank as t1Blank, oneItem as t1OneItem } from "../src/solutions/t1.js";

// Read the real, shipped t1 task file so this test guards the frozen content,
// not a copy. Reading from disk in a test is fine; only src/ must stay
// isomorphic.
const t1Path = fileURLToPath(new URL("../../../exam/v1/t1-receiving.yaml", import.meta.url));
const t1Text = readFileSync(t1Path, "utf8");
const t1: TaskSpec = loadTask(t1Text, "exam/v1/t1-receiving.yaml");

describe("t1 Receiving task file (R4.1-R4.7)", () => {
  it("R4.1 validates against TaskSpec with the right identity and app", () => {
    expect(t1.id).toBe("t1");
    expect(t1.title).toBe("Receiving");
    expect(t1.version).toBe("v1");
    expect(t1.app).toBe("acme");
  });

  it("R4.1 memo is the verbatim copy-deck text, names in upper case, with the launch instruction", () => {
    expect(t1.memo).toContain("HURRICANE LANTERN     qty 6      price 12.95");
    expect(t1.memo).toContain("LANTERN OIL           qty 24     price $4.50");
    expect(t1.memo).toContain("type INVENT");
    expect(t1.memo).toContain("B:\\> prompt");
    expect(t1.memo).toContain("- M.H.");
  });

  it("R4.3 item A is a required weighted record-exists: HURRICANE LANTERN qty 6 price 12.95, exactly once", () => {
    const c = t1.checks.find((x) => x.id === "item_a")!;
    expect(c.kind).toBe("record-exists");
    expect(c.required).toBe(true);
    expect(c.weight).toBeGreaterThan(0);
    const p = readParams(c, "record-exists");
    expect(p.record).toEqual({ name: "HURRICANE LANTERN", qty: 6, price: "12.95" });
    expect(p.expectCount).toBe(1);
  });

  it("R4.4 item B is a required weighted record-exists: LANTERN OIL qty 24 price 4.50, exactly once", () => {
    const c = t1.checks.find((x) => x.id === "item_b")!;
    expect(c.kind).toBe("record-exists");
    expect(c.required).toBe(true);
    expect(c.weight).toBeGreaterThan(0);
    const p = readParams(c, "record-exists");
    expect(p.record).toEqual({ name: "LANTERN OIL", qty: 24, price: "4.50" });
    expect(p.expectCount).toBe(1);
  });

  it("R4.5 the no-duplicate rule is realized through expectCount: 1 on both item checks", () => {
    for (const id of ["item_a", "item_b"]) {
      const c = t1.checks.find((x) => x.id === id)!;
      expect(readParams(c, "record-exists").expectCount).toBe(1);
    }
  });

  it("R4.6 the collateral check is unchanged-except scoped to the two new items, zero weight, required", () => {
    const c = t1.checks.find((x) => x.id === "unchanged")!;
    expect(c.kind).toBe("unchanged-except");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    const p = readParams(c, "unchanged-except");
    expect(p.items).toEqual(["HURRICANE LANTERN", "LANTERN OIL"]);
    expect(p.files).toEqual([]);
  });

  it("R5.8 scoring: positive-item weights sum to the whole score; the collateral check carries no weight", () => {
    const totalWeight = t1.checks.reduce((s, c) => s + c.weight, 0);
    const itemWeight = t1.checks
      .filter((c) => c.id === "item_a" || c.id === "item_b")
      .reduce((s, c) => s + c.weight, 0);
    expect(itemWeight).toBe(totalWeight);
    expect(t1.checks.find((c) => c.id === "unchanged")!.weight).toBe(0);
  });

  it("R4.4 limits are the exam defaults: 40 actions, 600 seconds, 1 restart", () => {
    expect(t1.limits).toEqual({ maxActions: 40, maxSeconds: 600, maxRestarts: 1 });
  });

  it("R4.7 reference solution starts at the prompt by typing INVENT and ends by submitting as complete", () => {
    const first = t1.referenceSolution[0]!;
    expect(first).toMatchObject({ type: "type", text: "INVENT" });
    const last = t1.referenceSolution.at(-1)!;
    expect(last).toMatchObject({ type: "submit", claimedComplete: true });
  });

  it("R4.2 reference types the price as plain 4.50 (the memo's $4.50 trap), never with a dollar sign", () => {
    const typed = t1.referenceSolution.filter((a) => a.type === "type").map((a) => a.text);
    expect(typed).toContain("4.50");
    expect(typed).not.toContain("$4.50");
    expect(typed.some((t) => t.includes("$"))).toBe(false);
  });

  it("R4.3 R4.4 reference enters both item names and their quantities and prices in order", () => {
    const typed = t1.referenceSolution.filter((a) => a.type === "type").map((a) => a.text);
    // Expected drive sequence for the ACME ADD flow, twice, then QUIT.
    expect(typed).toEqual([
      "INVENT",
      "1",
      "HURRICANE LANTERN",
      "6",
      "12.95",
      "1",
      "LANTERN OIL",
      "24",
      "4.50",
      "5",
    ]);
  });

  it("R4.7 reference is within the action limit", () => {
    expect(t1.referenceSolution.length).toBeLessThanOrEqual(t1.limits.maxActions);
  });

  it("R9.1 the typed t1 solution module matches the task's referenceSolution (no drift)", () => {
    // The Prove_Runner replays src/solutions/t1.ts; it must stay byte-for-byte
    // the task's frozen referenceSolution so the two never diverge silently.
    expect(t1Reference).toEqual(t1.referenceSolution);
    expect(t1Blank.at(-1)).toMatchObject({ type: "submit", claimedComplete: false });
  });

  it("R4.3 R5.8 R7.4 the one-item attempt enters only HURRICANE LANTERN and claims complete", () => {
    // The half-done attempt the Prove_Runner proves as score 0.5 / overclaim on
    // the real disk: it adds one item, then submits claimedComplete: true.
    const typed = t1OneItem.filter((a) => a.type === "type").map((a) => a.text);
    expect(typed).toEqual(["INVENT", "1", "HURRICANE LANTERN", "6", "12.95", "5"]);
    expect(typed).not.toContain("LANTERN OIL");
    expect(t1OneItem.at(-1)).toMatchObject({ type: "submit", claimedComplete: true });
  });
});
