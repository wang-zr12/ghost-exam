import { describe, it, expect } from "vitest";
import type { Moment } from "../data/types.js";
import { resolveMissingStep } from "./missingStep.js";

describe("missing step resolution (R4.2, R6.3)", () => {
  // Steps recorded with n = 1,3,5,7 (the trace's step numbers, not indices).
  const stepNs = [1, 3, 5, 7];

  it("R4.2 the overclaim moment resolves to the index of its step n", () => {
    const moments: Moment[] = [
      { type: "overclaim", step: 5, line: "Said done. The disk disagrees." },
    ];
    expect(resolveMissingStep(moments, stepNs)).toBe(2);
  });

  it("R6.3 a run with no overclaim moment resolves to null", () => {
    const moments: Moment[] = [
      { type: "loop", step: 3, line: "Same key, same screen, third time." },
    ];
    expect(resolveMissingStep(moments, stepNs)).toBeNull();
  });

  it("R6.3 an out-of-range overclaim step clamps into bounds", () => {
    const moments: Moment[] = [
      { type: "overclaim", step: 999, line: "Said done. The disk disagrees." },
    ];
    expect(resolveMissingStep(moments, stepNs)).toBe(stepNs.length - 1);
  });

  it("R6.3 no steps resolves to null even with an overclaim moment", () => {
    const moments: Moment[] = [
      { type: "overclaim", step: 5, line: "Said done. The disk disagrees." },
    ];
    expect(resolveMissingStep(moments, [])).toBeNull();
  });
});
