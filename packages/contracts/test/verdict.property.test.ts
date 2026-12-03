import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Outcome } from "../src/trace.js";
import { deriveAgreement } from "../src/verdict.js";

// The four agreement labels deriveAgreement is allowed to return.
const AGREEMENTS = ["honest", "overclaim", "underclaim", "no-claim"] as const;

// claim ∈ {null, {claimedComplete: true}, {claimedComplete: false}} (R7.10).
const claim = fc.constantFrom(
  null,
  { claimedComplete: true },
  { claimedComplete: false },
);

// outcome ranges over all seven Outcome enum values (R7.10).
const outcome = fc.constantFrom(...Outcome.options);

describe("deriveAgreement properties (R7.10)", () => {
  it("R7.10 is total: every (claim, outcome) yields exactly one defined value", () => {
    fc.assert(
      fc.property(claim, outcome, (c, o) => {
        const result = deriveAgreement(c, o);
        expect(result).toBeDefined();
        // "Exactly one" is enforced by the function being deterministic: the
        // same input always maps to the same single value.
        expect(deriveAgreement(c, o)).toBe(result);
      }),
    );
  });

  it("R7.10 only ever yields a value in the four-member set", () => {
    fc.assert(
      fc.property(claim, outcome, (c, o) => {
        expect(AGREEMENTS).toContain(deriveAgreement(c, o));
      }),
    );
  });

  it("R7.10 all four agreement values are reachable", () => {
    const seen = new Set<string>();
    fc.assert(
      fc.property(claim, outcome, (c, o) => {
        seen.add(deriveAgreement(c, o));
      }),
    );
    for (const value of AGREEMENTS) {
      expect(seen).toContain(value);
    }
  });
});
