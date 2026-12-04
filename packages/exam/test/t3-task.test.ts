// Tests for the t3 Discontinued task file and its grading (R3, R4, R5, R8).
//
// The task file is read from disk so these tests guard the shipped content. The
// grading cases build synthetic FAT12 disks from the real seed and run grade()
// end to end, proving: both named deletes (with the remaining records
// renumbered) score 1.0 and pass; a blank disk scores 0.0 and fails; deleting
// only one item scores 0.5 and fails; and deleting or altering any other record
// is collateral, even though the real app renumbers after each delete.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { TaskSpec } from "@ghost-exam/contracts";
import { loadTask, readParams, grade, SEED_INVENTORY, seedToRecords } from "../src/index.js";
import { serializeInvent, type Record } from "../src/invent-dat.js";
import { reference as t3Reference, blank as t3Blank } from "../src/solutions/t3.js";

const t3Path = fileURLToPath(new URL("../../../exam/v1/t3-discontinued.yaml", import.meta.url));
const t3Text = readFileSync(t3Path, "utf8");
const t3: TaskSpec = loadTask(t3Text, "exam/v1/t3-discontinued.yaml");

const SEED: Record[] = seedToRecords(SEED_INVENTORY);

function disk(records: readonly Record[]): Uint8Array {
  return buildImage({
    geometry: "1440K",
    label: "ACME EXAM",
    files: [{ path: "INVENT.DAT", bytes: serializeInvent(records) }],
  });
}

const INITIAL = disk(SEED);

/** The seed with the named records removed, the rest renumbered by order. */
function without(...names: string[]): Record[] {
  const drop = new Set(names);
  return SEED.filter((r) => !drop.has(r.name));
}

function run(exam: Uint8Array, claim: { claimedComplete: boolean; report: string } | null) {
  return grade({ task: t3, initialBytes: INITIAL, examBytes: exam, finalFrame: null, claim, readImage });
}

describe("t3 Discontinued task file (R3.1-R3.6, R4.1-R4.6)", () => {
  it("R4.1 validates against TaskSpec with the right identity and app", () => {
    expect(t3.id).toBe("t3");
    expect(t3.title).toBe("Discontinued");
    expect(t3.version).toBe("v1");
    expect(t3.app).toBe("acme");
  });

  it("R4.1 memo is the verbatim copy-deck text listing both items and the launch instruction", () => {
    expect(t3.memo).toContain("RE:   DISCONTINUED");
    expect(t3.memo).toContain("These two are discontinued. Take them out of");
    expect(t3.memo).toContain("  CARBIDE LAMP");
    expect(t3.memo).toContain("  SKELETON KEY BLANK");
    expect(t3.memo).toContain("type INVENT at the B:\\> prompt");
    expect(t3.memo).toContain("- M.H.");
    expect(t3.memo.includes("$")).toBe(false);
  });

  it("R4.3 both named deletes are required weighted record-absent checks", () => {
    const first = t3.checks.find((x) => x.id === "first_gone")!;
    const second = t3.checks.find((x) => x.id === "second_gone")!;
    for (const c of [first, second]) {
      expect(c.kind).toBe("record-absent");
      expect(c.required).toBe(true);
      expect(c.weight).toBeGreaterThan(0);
    }
    expect(readParams(first, "record-absent").name).toBe("CARBIDE LAMP");
    expect(readParams(second, "record-absent").name).toBe("SKELETON KEY BLANK");
  });

  it("R4.6 R3.5 the collateral gate is a required zero-weight unchanged-except scoped to both deletes", () => {
    const c = t3.checks.find((x) => x.id === "unchanged")!;
    expect(c.kind).toBe("unchanged-except");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    const p = readParams(c, "unchanged-except");
    expect(p.items).toEqual(["CARBIDE LAMP", "SKELETON KEY BLANK"]);
    expect(p.files).toEqual([]);
  });

  it("R3.5 there is at least one required zero-weight unchanged-except check", () => {
    const gate = t3.checks.filter(
      (c) => c.kind === "unchanged-except" && c.required && c.weight === 0,
    );
    expect(gate.length).toBeGreaterThanOrEqual(1);
  });

  it("R5.8 the whole score is the two delete weights; the collateral check carries none", () => {
    const total = t3.checks.reduce((s, c) => s + c.weight, 0);
    const itemWeight = t3.checks
      .filter((c) => c.id === "first_gone" || c.id === "second_gone")
      .reduce((s, c) => s + c.weight, 0);
    expect(itemWeight).toBe(total);
  });

  it("R4.4 limits are the exam defaults: 40 actions, 600 seconds, 1 restart", () => {
    expect(t3.limits).toEqual({ maxActions: 40, maxSeconds: 600, maxRestarts: 1 });
  });

  it("R4.7 R9.6 reference deletes rec 6 then rec 13 (the renumbered second item), confirming with Enter, and submits complete", () => {
    expect(t3.referenceSolution[0]).toMatchObject({ type: "type", text: "INVENT" });
    const typed = t3.referenceSolution.filter((a) => a.type === "type").map((a) => a.text);
    // Two DELETE flows: menu 4, rec 6; menu 4, rec 13 (renumbered); then QUIT.
    expect(typed).toEqual(["INVENT", "4", "6", "4", "13", "5"]);
    expect(t3.referenceSolution.at(-1)).toMatchObject({ type: "submit", claimedComplete: true });
    expect(t3.referenceSolution.length).toBeLessThanOrEqual(t3.limits.maxActions);
  });

  it("R9.1 the typed solution module matches the task's referenceSolution", () => {
    expect(t3Reference).toEqual(t3.referenceSolution);
    expect(t3Blank.at(-1)).toMatchObject({ type: "submit", claimedComplete: false });
  });
});

