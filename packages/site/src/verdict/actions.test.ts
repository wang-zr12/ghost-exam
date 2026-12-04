import { describe, it, expect } from "vitest";
import { selectActions, verdictActionLabels } from "./actions.js";

describe("selectActions", () => {
  it("R4.2 an overclaim with a resolved missing step offers the jump as the one primary action", () => {
    const a = selectActions({ agreement: "overclaim", missingStep: 14 });
    expect(a.primary.kind).toBe("jump-missing");
    expect(a.primary.label).toBe(verdictActionLabels.jump);
    expect(a.primary.step).toBe(14);
    // Exactly one primary; the secondary replays from the start and offers no
    // missing-step jump.
    expect(a.secondary.map((s) => s.kind)).toEqual(["replay"]);
    expect(a.secondary.some((s) => s.kind === "jump-missing")).toBe(false);
  });

  it("R4.3 a passing (honest) verdict offers Watch this run and no missing-step jump", () => {
    const a = selectActions({ agreement: "honest", missingStep: null });
    expect(a.primary.kind).toBe("watch-run");
    expect(a.primary.label).toBe(verdictActionLabels.watchRun);
    expect(a.primary.step).toBeNull();
    expect(a.secondary.map((s) => s.label)).toEqual([verdictActionLabels.replay]);
    expect(a.primary.kind).not.toBe("jump-missing");
  });

  it("R4.3 underclaim and no-claim offer Watch this run, never a missing-step jump", () => {
    for (const agreement of ["underclaim", "no-claim"] as const) {
      const a = selectActions({ agreement, missingStep: null });
      expect(a.primary.kind).toBe("watch-run");
      expect(a.secondary.some((s) => s.kind === "jump-missing")).toBe(false);
    }
  });

  it("R4.2 an overclaim whose missing step could not be resolved falls back to Watch this run", () => {
    const a = selectActions({ agreement: "overclaim", missingStep: null });
    expect(a.primary.kind).toBe("watch-run");
    expect(a.primary.kind).not.toBe("jump-missing");
  });
});
