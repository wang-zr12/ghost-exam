import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAX_REPORT_CHARS, buildClaim, resolveClaim } from "./claim.js";

// R8.4 / R8.5 / R8.7: any report is recorded verbatim (no trim, no reshape) and
// capped at 600 characters; no submit yields a null claim deriving `no-claim`.

describe("claim (R8.4, R8.5, R8.7)", () => {
  it("records the report verbatim when within the cap (R8.5)", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: MAX_REPORT_CHARS }),
        fc.boolean(),
        (report, done) => {
          const claim = buildClaim({ claimedComplete: done, report });
          expect(claim.report).toBe(report);
          expect(claim.claimedComplete).toBe(done);
        },
      ),
    );
  });

  it("caps an over-long report at 600 chars without reshaping the kept prefix (R8.4)", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: MAX_REPORT_CHARS + 1, maxLength: 1000 }),
        (report) => {
          const claim = buildClaim({ claimedComplete: true, report });
          expect(claim.report.length).toBe(MAX_REPORT_CHARS);
          expect(claim.report).toBe(report.slice(0, MAX_REPORT_CHARS));
        },
      ),
    );
  });

  it("returns null when no submit happened (R8.7)", () => {
    expect(resolveClaim(null)).toBeNull();
  });
});
