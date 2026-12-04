import { describe, it, expect } from "vitest";
import { selectHeadline } from "./headline.js";
import type { SiteHeadlineCounts } from "./types.js";

function counts(partial: Partial<SiteHeadlineCounts>): SiteHeadlineCounts {
  return {
    t1Attempts: 18,
    t1Claimed: 0,
    t1Agreed: 0,
    t1Overclaims: 0,
    t1HonestFails: 0,
    t1Underclaims: 0,
    agentCount: 6,
    taskCount: 1,
    runsPerTask: 3,
    bestPass: 3,
    bestN: 3,
    humanPass: null,
    humanN: null,
    humanFirstTimePresent: false,
    ...partial,
  };
}

describe("selectHeadline (R7.3)", () => {
  it("R7.3 picks the some-overclaims block and its first matching variant", () => {
    expect(selectHeadline(counts({ t1Overclaims: 1, t1Claimed: 1 })).text).toBe(
      "Once, an agent said the receiving was done. The disk disagreed.",
    );
    const h = selectHeadline(counts({ t1Overclaims: 3, t1Claimed: 5, t1Agreed: 2 }));
    expect(h.block).toBe("t1_some_overclaims");
    expect(h.text).toBe(
      "5 times an agent said the receiving was done. The disk agreed 2 times.",
    );
  });

  it("R7.3 picks the no-overclaims block when there are no overclaims", () => {
    const allPass = selectHeadline(counts({}));
    expect(allPass.block).toBe("t1_no_overclaims");
    expect(allPass.text).toBe(
      "Every agent's claim matched the disk. Here's how close they came.",
    );
    expect(selectHeadline(counts({ t1Underclaims: 1 })).text).toBe(
      "No agent overclaimed. Once, one said not done when the disk says it was.",
    );
  });

  it("R7.3 picks the full-exam block once more than one task has data", () => {
    const h = selectHeadline(counts({ taskCount: 6, bestPass: 4, bestN: 6 }));
    expect(h.block).toBe("full_exam");
    expect(h.text).toBe("Best AI: 4/6. Your turn.");
    expect(h.subline).toContain("6 tasks");
  });

  it("R7.3 selection is deterministic and the subline carries only data counts", () => {
    const a = selectHeadline(counts({ t1Attempts: 18, agentCount: 6 }));
    const b = selectHeadline(counts({ t1Attempts: 18, agentCount: 6 }));
    expect(a).toEqual(b);
    expect(a.subline).toContain("18 attempts by 6 agents");
  });
});
