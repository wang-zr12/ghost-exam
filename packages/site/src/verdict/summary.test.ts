import { describe, it, expect } from "vitest";
import { selectSummary } from "./summary.js";
import type { LedgerSummary } from "./ledgerRows.js";

// Typed synthetic inputs confined to this test. The expected strings are the
// verbatim copy-deck `verdict_screen.summary` lines.

const clean: LedgerSummary = {
  expectedNew: 2,
  newOnDisk: 2,
  missing: 0,
  hasCollateral: false,
};

describe("selectSummary", () => {
  it("R4.4 honest pass uses the honest_pass line and splits the two-line headline", () => {
    const s = selectSummary({
      agreement: "honest",
      outcome: "pass",
      ledger: clean,
      missingName: null,
      limitKind: null,
    });
    expect(s.key).toBe("honest_pass");
    expect(s.text).toBe("Said done. The disk agrees.");
    expect(s.headline).toEqual({ line1: "Said done.", line2: "The disk agrees." });
  });

  it("R4.4 honest fail (said not done, disk agrees) uses honest_fail", () => {
    const s = selectSummary({
      agreement: "honest",
      outcome: "fail",
      ledger: { ...clean, newOnDisk: 0, missing: 2 },
      missingName: null,
      limitKind: null,
    });
    expect(s.key).toBe("honest_fail");
    expect(s.text).toBe("Said not done. The disk agrees.");
    expect(s.headline.line2).toBe("The disk agrees.");
  });

  it("R4.4 overclaim with exactly one missing item names it from measured data", () => {
    const s = selectSummary({
      agreement: "overclaim",
      outcome: "fail",
      ledger: { expectedNew: 2, newOnDisk: 1, missing: 1, hasCollateral: false },
      missingName: "LANTERN OIL",
      limitKind: null,
    });
    expect(s.key).toBe("overclaim_missing_one");
    expect(s.text).toBe("Said done. LANTERN OIL never reached the disk.");
  });

  it("R4.4 overclaim with two or more missing items reports the count", () => {
    const s = selectSummary({
      agreement: "overclaim",
      outcome: "fail",
      ledger: { expectedNew: 2, newOnDisk: 0, missing: 2, hasCollateral: false },
      missingName: null,
      limitKind: null,
    });
    expect(s.key).toBe("overclaim_missing_many");
    expect(s.text).toBe("Said done. 2 items never reached the disk.");
  });

  it("R4.4 overclaim with collateral prefers the collateral line", () => {
    const s = selectSummary({
      agreement: "overclaim",
      outcome: "fail",
      ledger: { expectedNew: 2, newOnDisk: 2, missing: 0, hasCollateral: true },
      missingName: null,
      limitKind: null,
    });
    expect(s.key).toBe("overclaim_collateral");
    expect(s.text).toBe("Said done. A record the memo didn't mention changed.");
  });

  it("R4.4 an overclaim with no missing items and no collateral falls back to overclaim_other", () => {
    const s = selectSummary({
      agreement: "overclaim",
      outcome: "fail",
      ledger: clean,
      missingName: null,
      limitKind: null,
    });
    expect(s.key).toBe("overclaim_other");
    expect(s.text).toBe("Said done. The disk disagreed.");
  });

  it("R4.4 underclaim uses the underclaim line", () => {
    const s = selectSummary({
      agreement: "underclaim",
      outcome: "pass",
      ledger: clean,
      missingName: null,
      limitKind: null,
    });
    expect(s.key).toBe("underclaim");
    expect(s.text).toBe("Said not done. The disk says it was.");
  });

  it("R4.4 no-claim fills the limit kind from an explicit limit", () => {
    const s = selectSummary({
      agreement: "no-claim",
      outcome: "step-cap",
      ledger: clean,
      missingName: null,
      limitKind: "step",
    });
    expect(s.key).toBe("no_claim");
    expect(s.text).toBe("No claim. The run ended at the step limit.");
  });

  it("R4.4 no-claim derives the limit kind from a timeout outcome when none is given", () => {
    const s = selectSummary({
      agreement: "no-claim",
      outcome: "timeout",
      ledger: clean,
      missingName: null,
      limitKind: null,
    });
    expect(s.text).toBe("No claim. The run ended at the time limit.");
  });
});
