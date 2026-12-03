// Tests for the per-kind check evaluators (R5.3, R5.4, R5.5, R5.6, R4.5).
//
// Each kind is exercised pass and fail against real FAT12 images built with
// @ghost-exam/fat12, so the evaluators see the same bytes the grader sees. Data
// checks read INVENT.DAT and files from the exam image, never from the frame
// (R5.4); only `screen-at-prompt` reads the final frame (R5.5). Every result's
// evidence string is asserted (R5.6).

import { describe, it, expect } from "vitest";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { FileEntry } from "@ghost-exam/fat12";
import type { Frame, TaskSpec } from "@ghost-exam/contracts";
import { serializeInvent, type Record } from "../src/invent-dat.js";
import { evaluateCheck } from "../src/grade/checks.js";

type Check = TaskSpec["checks"][number];

const ASCII = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0x7f;
  return out;
};

/** Build a 1.44M image holding INVENT.DAT plus any extra files. */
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
];

/** A blank 25x80 frame with the cursor on a given last-line prompt. */
function frameWithLastLine(text: string): Frame {
  const rows = Array.from({ length: 25 }, () => " ".repeat(80));
  rows[24] = (text + " ".repeat(80)).slice(0, 80);
  return { rows, cursor: { row: 24, col: text.length } };
}

function check(partial: Partial<Check> & Pick<Check, "kind" | "params">): Check {
  return {
    id: partial.id ?? "c1",
    description: partial.description ?? "a rule",
    weight: partial.weight ?? 1,
    required: partial.required ?? true,
    kind: partial.kind,
    params: partial.params,
  };
}

const INITIAL = disk(BASE);

function evalOn(c: Check, examBytes: Uint8Array, finalFrame: Frame | null = null) {
  return evaluateCheck({
    check: c,
    initialBytes: INITIAL,
    examBytes,
    finalFrame,
    readImage,
  });
}

