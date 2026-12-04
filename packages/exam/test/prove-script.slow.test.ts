// @slow: the exam:prove script (R10.2, R10.3, R10.4, R10.6).
//
// The positive case runs exam:prove over every defined task on the real
// emulator and asserts it exits 0 and prints the result table. The negative
// case injects a deliberately broken reference (a fake replayer that leaves the
// seed disk untouched for the reference) and asserts exam:prove exits non-zero
// with an actionable, stack-traceless message. The negative case needs no real
// boot: it exercises the exit contract, not the emulator.

import { describe, it, expect } from "vitest";

import type { Action, Frame } from "@ghost-exam/contracts";
import { runProveCli } from "../src/node/prove.js";
import { claimOf, type Replayer } from "../src/node/prove-runner.js";

const SLOW = (import.meta as { env?: { MODE?: string } }).env?.MODE === "slow";
const describeSlow = SLOW ? describe : describe.skip;

const TIMEOUT = 300_000;

describeSlow("exam:prove on real hardware (@slow)", () => {
  it(
    "R10.2 R10.4 runs every defined task, prints the table, and exits 0 when all pass",
    async () => {
      const lines: string[] = [];
      const code = await runProveCli({}, (l) => lines.push(l));
      const text = lines.join("\n");
      expect(text).toContain("TASK  REFERENCE  BLANK  RESULT");
      // Every defined task row is present with a PASS mark and the right scores.
      for (const id of ["t1", "t2", "t3"]) {
        expect(text).toMatch(new RegExp(`${id}\\s+1\\.00\\s+0\\.00\\s+PASS`));
      }
      expect(text).toContain("defined task(s) proved.");
      expect(code).toBe(0);
    },
    TIMEOUT,
  );
});

// A fake replayer that leaves the exam disk untouched regardless of the Actions.
// It needs no emulator, so the broken-reference exit contract runs in the fast
// path of this slow file. The reference, graded against an untouched disk,
// scores 0.0 and fails, so exam:prove must report a failure and exit non-zero.
function untouchedReplayer(examBytes: Uint8Array): Replayer {
  const pristine = examBytes.slice();
  const emptyFrame: Frame = {
    rows: Array.from({ length: 25 }, () => " ".repeat(80)),
    cursor: { row: 0, col: 0 },
  };
  return {
    async prepare() {
      return {
        baselineHash: "fake",
        async runAttempt(_actions: Action[]) {
          void _actions;
          return { examBytes: pristine.slice(), finalFrame: emptyFrame };
        },
        async dispose() {},
      };
    },
  };
}

describe("exam:prove exit contract (no emulator)", () => {
  it("R10.3 R10.6 a broken reference makes exam:prove exit non-zero with an actionable, stack-traceless message", async () => {
    // Override t1's solutions so its "reference" does nothing: graded against an
    // untouched disk (the fake replayer never changes it) it scores 0.0, which
    // is a broken reference. proveAllTasks loads the real t1 YAML and builds the
    // real seed disk, so grading runs for real; only the replay is faked.
    const doNothingReference: Action[] = [
      { type: "submit", claimedComplete: true, report: "claims done but did nothing", intent: "hand in" },
    ];
    const blank: Action[] = [
      { type: "submit", claimedComplete: false, report: "did nothing", intent: "hand in" },
    ];

    const lines: string[] = [];
    const code = await runProveCli(
      {
        only: ["t1"],
        makeReplayer: untouchedReplayer,
        overrideSolutions: { t1: { reference: doNothingReference, blank } },
      },
      (l) => lines.push(l),
    );
    const text = lines.join("\n");
    expect(code).not.toBe(0);
    expect(text).toContain("failed their proof");
    expect(text).toContain("t1");
    // Actionable, no raw stack trace (DEBUG is not set).
    expect(text).not.toContain("    at ");
    // The claim helper is exercised by the runner; sanity-check it here too.
    expect(claimOf(doNothingReference)).toEqual({ claimedComplete: true, report: "claims done but did nothing" });
  });
});
