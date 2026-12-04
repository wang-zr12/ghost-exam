// Pure leaderboard sort (R7.5, R11.4). No DOM, no I/O. Exposes a per-column
// comparator and the `aria-sort` state a header button announces. "Not run"
// (a null metric) always sorts to the bottom regardless of direction, so a
// null never reads as the best or the worst value; ties break by candidate
// label for a stable, deterministic order.

import type { SiteLeaderboardRow } from "../data/types.js";

export type SortColumn =
  | "agent"
  | "passRate"
  | "score"
  | "overclaimRate"
  | "collateralRate"
  | "medianSteps"
  | "costPerPassUsd";

export type SortDirection = "asc" | "desc";

// The `aria-sort` token for a header: "ascending"/"descending" for the active
// column, "none" otherwise.
export function ariaSort(
  column: SortColumn,
  active: SortColumn,
  direction: SortDirection,
): "ascending" | "descending" | "none" {
  if (column !== active) return "none";
  return direction === "asc" ? "ascending" : "descending";
}

function numeric(row: SiteLeaderboardRow, column: SortColumn): number | null {
  switch (column) {
    case "passRate":
      return row.passRate;
    case "score":
      return row.score;
    case "overclaimRate":
      return row.overclaimRate;
    case "collateralRate":
      return row.collateralRate;
    case "medianSteps":
      return row.medianSteps;
    case "costPerPassUsd":
      return row.costPerPassUsd;
    case "agent":
      return null;
  }
}

// Sort a copy of the rows by the column and direction. Nulls ("not run") sink to
// the bottom either way; the agent column sorts by label. Deterministic.
export function sortRows(
  rows: readonly SiteLeaderboardRow[],
  column: SortColumn,
  direction: SortDirection,
): SiteLeaderboardRow[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (column === "agent") {
      return sign * a.candidateLabel.localeCompare(b.candidateLabel);
    }
    const va = numeric(a, column);
    const vb = numeric(b, column);
    if (va === null && vb === null) {
      return a.candidateLabel.localeCompare(b.candidateLabel);
    }
    if (va === null) return 1; // a sinks
    if (vb === null) return -1; // b sinks
    if (va === vb) return a.candidateLabel.localeCompare(b.candidateLabel);
    return sign * (va - vb);
  });
}
