import { describe, expect, it } from "vitest";
import {
  DEFAULT_HUMAN_LABEL,
  humanCandidateWithLabel,
  resolveBaselineLabel,
} from "./baseline.js";

// R12.2 / exam-integrity §14: only the two agreed-to baselines bind an
// authorized label; every other value stays the generic anonymous label, so no
// visitor can mint an authoritative-looking baseline.
describe("resolveBaselineLabel (R12.2)", () => {
  it("binds ?baseline=author to the project-author label", () => {
    expect(resolveBaselineLabel("author")).toBe(
      "Human · project author (knew the tasks)",
    );
  });

  it("binds ?baseline=friend to the first-time DOS user label", () => {
    expect(resolveBaselineLabel("friend")).toBe("Human · first-time DOS user");
  });

  it("falls back to the generic label for null, empty or unknown values", () => {
    expect(resolveBaselineLabel(null)).toBe(DEFAULT_HUMAN_LABEL);
    expect(resolveBaselineLabel(undefined)).toBe(DEFAULT_HUMAN_LABEL);
    expect(resolveBaselineLabel("")).toBe(DEFAULT_HUMAN_LABEL);
    expect(resolveBaselineLabel("someone-famous")).toBe(DEFAULT_HUMAN_LABEL);
    expect(resolveBaselineLabel("AUTHOR")).toBe(DEFAULT_HUMAN_LABEL);
  });

  it("builds a human candidate carrying the resolved label", () => {
    const c = humanCandidateWithLabel(resolveBaselineLabel("friend"));
    expect(c.kind).toBe("human");
    expect(c.harness).toBe("browser");
    expect(c.label).toBe("Human · first-time DOS user");
  });
});