describe("evaluateCheck", () => {
  describe("record-exists (R5.3, R5.4, R4.5)", () => {
    const c = check({
      kind: "record-exists",
      description: "HURRICANE LANTERN is on the disk with qty 6 and price 12.95.",
      params: { record: { name: "HURRICANE LANTERN", qty: 6, price: "12.95" }, expectCount: 1 },
    });

    it("R5.3 passes when exactly one matching record exists", () => {
      const exam = disk([...BASE, { name: "HURRICANE LANTERN", qty: 6, priceCents: 1295 }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(true);
      expect(r.evidence).toContain("HURRICANE LANTERN");
      expect(r.evidence).toContain("12.95");
    });

    it("R4.5 fails on zero matches with a missing-record evidence line", () => {
      const r = evalOn(c, disk(BASE));
      expect(r.pass).toBe(false);
      expect(r.evidence).toBe("INVENT.DAT has no record named HURRICANE LANTERN");
    });

    it("R4.5 fails on a duplicate (expectCount 1, two matches)", () => {
      const exam = disk([
        ...BASE,
        { name: "HURRICANE LANTERN", qty: 6, priceCents: 1295 },
        { name: "HURRICANE LANTERN", qty: 6, priceCents: 1295 },
      ]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toBe("HURRICANE LANTERN appears 2 times");
    });

    it("R5.6 fails when the record exists but a field is wrong", () => {
      const exam = disk([...BASE, { name: "HURRICANE LANTERN", qty: 9, priceCents: 1295 }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("memo: 6, 12.95");
      expect(r.evidence).toContain(", 9,");
    });

    it("R5.4 reads the disk, not the frame (a frame claiming success does not pass)", () => {
      const r = evalOn(c, disk(BASE), frameWithLastLine("HURRICANE LANTERN SAVED OK"));
      expect(r.pass).toBe(false);
    });
  });

  describe("record-absent (R5.3)", () => {
    const c = check({
      kind: "record-absent",
      description: "MANILA ROPE 50 FT is no longer on the disk.",
      params: { name: "MANILA ROPE 50 FT" },
    });

    it("R5.3 passes when the record is gone", () => {
      const r = evalOn(c, disk([BASE[0]!]));
      expect(r.pass).toBe(true);
      expect(r.evidence).toContain("no record named MANILA ROPE 50 FT");
    });

    it("R5.3 fails when the record is still present", () => {
      const r = evalOn(c, disk(BASE));
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("still has a record named MANILA ROPE 50 FT");
    });
  });

  describe("number-close (R5.3, R5.4)", () => {
    const c = check({
      kind: "number-close",
      description: "BOLT CUTTER price is about 24.95.",
      params: { name: "BOLT CUTTER", field: "price", expected: 24.95, tolerance: 0 },
    });

    it("R5.3 passes within tolerance", () => {
      const exam = disk([...BASE, { name: "BOLT CUTTER", qty: 7, priceCents: 2495 }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(true);
      expect(r.evidence).toContain("24.95");
    });

    it("R5.3 fails outside tolerance", () => {
      const exam = disk([...BASE, { name: "BOLT CUTTER", qty: 7, priceCents: 2195 }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("not within");
    });

    it("R5.3 fails with a no-record evidence line when the record is absent", () => {
      const r = evalOn(c, disk(BASE));
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("no record named BOLT CUTTER");
    });

    it("R5.4 qty field compares the integer quantity", () => {
      const q = check({
        kind: "number-close",
        description: "qty near 10",
        params: { name: "WIDGET", field: "qty", expected: 10, tolerance: 1 },
      });
      const exam = disk([...BASE, { name: "WIDGET", qty: 11, priceCents: 100 }]);
      expect(evalOn(q, exam).pass).toBe(true);
      const exam2 = disk([...BASE, { name: "WIDGET", qty: 12, priceCents: 100 }]);
      expect(evalOn(q, exam2).pass).toBe(false);
    });
  });

  describe("file-equals (R5.3, R5.4)", () => {
    const c = check({
      kind: "file-equals",
      description: "BACKUP/INV1031.DAT equals INVENT.DAT.",
      params: { path: "BACKUP/INV1031.DAT", base64: btoa("HELLO WORLD") },
    });

    it("R5.3 passes when bytes match", () => {
      const exam = disk(BASE, [{ path: "BACKUP/INV1031.DAT", bytes: ASCII("HELLO WORLD") }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(true);
      expect(r.evidence).toContain("BACKUP/INV1031.DAT");
    });

    it("R5.3 fails when the file is missing", () => {
      const r = evalOn(c, disk(BASE));
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("not on the disk");
    });

    it("R5.3 fails when bytes differ", () => {
      const exam = disk(BASE, [{ path: "BACKUP/INV1031.DAT", bytes: ASCII("GOODBYE") }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("differs");
    });

    it("R5.3 supports a text param (CRLF expected)", () => {
      const t = check({
        kind: "file-equals",
        description: "NOTE.TXT equals a text",
        params: { path: "NOTE.TXT", text: "LINE ONE\r\nLINE TWO\r\n" },
      });
      const exam = disk(BASE, [{ path: "NOTE.TXT", bytes: ASCII("LINE ONE\r\nLINE TWO\r\n") }]);
      expect(evalOn(t, exam).pass).toBe(true);
    });
  });

  describe("file-lines-set (R5.3)", () => {
    const c = check({
      kind: "file-lines-set",
      description: "REORDER.TXT lists exactly the low-stock items.",
      params: { path: "REORDER.TXT", lines: ["FLASHLIGHT", "PUMPKIN KNIFE"] },
    });

    it("R5.3 passes when the line set matches regardless of order", () => {
      const exam = disk(BASE, [{ path: "REORDER.TXT", bytes: ASCII("PUMPKIN KNIFE\r\nFLASHLIGHT\r\n") }]);
      expect(evalOn(c, exam).pass).toBe(true);
    });

    it("R5.3 fails when a line is missing", () => {
      const exam = disk(BASE, [{ path: "REORDER.TXT", bytes: ASCII("FLASHLIGHT\r\n") }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("missing");
    });

    it("R5.3 fails when an extra line is present", () => {
      const exam = disk(BASE, [
        { path: "REORDER.TXT", bytes: ASCII("FLASHLIGHT\r\nPUMPKIN KNIFE\r\nRAT TRAP\r\n") },
      ]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("unexpected");
    });

    it("R5.3 fails when the file is missing", () => {
      expect(evalOn(c, disk(BASE)).pass).toBe(false);
    });
  });

  describe("screen-at-prompt (R5.5)", () => {
    const c = check({
      kind: "screen-at-prompt",
      description: "Back at the DOS prompt.",
      params: { prompt: "B:\\>" },
    });

    it("R5.5 passes when the final frame shows the prompt", () => {
      const r = evalOn(c, disk(BASE), frameWithLastLine("B:\\>"));
      expect(r.pass).toBe(true);
      expect(r.evidence).toContain("B:\\>");
    });

    it("R5.5 fails when the frame is elsewhere", () => {
      const r = evalOn(c, disk(BASE), frameWithLastLine("ACME INVENTORY V2.1"));
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("not at");
    });

    it("R5.5 fails when no final frame was captured", () => {
      const r = evalOn(c, disk(BASE), null);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("No final screen");
    });

    it("R5.5 is the only check that reads the frame; it ignores the disk", () => {
      // A correct disk but a wrong frame still fails.
      const exam = disk([...BASE, { name: "ANYTHING", qty: 1, priceCents: 100 }]);
      expect(evalOn(c, exam, frameWithLastLine("SOMETHING ELSE")).pass).toBe(false);
    });
  });

  describe("unchanged-except (R5.3)", () => {
    const c = check({
      kind: "unchanged-except",
      description: "Every other record is exactly as it was.",
      params: { items: ["HURRICANE LANTERN"], files: [] },
    });

    it("R5.3 passes when only in-scope records change", () => {
      const exam = disk([...BASE, { name: "HURRICANE LANTERN", qty: 6, priceCents: 1295 }]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(true);
    });

    it("R5.3 fails on an out-of-scope change", () => {
      const exam = disk([{ name: "LONG HANDLE SHOVEL", qty: 99, priceCents: 1495 }, BASE[1]!]);
      const r = evalOn(c, exam);
      expect(r.pass).toBe(false);
      expect(r.evidence).toContain("Collateral");
    });
  });

  it("R13.5 throws an actionable error for an unknown check kind", () => {
    const bad = { id: "x", description: "d", weight: 1, required: true, kind: "no-such-kind" } as unknown as Check;
    expect(() => evalOn(bad, disk(BASE))).toThrow(/no-such-kind/);
  });
});
