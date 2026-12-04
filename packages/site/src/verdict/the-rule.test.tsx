import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TheRule } from "./TheRule.js";
import { verdictScreen } from "../copy.js";
import type { CheckResult } from "../data/types.js";
import type { RuleTally } from "./model.js";

const RULE = verdictScreen.columns.rule;

const checks: CheckResult[] = [
  {
    id: "item_a",
    description: "",
    rule: "Item A is on disk exactly as the memo wrote it",
    pass: true,
    evidence: 'rec 25: "HURRICANE LANTERN" qty 6 price 12.95',
  },
  {
    id: "item_b",
    description: "",
    rule: "Item B is on disk exactly as the memo wrote it",
    pass: false,
    evidence: 'no record named "LANTERN OIL" in B:\\INVENT.DAT',
  },
];

const tally: RuleTally = { passed: 1, total: 2, word: "FAILED" };

describe("TheRule", () => {
  it("R3.6 each row carries a glyph and a word plus the rule and the verbatim evidence", () => {
    render(<TheRule checks={checks} tally={tally} />);

    // A PASS row: the check mark glyph and the PASS word, plus its evidence.
    const pass = screen.getByText(checks[0]!.rule).closest(".rule-row")!;
    expect(within(pass as HTMLElement).getByText(RULE.pass)).toBeInTheDocument();
    expect(within(pass as HTMLElement).getByText("\u2713")).toBeInTheDocument();
    expect(within(pass as HTMLElement).getByText(checks[0]!.evidence)).toBeInTheDocument();

    // A FAIL row: the cross glyph and the FAIL word, plus its verbatim evidence.
    const fail = screen.getByText(checks[1]!.rule).closest(".rule-row")!;
    expect(within(fail as HTMLElement).getByText(RULE.fail)).toBeInTheDocument();
    expect(within(fail as HTMLElement).getByText("\u2717")).toBeInTheDocument();
    expect(within(fail as HTMLElement).getByText(checks[1]!.evidence)).toBeInTheDocument();
    // The failing row's rule text carries the fail modifier, not color alone.
    expect((fail as HTMLElement).classList.contains("rule-row--fail")).toBe(true);
  });

  it("R3.6 the total line shows the outcome word and the k-of-n checks line", () => {
    render(<TheRule checks={checks} tally={tally} />);
    expect(screen.getByText("FAILED")).toBeInTheDocument();
    const total = screen.getByText(/1 of 2/);
    expect(total.textContent).toContain(RULE.checksWord);
    expect(total.textContent).toContain(RULE.passNeedsAll);
  });
});
