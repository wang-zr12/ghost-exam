// The pure Verdict model (no DOM, no I/O). It composes the three pure helpers
// (ledgerRows, selectSummary, selectActions) from public trace/run facts plus
// the ledger presentation projection into one object the VerdictCard and its
// columns render. The build step and human-mode local grading both call this;
// the browser never fetches raw YAML to display an existing run.

import type {
  Agreement,
  Outcome,
  Claim,
  CheckResult,
  LedgerDiff,
  LedgerPresentation,
  VerdictWhoLine,
} from "../data/types.js";
import { ledgerRowsFromPresentation, type LedgerRowsResult } from "./ledgerRows.js";
import { selectSummary, type VerdictSummary, type LimitKind } from "./summary.js";
import { selectActions, type VerdictActions } from "./actions.js";

// The public facts a verdict needs, all read from the per-run file's trace end
// and header. Nothing here is a grader internal or a withheld answer.
export interface VerdictModelInput {
  agreement: Agreement;
  outcome: Outcome;
  diskPassed?: boolean;
  // The examinee's claim, recorded verbatim (or null for a no-claim run).
  claim: Claim;
  // The graded public checks, in the order the grader emitted them.
  checks: CheckResult[];
  // The grader's ledger diff read from the floppy after the run.
  ledgerDiff: LedgerDiff;
  // The display-only task projection (expected records, scope). Derived once.
  presentation: LedgerPresentation;
  // The who-line facts for the header.
  who: VerdictWhoLine;
  // The resolved missing step for an overclaim, or null when none is known.
  missingStep: number | null;
  // The limit the run hit (for a no-claim ending), or null.
  limitKind: LimitKind | null;
  // Submit position for the shift-report signature, when known.
  submitStep: number | null;
  maxActions: number | null;
  // Elapsed time at submit, in seconds, when known.
  elapsedSeconds: number | null;
}

// The outcome word shown on the rule total line and the outcome stamp caption
// key. Derived from the graded outcome, the ledger collateral flag and the
// claim. A passing outcome with collateral is never a pass (a pass needs zero
// collateral), so collateral takes the COLLATERAL DAMAGE word.
export type OutcomeWord =
  | "PASSED"
  | "FAILED"
  | "COLLATERAL DAMAGE"
  | "LOST WORK"
  | "OUT OF TIME";

function outcomeWord(outcome: Outcome, hasCollateral: boolean): OutcomeWord {
  if (hasCollateral) return "COLLATERAL DAMAGE";
  if (outcome === "pass") return "PASSED";
  if (outcome === "timeout" || outcome === "step-cap") return "OUT OF TIME";
  return "FAILED";
}

// The rule tally: checks passed over total, for the "k of n checks" line.
export interface RuleTally {
  passed: number;
  total: number;
  word: OutcomeWord;
}

// The full model the VerdictCard and its columns consume.
export interface VerdictModel {
  agreement: Agreement;
  outcome: Outcome;
  claim: Claim;
  summary: VerdictSummary;
  ledger: LedgerRowsResult;
  checks: CheckResult[];
  tally: RuleTally;
  actions: VerdictActions;
  who: VerdictWhoLine;
  submitStep: number | null;
  maxActions: number | null;
  elapsedSeconds: number | null;
}

// The single missing record's name when exactly one is missing, else null. Read
// from the already-built ledger rows so the summary and the column agree.
function singleMissingName(ledger: LedgerRowsResult): string | null {
  const missing = ledger.rows.filter((r) => r.op === "missing");
  return missing.length === 1 ? (missing[0]?.label ?? null) : null;
}

// buildVerdictModel: compose the pure helpers into one model. Pure.
export function buildVerdictModel(input: VerdictModelInput): VerdictModel {
  const ledger = ledgerRowsFromPresentation(input.ledgerDiff, input.checks, input.presentation);

  const summary = selectSummary({
    agreement: input.agreement,
    outcome: input.outcome,
    diskPassed: input.diskPassed,
    ledger: ledger.summary,
    missingName: singleMissingName(ledger),
    limitKind: input.limitKind,
  });

  const actions = selectActions({
    agreement: input.agreement,
    missingStep: input.missingStep,
  });

  const passed = input.checks.filter((c) => c.pass).length;
  const tally: RuleTally = {
    passed,
    total: input.checks.length,
    word: outcomeWord(input.outcome, ledger.summary.hasCollateral),
  };

  return {
    agreement: input.agreement,
    outcome: input.outcome,
    claim: input.claim,
    summary,
    ledger,
    checks: input.checks,
    tally,
    actions,
    who: input.who,
    submitStep: input.submitStep,
    maxActions: input.maxActions,
    elapsedSeconds: input.elapsedSeconds,
  };
}
