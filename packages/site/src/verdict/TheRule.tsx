import type { CheckResult } from "../data/types.js";
import { verdictScreen } from "../copy.js";
import type { RuleTally } from "./model.js";

// "The rule" — one row per public check (R3.6). Each row carries a PASS (✓, bone
// outline) or FAIL (✗, proctor-red fill) mark with BOTH a glyph and the word, so
// the status never relies on color alone. The plain-English `rule` and the
// grader's `evidence` string are shown verbatim. The column closes with the
// outcome word and "k of n checks · pass needs all".
//
// A failing check's rule text takes the high-contrast red variant; a passing
// check's text stays bone (pass states are never green).

const RULE = verdictScreen.columns.rule;

function CheckRow({ check }: { check: CheckResult }): React.JSX.Element {
  const pass = check.pass;
  return (
    <div className={`rule-row${pass ? "" : " rule-row--fail"}`}>
      <span
        className={`rule-mark${pass ? " rule-mark--pass" : " rule-mark--fail"}`}
      >
        <span className="rule-mark__glyph" aria-hidden="true">
          {pass ? "\u2713" : "\u2717"}
        </span>
        <span className="rule-mark__word">{pass ? RULE.pass : RULE.fail}</span>
      </span>
      <span className="rule-row__body">
        <span className="rule-row__text">{check.rule}</span>
        {check.evidence !== "" && (
          <span className="rule-row__evidence">{check.evidence}</span>
        )}
      </span>
    </div>
  );
}

export interface TheRuleProps {
  checks: CheckResult[];
  tally: RuleTally;
}

export function TheRule({ checks, tally }: TheRuleProps): React.JSX.Element {
  return (
    <div className="rule">
      <div className="rule__rows">
        {checks.map((c) => (
          <CheckRow key={c.id} check={c} />
        ))}
      </div>
      <p className="rule__total">
        <span className="rule__outcome">{tally.word}</span>
        <span className="rule__tally">
          {tally.passed} of {tally.total} {RULE.checksWord} {"\u00B7"} {RULE.passNeedsAll}
        </span>
      </p>
    </div>
  );
}
