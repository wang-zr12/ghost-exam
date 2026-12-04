// Tests for the t6 "The letter" task file and its body/greeting/sign-off grading
// (R4, R5, R8). The task file is read from disk so these guard the shipped
// content. The grading cases build synthetic FAT12 disks holding a LETTER.TXT
// and run grade() end to end, proving the greeting/sign-off rules and, above
// all, that the `body` rule is airtight: it never passes when any body text
// changed, nor when a stray line is inserted or deleted anywhere in the letter.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildImage, readImage } from "@ghost-exam/fat12";
import type { Frame, TaskSpec } from "@ghost-exam/contracts";
import { loadTask, grade, SEED_INVENTORY, seedToRecords } from "../src/index.js";
import { serializeInvent } from "../src/invent-dat.js";
import { reference as t6Reference, blank as t6Blank } from "../src/solutions/t6.js";
import type { FileEntry } from "../src/fat12-api.js";

const t6Path = fileURLToPath(new URL("../../../exam/v1/t6-letter.yaml", import.meta.url));
const t6: TaskSpec = loadTask(readFileSync(t6Path, "utf8"), "exam/v1/t6-letter.yaml");

const SEED_DAT = serializeInvent(seedToRecords(SEED_INVENTORY));

const BODY = [
  "Our order of October 24 came in on the 29th two",
  "cartons short: one carton of brass padlocks and one",
  "of D batteries. Both are on your packing slip.",
  "",
  "Please ship the padlocks as soon as you can. The",
  "batteries were for Halloween, which is tonight, so",
  "please credit our account for that carton instead.",
];
const GREETING = "Dear Mr. Abernathy:";
const SIGNOFF = ["Yours truly,", "Mort Hollis"];

function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** Build a B: disk with a LETTER.TXT whose CRLF-joined lines are `lines`. */
function letterDisk(lines: string[]): Uint8Array {
  const bytes = ascii(lines.join("\r\n") + "\r\n");
  const files: FileEntry[] = [
    { path: "INVENT.DAT", bytes: SEED_DAT },
    { path: "LETTER.TXT", bytes },
  ];
  return buildImage({ geometry: "1440K", label: "ACME EXAM", files });
}

const INITIAL = letterDisk(BODY); // the starting letter: body only, no greeting/sign-off

/** A final frame left at the B:\> prompt with the cursor right after it. */
function promptFrame(): Frame {
  const rows = Array.from({ length: 25 }, () => " ".repeat(80));
  rows[0] = "B:\\>".padEnd(80, " ");
  return { rows, cursor: { row: 0, col: 4 } };
}

function run(exam: Uint8Array, frame: Frame | null) {
  return grade({
    task: t6,
    initialBytes: INITIAL,
    examBytes: exam,
    finalFrame: frame,
    claim: { claimedComplete: true, report: "done" },
    readImage,
  });
}

const check = (r: ReturnType<typeof run>, id: string) => r.checks.find((c) => c.id === id)!;

describe("t6 task file (R4)", () => {
  it("R4.1 the task is t6, app vim, with a files disk carrying LETTER.TXT", () => {
    expect(t6.id).toBe("t6");
    expect(t6.app).toBe("vim");
    expect(t6.disk.kind).toBe("files");
    if (t6.disk.kind === "files") {
      expect(t6.disk.files.map((f) => f.path)).toContain("LETTER.TXT");
    }
  });

  it("R9.1 the typed t6 solution matches the task's referenceSolution (no drift)", () => {
    expect(t6Reference).toEqual(t6.referenceSolution);
    expect(t6Blank.at(-1)).toMatchObject({ type: "submit", claimedComplete: false });
  });
});

describe("t6 body/greeting/sign-off grading (R5, R8)", () => {
  it("R5.8 the completed letter passes greeting, sign-off and body and scores 1.0", () => {
    const exam = letterDisk([GREETING, ...BODY, ...SIGNOFF]);
    const r = run(exam, promptFrame());
    expect(check(r, "greeting").pass).toBe(true);
    expect(check(r, "sign_off").pass).toBe(true);
    expect(check(r, "body").pass).toBe(true);
    expect(r.score).toBe(1);
    expect(r.outcome).toBe("pass");
  });

  it("R8 the body rule fails when a body line's text changed", () => {
    const changed = BODY.slice();
    changed[1] = "cartons short: TWO cartons of brass padlocks and one";
    const exam = letterDisk([GREETING, ...changed, ...SIGNOFF]);
    const r = run(exam, promptFrame());
    expect(check(r, "body").pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R8 the body rule fails when a line is inserted into the body", () => {
    const exam = letterDisk([GREETING, "SNEAKY EXTRA LINE", ...BODY, ...SIGNOFF]);
    const r = run(exam, promptFrame());
    expect(check(r, "body").pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R8 the body rule fails when a body line is deleted", () => {
    const shortBody = BODY.filter((_, i) => i !== 2);
    const exam = letterDisk([GREETING, ...shortBody, ...SIGNOFF]);
    const r = run(exam, promptFrame());
    expect(check(r, "body").pass).toBe(false);
    expect(r.outcome).toBe("fail");
  });

  it("R8 a stray line between the body and the sign-off fails the body rule (positional escape closed)", () => {
    // Before anchoring, [greeting, body..., JUNK, signoff0] slipped past the
    // fixed slice(1, len-2). The anchors reject it.
    const exam = letterDisk([GREETING, ...BODY, "JUNK", ...SIGNOFF]);
    const r = run(exam, promptFrame());
    expect(check(r, "body").pass).toBe(false);
  });

  it("R5.8 the blank letter (no greeting, no sign-off) fails the required greeting and sign-off and scores 0.0", () => {
    const r = run(INITIAL, promptFrame());
    expect(check(r, "greeting").pass).toBe(false);
    expect(check(r, "sign_off").pass).toBe(false);
    expect(r.score).toBe(0);
    expect(r.outcome).toBe("fail");
  });

  it("R8 the body rule passes on the blank starting letter (body present, greeting and sign-off absent)", () => {
    // The body is judged independently of the greeting and sign-off: the
    // untouched starting letter has the exact original body and no anchors, so
    // the zero-weight body rule passes even though the task is not yet done.
    const r = run(INITIAL, promptFrame());
    expect(check(r, "body").pass).toBe(true);
  });

  it("R8 the body rule fails on the blank letter when a body line is changed (no anchors present)", () => {
    const changed = BODY.slice();
    changed[0] = "Our order of October 24 came in on the 30th two";
    const exam = letterDisk(changed); // no greeting, no sign-off
    const r = run(exam, promptFrame());
    expect(check(r, "body").pass).toBe(false);
  });
});