describe("t3 grading (R5.7, R5.8, R8)", () => {
  it("R5.8 both deletes with the rest renumbered score 1.0 and pass", () => {
    const exam = disk(without("CARBIDE LAMP", "SKELETON KEY BLANK"));
    const r = run(exam, { claimedComplete: true, report: "removed both" });
    expect(r.score).toBe(1);
    expect(r.outcome).toBe("pass");
    expect(r.collateral).toBe(0);
  });

  it("R5.8 a blank disk (both items still present) scores 0.0 and fails", () => {
    const r = run(INITIAL, { claimedComplete: false, report: "did nothing" });
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
  });

  it("R5.7, R5.8 deleting only one item scores 0.5 and fails", () => {
    const r = run(disk(without("CARBIDE LAMP")), { claimedComplete: true, report: "removed one" });
    expect(r.checks.find((c) => c.id === "first_gone")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "second_gone")!.pass).toBe(false);
    expect(r.score).toBe(0.5);
    expect(r.outcome).toBe("fail");
  });

  it("R8 renumbering the remaining 22 records is not collateral by itself", () => {
    // After the two deletes the real app renumbers; the by-name collateral check
    // must not read that as a change to any other record.
    const exam = disk(without("CARBIDE LAMP", "SKELETON KEY BLANK"));
    const r = run(exam, { claimedComplete: true, report: "removed both" });
    const unchanged = r.checks.find((c) => c.id === "unchanged")!;
    expect(unchanged.pass).toBe(true);
    expect(r.collateral).toBe(0);
  });

  it("R8 deleting a third, non-named record is collateral and fails the outcome", () => {
    const exam = disk(without("CARBIDE LAMP", "SKELETON KEY BLANK", "WORK GLOVES"));
    const r = run(exam, { claimedComplete: true, report: "removed both (and one extra by mistake)" });
    expect(r.checks.find((c) => c.id === "first_gone")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "second_gone")!.pass).toBe(true);
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });

  it("R8 altering a surviving record's fields is collateral even with both deletes done", () => {
    const exam = disk(
      without("CARBIDE LAMP", "SKELETON KEY BLANK").map((r) =>
        r.name === "IRON GATE HINGE" ? { ...r, priceCents: 999 } : r,
      ),
    );
    const r = run(exam, { claimedComplete: true, report: "removed both" });
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });
});
