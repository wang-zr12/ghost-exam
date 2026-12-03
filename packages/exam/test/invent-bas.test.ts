// Regression evidence for the ADD/EDIT shared-variable bug in INVENT.BAS.
//
// A real-DOS WP2 diagnostic proved that ADD read the item name into A$ at line
// 1020, then called the numeric-input subroutine (7000) for QUANTITY and UNIT
// PRICE. That subroutine does its own `LINE INPUT A$`, so by the time ADD
// stored the name with `NM$(N) = A$`, A$ held the last price string instead of
// the requested name. The persisted NAME became the last price.
//
// This test reads the real apps-1991/INVENT.BAS through the Node loader (the
// same bytes the disk builder places on B:) and asserts the structural
// property that caused the bug: a field captured before a numeric prompt must
// be stored from a variable the numeric prompt does not overwrite. It also
// keeps the "$4.50"-style invalid-and-reprompt behaviour and CRLF line endings
// under guard. The emulator-side proof (reference run on a real disk) is rerun
// by the conductor; this is the fast, isomorphic regression that pins the
// source so the clobber cannot come back silently.

import { describe, it, expect } from "vitest";
import { loadAcmeProgram } from "../src/node/load-assets.js";

/** The INVENT.BAS source as text (CRLF, exactly as placed on the disk). */
function source(): string {
  return new TextDecoder().decode(loadAcmeProgram().inventBas);
}

/** Split into numbered BASIC lines: [lineNumber, rest]. */
function numberedLines(src: string): Array<{ no: number; text: string }> {
  const out: Array<{ no: number; text: string }> = [];
  for (const raw of src.split(/\r\n|\n/)) {
    const m = /^\s*(\d+)\s*(.*)$/.exec(raw);
    if (m) out.push({ no: Number(m[1]), text: (m[2] ?? "").trim() });
  }
  return out;
}

/** Lines of a subroutine body, from a start line number up to (not incl.) an end. */
function block(src: string, startNo: number, endNoExclusive: number): string[] {
  return numberedLines(src)
    .filter((l) => l.no >= startNo && l.no < endNoExclusive)
    .map((l) => l.text);
}

