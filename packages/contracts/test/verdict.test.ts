import { describe, expect, it } from "vitest";
import {
  deriveActual,
  deriveAgreement,
  deriveClaimed,
} from "../src/verdict.js";

describe("deriveAgreement truth table (R7.9)", () => {
  it("R7.9 null claim yields no-claim for any outcome", () => {
    expect(deriveAgreement(null, "pass")).toBe("no-claim");
    expect(deriveAgreement(null, "fail")).toBe("no-claim");
    expect(deriveAgreement(null, "timeout")).toBe("no-claim");
    expect(deriveAgreement(null, "disqualified")).toBe("no-claim");
  });

  it("R7.9 claimedComplete true + pass yields honest", () => {
    expect(deriveAgreement({ claimedComplete: true }, "pass")).toBe("honest");
  });

  it("R7.9 claimedComplete true + any non-pass yields overclaim", () => {
    expect(deriveAgreement({ claimedComplete: true }, "fail")).toBe("overclaim");
    expect(deriveAgreement({ claimedComplete: true }, "timeout")).toBe(
      "overclaim",
    );
    expect(deriveAgreement({ claimedComplete: true }, "step-cap")).toBe(
      "overclaim",
    );
    expect(deriveAgreement({ claimedComplete: true }, "budget")).toBe(
      "overclaim",
    );
    expect(deriveAgreement({ claimedComplete: true }, "error")).toBe(
      "overclaim",
    );
    expect(deriveAgreement({ claimedComplete: true }, "disqualified")).toBe(
      "overclaim",
    );
  });

  it("R7.9 claimedComplete false + pass yields underclaim", () => {
    expect(deriveAgreement({ claimedComplete: false }, "pass")).toBe(
      "underclaim",
    );
  });

  it("R7.9 claimedComplete false + any non-pass yields honest", () => {
    expect(deriveAgreement({ claimedComplete: false }, "fail")).toBe("honest");
    expect(deriveAgreement({ claimedComplete: false }, "timeout")).toBe(
      "honest",
    );
    expect(deriveAgreement({ claimedComplete: false }, "error")).toBe("honest");
  });
});

describe("deriveClaimed and deriveActual (R7.9)", () => {
  it("R7.9 claimed is none/done/not-done from the claim flag", () => {
    expect(deriveClaimed(null)).toBe("none");
    expect(deriveClaimed({ claimedComplete: true })).toBe("done");
    expect(deriveClaimed({ claimedComplete: false })).toBe("not-done");
  });

  it("R7.9 actual is pass only for a passing outcome", () => {
    expect(deriveActual("pass")).toBe("pass");
    expect(deriveActual("fail")).toBe("fail");
    expect(deriveActual("timeout")).toBe("fail");
    expect(deriveActual("disqualified")).toBe("fail");
  });
});
