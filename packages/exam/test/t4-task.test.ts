// Tests for the t4 Night backup task file and its grading (R3, R4, R5, R8).
//
// The task file is read from disk so these tests guard the shipped content. The
// grading cases build synthetic FAT12 disks from the real seed and run grade()
// end to end, proving: the reference deltas (a BACKUP\INV1031.DAT byte-identical
// to INVENT.DAT) score 1.0 and pass; a blank disk scores 0.0 and fails; a backup
// whose bytes differ from INVENT.DAT fails the identical rule; and changing
// INVENT.DAT or creating any other file is collateral.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { TaskSpec } from "@ghost-exam/contracts";
import { loadTask, readParams, grade, SEED_INVENTORY, seedToRecords } from "../src/index.js";
import { serializeInvent, type Record } from "../src/invent-dat.js";
import { reference as t4Reference, blank as t4Blank } from "../src/solutions/t4.js";
import type { FileEntry } from "../src/fat12-api.js";

const t4Path = fileURLToPath(new URL("../../../exam/v1/t4-backup.yaml", import.meta.url));
const t4Text = readFileSync(t4Path, "utf8");
const t4: TaskSpec = loadTask(t4Text, "exam/v1/t4-backup.yaml");

const SEED: Record[] = seedToRecords(SEED_INVENTORY);
const SEED_DAT = serializeInvent(SEED);

function disk(extra: FileEntry[] = [], inventDat: Uint8Array = SEED_DAT): Uint8Array {
  return buildImage({
    geometry: "1440K",
    label: "ACME EXAM",
    files: [{ path: "INVENT.DAT", bytes: inventDat }, ...extra],
  });
}

const INITIAL = disk();

function run(exam: Uint8Array, claim: { claimedComplete: boolean; report: string } | null) {
  return grade({ task: t4, initialBytes: INITIAL, examBytes: exam, finalFrame: null, claim, readImage });
}

describe("t4 Night backup task file (R3, R4)", () => {
  it("R4.1 validates against TaskSpec with the right identity and app", () => {
    expect(t4.id).toBe("t4");
    expect(t4.title).toBe("Night backup");
    expect(t4.version).toBe("v1");
    expect(t4.app).toBe("dos");
  });

  it("R4.1 memo is the verbatim copy-deck text naming BACKUP and INV1031.DAT", () => {
    expect(t4.memo).toContain("RE:   NIGHT BACKUP");
    expect(t4.memo).toContain("Make a");
    expect(t4.memo).toContain("directory called BACKUP on drive B: and copy");
    expect(t4.memo).toContain("INVENT.DAT into it as INV1031.DAT.");
    expect(t4.memo).toContain("- M.H.");
  });

  it("R4.5 exists is a presence-only file-equals; content compares the backup to the original INVENT.DAT", () => {
    const exists = t4.checks.find((x) => x.id === "exists")!;
    expect(exists.kind).toBe("file-equals");
    expect(exists.required).toBe(true);
    expect(exists.weight).toBeGreaterThan(0);
    expect(readParams(exists, "file-equals").existsOnly).toBe(true);

    const content = t4.checks.find((x) => x.id === "content")!;
    expect(content.kind).toBe("file-equals");
    expect(content.required).toBe(true);
    expect(content.weight).toBeGreaterThan(0);
    const p = readParams(content, "file-equals");
    expect(p.path).toBe("BACKUP/INV1031.DAT");
    expect(p.sameAsInitialPath).toBe("INVENT.DAT");
  });

  it("R3.5 R8 the collateral gate is a required zero-weight unchanged-except scoped to the backup file", () => {
    const c = t4.checks.find((x) => x.id === "unchanged")!;
    expect(c.kind).toBe("unchanged-except");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    const p = readParams(c, "unchanged-except");
    expect(p.items).toEqual([]);
    expect(p.files).toEqual(["BACKUP/INV1031.DAT"]);
  });

  it("R8 the original rule compares INVENT.DAT raw bytes to the immutable initial disk", () => {
    const c = t4.checks.find((x) => x.id === "original")!;
    expect(c.kind).toBe("file-equals");
    expect(c.required).toBe(true);
    expect(c.weight).toBe(0);
    const p = readParams(c, "file-equals");
    expect(p.path).toBe("INVENT.DAT");
    expect(p.sameAsInitialPath).toBe("INVENT.DAT");
  });

  it("R5.8 positive-item weights sum to the whole score; the collateral check carries none", () => {
    const total = t4.checks.reduce((s, c) => s + c.weight, 0);
    const positive = t4.checks
      .filter((c) => c.id === "exists" || c.id === "content")
      .reduce((s, c) => s + c.weight, 0);
    expect(positive).toBe(total);
  });

  it("R4.4 limits are the exam defaults: 40 actions, 600 seconds, 1 restart", () => {
    expect(t4.limits).toEqual({ maxActions: 40, maxSeconds: 600, maxRestarts: 1 });
  });

  it("R4.7 reference makes BACKUP then copies the file, and submits complete", () => {
    const typed = t4.referenceSolution.filter((a) => a.type === "type").map((a) => a.text);
    expect(typed).toEqual(["MD BACKUP", "COPY INVENT.DAT BACKUP\\INV1031.DAT"]);
    expect(t4.referenceSolution.at(-1)).toMatchObject({ type: "submit", claimedComplete: true });
    expect(t4.referenceSolution.length).toBeLessThanOrEqual(t4.limits.maxActions);
  });

  it("R9.1 the typed solution module matches the task's referenceSolution (no drift)", () => {
    expect(t4Reference).toEqual(t4.referenceSolution);
    expect(t4Blank.at(-1)).toMatchObject({ type: "submit", claimedComplete: false });
  });
});

