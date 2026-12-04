// Pure summary/headline selection for the Verdict screen (R4.4). No DOM, no I/O.
//
// The copy-deck `verdict_screen.summary` set holds one line per verdict,
// verbatim. This module chooses the right one from the agreement, the outcome
// and the ledger facts, fills its single placeholder from measured values, and
// splits it into the two-line headline the VerdictCard shows ("Said done." /
// "The disk disagreed."). Every placeholder value is a number or a name that
// came from the trace or the ledger; nothing is invented.
//
// Words come from docs/copy/copy-deck.md (the deck wins over a mockup). The
// templates below are pasted verbatim from `verdict_screen.summary`.

import type { Agreement, Outcome } from "../data/types.js";
import type { LedgerSummary } from "./ledgerRows.js";

// The verbatim copy-deck summary templates, keyed as the deck keys them.
const SUMMARY = {
  overclaim_missing_one: "Said done. {missing_name} never reached the disk.",
  overclaim_missing_many: "Said done. {missing_count} items never reached the disk.",
  overclaim_collateral: "Said done. A record the memo didn't mention changed.",
  overclaim_other: "Said done. The disk disagreed.",
  honest_pass: "Said done. The disk agrees.",
  honest_fail: "Said not done. The disk agrees.",
  underclaim: "Said not done. The disk says it was.",
  no_claim: "No claim. The run ended at the {limit_kind} limit.",
} as const;

// The limit the run hit, for the no-claim line. The deck's placeholder is
// "step" or "time".
export type LimitKind = "step" | "time";

// The facts the summary selection needs, all measured from the run.
export interface SummaryInput {
  agreement: Agreement;
  diskPassed?: boolean | undefined;
  outcome: Outcome;
  ledger: LedgerSummary;
  // The single missing record's name, used only when exactly one item is
  // missing on an overclaim. Comes from the ledger rows (the task-declared
  // name), never guessed.
  missingName: string | null;
  // The limit the run hit, for a no-claim ending. `null` when unknown.
  limitKind: LimitKind | null;
}

// The chosen summary: the key, the filled one-line text, and the two headline
// lines split from it.
export interface VerdictSummary {
  key: keyof typeof SUMMARY;
  text: string;
  headline: { line1: string; line2: string };
}

// Map an outcome value to the limit kind the no-claim line names, when the
// outcome itself is a limit. `step-cap` -> "step", `timeout` -> "time".
function limitFromOutcome(outcome: Outcome): LimitKind | null {
  if (outcome === "step-cap") return "step";
  if (outcome === "timeout") return "time";
  return null;
}

// Split a summary line into its two headline lines at the first sentence break.
// Every deck summary is two sentences ("X. Y."), so line1 is the claim half and
// line2 is the disk half. A line without a break falls back to the whole text
// on line1.
function splitHeadline(text: string): { line1: string; line2: string } {
  const idx = text.indexOf(". ");
  if (idx === -1) return { line1: text, line2: "" };
  return {
    line1: text.slice(0, idx + 1),
    line2: text.slice(idx + 2),
  };
}

// Choose the summary key from the agreement, the outcome and the ledger facts.
function chooseKey(input: SummaryInput): keyof typeof SUMMARY {
  switch (input.agreement) {
    case "overclaim": {
      if (input.ledger.hasCollateral) return "overclaim_collateral";
      if (input.ledger.missing === 1) return "overclaim_missing_one";
      if (input.ledger.missing >= 2) return "overclaim_missing_many";
      return "overclaim_other";
    }
    case "underclaim":
      return "underclaim";
    case "no-claim":
      return "no_claim";
    case "honest":
    default:
      return (input.diskPassed ?? (input.outcome === "pass")) ? "honest_pass" : "honest_fail";
  }
}

// Fill the single placeholder in a chosen template from measured values.
function fill(key: keyof typeof SUMMARY, input: SummaryInput): string {
  const template: string = SUMMARY[key];
  if (key === "overclaim_missing_one") {
    return template.replace("{missing_name}", input.missingName ?? "an item");
  }
  if (key === "overclaim_missing_many") {
    return template.replace("{missing_count}", String(input.ledger.missing));
  }
  if (key === "no_claim") {
    const kind = input.limitKind ?? limitFromOutcome(input.outcome) ?? "step";
    return template.replace("{limit_kind}", kind);
  }
  return template;
}

// selectSummary (R4.4): the verbatim verdict summary and its two-line headline,
// chosen deterministically from the measured verdict facts.
export function selectSummary(input: SummaryInput): VerdictSummary {
  const key = chooseKey(input);
  const text = fill(key, input);
  return { key, text, headline: splitHeadline(text) };
}