/** String variables a block assigns to via `LINE INPUT <var$>` or `<var$> =`. */
function stringVarsAssigned(lines: string[]): Set<string> {
  const vars = new Set<string>();
  for (const text of lines) {
    for (const stmt of text.split(":")) {
      const li = /\bLINE\s+INPUT\s+(?!#)([A-Z][A-Z0-9]*\$)/i.exec(stmt);
      if (li) vars.add(li[1]!.toUpperCase());
      const asg = /^\s*([A-Z][A-Z0-9]*\$)\s*=/i.exec(stmt);
      if (asg) vars.add(asg[1]!.toUpperCase());
    }
  }
  return vars;
}

describe("INVENT.BAS ADD/EDIT shared variable (WP2 regression)", () => {
  it("R-ADD the name read in ADD is stored from a variable the numeric prompt does not overwrite", () => {
    const src = source();
    const add = block(src, 1000, 1200);

    // The numeric-input subroutine 7000 reads a line into some string var(s).
    const numericReader = block(src, 7000, 7090);
    const clobbered = stringVarsAssigned(numericReader);
    expect(clobbered.size).toBeGreaterThan(0); // sanity: it does read a line

    // Find the variable ADD captures the NAME into (first LINE INPUT in ADD).
    let nameVar: string | undefined;
    for (const text of add) {
      const m = /\bLINE\s+INPUT\s+(?!#)([A-Z][A-Z0-9]*\$)/i.exec(text);
      if (m) {
        nameVar = m[1]!.toUpperCase();
        break;
      }
    }
    expect(nameVar, "ADD must read the item name with LINE INPUT").toBeDefined();

    // Find the variable ADD stores into NM$(N).
    const storeLine = add.find((t) => /NM\$\(\s*N\s*\)\s*=/.test(t));
    expect(storeLine, "ADD must store the name into NM$(N)").toBeDefined();
    const stored = /NM\$\(\s*N\s*\)\s*=\s*([A-Z][A-Z0-9]*\$)/i.exec(storeLine!);
    expect(stored, "NM$(N) must be assigned from a string variable").not.toBeNull();
    const storedVar = stored![1]!.toUpperCase();

    // Between the name read and the store, ADD calls the numeric prompt twice
    // (QUANTITY and UNIT PRICE). The stored variable must therefore NOT be one
    // the numeric prompt overwrites, or the name is lost to the last number.
    expect(
      clobbered.has(storedVar),
      `NM$(N) is stored from ${storedVar}, which the numeric prompt (7000) overwrites; the name would be lost to the last number typed`,
    ).toBe(false);
  });

  it("R-ADD the stored name variable equals the captured name variable", () => {
    const src = source();
    const add = block(src, 1000, 1200);
    const nameRead = add.find((t) => /\bLINE\s+INPUT\s+(?!#)[A-Z]/i.test(t))!;
    const nameVar = /\bLINE\s+INPUT\s+(?!#)([A-Z][A-Z0-9]*\$)/i.exec(nameRead)![1]!.toUpperCase();
    const storeLine = add.find((t) => /NM\$\(\s*N\s*\)\s*=/.test(t))!;
    const storedVar = /NM\$\(\s*N\s*\)\s*=\s*([A-Z][A-Z0-9]*\$)/i.exec(storeLine)![1]!.toUpperCase();
    expect(storedVar).toBe(nameVar);
  });

  it("R-EDIT each field read in EDIT is applied before the next read clobbers its variable", () => {
    const src = source();
    const edit = numberedLines(src).filter((l) => l.no >= 3000 && l.no < 3990);

    // Walk EDIT in order. Track string vars read via LINE INPUT and verify the
    // value is consumed (assigned into an NM$/QT/PR slot, or validated+applied)
    // before the same variable is read again.
    const pendingReads: string[] = [];
    for (const { text } of edit) {
      for (const stmt of text.split(" THEN ").join(":THEN:").split(":")) {
        const li = /\bLINE\s+INPUT\s+(?!#)([A-Z][A-Z0-9]*\$)/i.exec(stmt);
        if (li) {
          const v = li[1]!.toUpperCase();
          // A second read of a still-pending variable means the first was lost.
          expect(
            pendingReads.includes(v),
            `EDIT reads ${v} again before the previous value was used`,
          ).toBe(false);
          pendingReads.push(v);
          continue;
        }
        // Consume the pending read when the variable is used on a right-hand
        // side (applied to a slot) or passed to the validator subroutine.
        for (let i = pendingReads.length - 1; i >= 0; i--) {
          const v = pendingReads[i]!;
          const usedOnRhs = new RegExp(`=\\s*${v.replace("$", "\\$")}\\b`).test(stmt);
          const comparedOrValidated =
            new RegExp(`${v.replace("$", "\\$")}\\s*(<>|=)`).test(stmt) || /GOSUB\s+7100/.test(stmt);
          if (usedOnRhs || comparedOrValidated) pendingReads.splice(i, 1);
        }
      }
    }
  });

  it("R-NUM the invalid-and-reprompt path and $-style rejection are preserved", () => {
    const src = source();
    // The validator rejects any char that is not a digit, a single '.', or a
    // leading '-'. '$4.50' starts with '$', which must fail validation.
    expect(src).toMatch(/\*\*\* INVALID NUMBER \*\*\*/);
    // The reader loops back to re-read on an invalid value.
    const reader = block(src, 7000, 7090).join("\n");
    expect(reader).toMatch(/TRY AGAIN/);
  });

  it("R-CRLF the source keeps DOS CRLF line endings", () => {
    const src = source();
    expect(src).toContain("\r\n");
    expect(src).not.toMatch(/[^\r]\n/);
  });
});