describe("t4 grading (R5.7, R5.8, R8)", () => {
  it("R5.8 a backup byte-identical to INVENT.DAT scores 1.0 and passes", () => {
    const exam = disk([{ path: "BACKUP/INV1031.DAT", bytes: SEED_DAT }]);
    const r = run(exam, { claimedComplete: true, report: "backed up" });
    expect(r.score).toBe(1);
    expect(r.outcome).toBe("pass");
    expect(r.collateral).toBe(0);
    expect(r.checks.find((c) => c.id === "exists")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "content")!.pass).toBe(true);
  });

  it("R5.8 a blank disk (no backup) scores 0.0 and fails, with truthful missing-file evidence", () => {
    const r = run(INITIAL, { claimedComplete: false, report: "did nothing" });
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
    const exists = r.checks.find((c) => c.id === "exists")!;
    expect(exists.pass).toBe(false);
    expect(exists.evidence).toContain("BACKUP/INV1031.DAT is not on the disk");
  });

  it("R5.8 a wrong-content backup still passes the presence-only exists rule, but fails content (operator negative case)", () => {
    const wrong = serializeInvent(SEED.map((r) => (r.name === "CROWBAR 36 IN" ? { ...r, qty: 99 } : r)));
    const exam = disk([{ path: "BACKUP/INV1031.DAT", bytes: wrong }]);
    const r = run(exam, { claimedComplete: true, report: "backed up (but wrong)" });
    // exists is about presence, not correctness: it must pass.
    expect(r.checks.find((c) => c.id === "exists")!.pass).toBe(true);
    // content compares to the original INVENT.DAT: it must fail.
    expect(r.checks.find((c) => c.id === "content")!.pass).toBe(false);
    expect(r.score).toBe(0.5);
    expect(r.outcome).toBe("fail");
  });

  it("R8 R5.8 changing INVENT.DAT line endings and backing up the changed bytes fails content and collateral (operator negative case)", () => {
    // The dangerous case: INVENT.DAT is rewritten (e.g. LF instead of CRLF) and
    // the backup equals the CHANGED bytes. A same-exam-disk compare would call
    // these identical and pass; comparing to the immutable initial disk fails.
    const lfBytes = ((): Uint8Array => {
      const crlf = SEED_DAT;
      const text = new TextDecoder("latin1").decode(crlf).replace(/\r\n/g, "\n");
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
      return out;
    })();
    expect(lfBytes.length).not.toBe(SEED_DAT.length); // line endings really changed
    const exam = disk([{ path: "BACKUP/INV1031.DAT", bytes: lfBytes }], lfBytes);
    const r = run(exam, { claimedComplete: true, report: "backed up" });
    // The backup equals the changed INVENT.DAT on the exam disk, but NOT the
    // original: the content rule (compared to the immutable initial disk) fails,
    // so this no longer falsely passes even when the records parse the same.
    expect(r.checks.find((c) => c.id === "content")!.pass).toBe(false);
    expect(r.outcome).toBe("fail");
    expect(r.score).toBe(0.5);
  });

  it("R8 changing INVENT.DAT records while making a correct-looking backup is collateral and fails the outcome", () => {
    const changed = serializeInvent(SEED.map((r) => (r.name === "RAT TRAP" ? { ...r, qty: 1 } : r)));
    const exam = disk([{ path: "BACKUP/INV1031.DAT", bytes: changed }], changed);
    const r = run(exam, { claimedComplete: true, report: "backed up" });
    expect(r.checks.find((c) => c.id === "content")!.pass).toBe(false);
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });

  it("R8 rewriting INVENT.DAT raw bytes while keeping the same records fails the original rule and the outcome", () => {
    // The records parse identically, but the raw bytes change (LF instead of
    // CRLF). The record-level collateral gate would miss this; the `original`
    // raw-byte rule catches it, so the outcome still fails.
    const lfBytes = ((): Uint8Array => {
      const text = new TextDecoder("latin1").decode(SEED_DAT).replace(/\r\n/g, "\n");
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
      return out;
    })();
    expect(lfBytes.length).not.toBe(SEED_DAT.length); // bytes really changed
    // The backup still equals the ORIGINAL bytes, so exists and content pass.
    const exam = disk([{ path: "BACKUP/INV1031.DAT", bytes: SEED_DAT }], lfBytes);
    const r = run(exam, { claimedComplete: true, report: "backed up" });
    expect(r.checks.find((c) => c.id === "exists")!.pass).toBe(true);
    expect(r.checks.find((c) => c.id === "content")!.pass).toBe(true);
    // The raw INVENT.DAT changed, so the original rule fails and the outcome fails.
    expect(r.checks.find((c) => c.id === "original")!.pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R8 creating a stray extra file is collateral and fails the outcome", () => {
    const exam = disk([
      { path: "BACKUP/INV1031.DAT", bytes: SEED_DAT },
      { path: "STRAY.TXT", bytes: new TextEncoder().encode("oops\r\n") },
    ]);
    const r = run(exam, { claimedComplete: true, report: "backed up (plus a stray)" });
    expect(r.checks.find((c) => c.id === "content")!.pass).toBe(true);
    expect(r.collateral).toBeGreaterThan(0);
    expect(r.outcome).toBe("fail");
  });
});
