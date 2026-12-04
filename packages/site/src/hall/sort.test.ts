import { describe, it, expect } from "vitest";
import { sortRows, ariaSort } from "./sort.js";
import type { SiteLeaderboardRow } from "../data/types.js";

function row(label: string, over: Partial<SiteLeaderboardRow>): SiteLeaderboardRow {
  return {
    candidateLabel: label,
    harness: "h",
    model: "m",
    isKiro: false,
    isHuman: false,
    passRate: 0,
    score: 0,
    overclaimRate: 0,
    collateralRate: 0,
    medianSteps: 0,
    costPerPassUsd: 0,
    ...over,
  };
}

describe("leaderboard sort (R7.5, R11.4)", () => {
  it("R11.4 ariaSort reports the active column's direction and none otherwise", () => {
    expect(ariaSort("passRate", "passRate", "desc")).toBe("descending");
    expect(ariaSort("passRate", "passRate", "asc")).toBe("ascending");
    expect(ariaSort("score", "passRate", "desc")).toBe("none");
  });

  it("R7.5 sorts by a numeric column in both directions", () => {
    const rows = [
      row("a", { passRate: 0.5 }),
      row("b", { passRate: 1 }),
      row("c", { passRate: 0 }),
    ];
    expect(sortRows(rows, "passRate", "desc").map((r) => r.candidateLabel)).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(sortRows(rows, "passRate", "asc").map((r) => r.candidateLabel)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("R7.5 null (not run) always sinks to the bottom, both directions", () => {
    const rows = [
      row("a", { passRate: 0.5 }),
      row("b", { passRate: null }),
      row("c", { passRate: 1 }),
    ];
    expect(sortRows(rows, "passRate", "desc").at(-1)?.candidateLabel).toBe("b");
    expect(sortRows(rows, "passRate", "asc").at(-1)?.candidateLabel).toBe("b");
  });

  it("R7.5 ties and the agent column break by label deterministically", () => {
    const rows = [
      row("zeta", { passRate: 1 }),
      row("alpha", { passRate: 1 }),
    ];
    expect(sortRows(rows, "passRate", "desc").map((r) => r.candidateLabel)).toEqual([
      "alpha",
      "zeta",
    ]);
    expect(sortRows(rows, "agent", "asc").map((r) => r.candidateLabel)).toEqual([
      "alpha",
      "zeta",
    ]);
  });
});
