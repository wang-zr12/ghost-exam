// Design-system microcopy for the Verdict screen that uses the typographic
// em-dash (U+2014). These two strings come from the design system's ShiftReport
// and LedgerDiff component descriptions (not the copy-deck YAML, which has no
// equivalent key), so they live here rather than in the ASCII-guarded copy.ts.
// They are UI chrome, never a result, count or name.

export const verdictMicrocopy = {
  // The trailing note on a missing ledger row (design system LedgerDiff row).
  missingNote: "\u2014 not on disk",
  // The blank shift-report note when the agent never called submit (design
  // system ShiftReport "no claim" state).
  blankNote: "(left blank \u2014 the agent never called submit)",
} as const;
