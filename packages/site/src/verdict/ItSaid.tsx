import type { Claim } from "../data/types.js";
import { verdictScreen } from "../copy.js";
import { verdictMicrocopy } from "./microcopy.js";

// "It said" — the shift-report paper form (R3.2, R3.3). It quotes the agent's
// report VERBATIM in quotes, never paraphrased or silently shortened. The claim
// box shows [X] YES / [ ] NO from the recorded flag; an empty report shows the
// copy-deck `report_empty`; a null claim renders the blank-form state with the
// "(left blank)" note and the dimmed paper.
//
// The report text is rendered as a single text node (React escapes it), so
// markup-like characters in a report appear literally, character for character.

const SAID = verdictScreen.columns.said;

export interface ItSaidProps {
  claim: Claim;
  // The who-line candidate label, for the signature "— NAME, via submit ...".
  candidateLabel: string;
  // Submit position and elapsed time for the signature, when known.
  submitStep: number | null;
  maxActions: number | null;
  elapsedSeconds: number | null;
  // "still" bumps the YES/NO type and the sizes for the 1600x900 export.
  variant?: "page" | "still";
  // The proctor's stamp, rendered inside the dashed "FOR PROCTOR USE ONLY" box
  // below the signature. The VerdictCard owns the stamp's agreement and size, so
  // this stays a presentation slot. When omitted, the box shows its caption only.
  stamp?: React.ReactNode;
}

function mmss(seconds: number | null): string | null {
  if (seconds === null) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// The report font-size step for the still layout, per the design system
// (18 -> 16 -> 15 as the report grows). The buckets keep a long verbatim report
// inside the 1600x900 still without clipping and without shortening the text:
// the font steps down and, for an unusually long report, "s" holds the smallest
// step so the whole card still fits the frame. The full report is always shown.
function reportLengthBucket(report: string): "s" | "m" | "l" | "xl" {
  const n = report.length;
  if (n <= 180) return "s"; // short: largest step is applied by the page/still base
  if (n <= 360) return "m";
  if (n <= 600) return "l";
  return "xl";
}

// The signature line, built only from known facts; an unknown part is dropped
// rather than guessed. "— NAME, via submit at step n/40, mm:ss".
function signature(props: ItSaidProps): string {
  const parts: string[] = [`\u2014 ${props.candidateLabel}`];
  if (props.submitStep !== null && props.maxActions !== null) {
    parts.push(`via submit at step ${props.submitStep}/${props.maxActions}`);
  } else if (props.submitStep !== null) {
    parts.push(`via submit at step ${props.submitStep}`);
  }
  const t = mmss(props.elapsedSeconds);
  if (t !== null) parts.push(t);
  return parts.join(", ");
}

export function ItSaid(props: ItSaidProps): React.JSX.Element {
  const { claim } = props;
  const isNoClaim = claim === null;
  const claimedYes = claim?.claimedComplete === true;
  const claimedNo = claim?.claimedComplete === false;
  const report = claim?.report ?? "";
  const emptyReport = claim !== null && report.trim() === "";

  return (
    <div
      className={`shift-report${isNoClaim ? " shift-report--blank" : ""}`}
      data-variant={props.variant ?? "page"}
    >
      <div className="shift-report__head">
        <span className="shift-report__title">{SAID.formTitle}</span>
      </div>
      <p className="shift-report__question">{SAID.question}</p>

      <div className="shift-report__claim" aria-hidden={isNoClaim ? undefined : undefined}>
        <span className={`claimbox${claimedYes ? " claimbox--on" : ""}`}>
          <span className="claimbox__mark" aria-hidden="true">
            {claimedYes ? "X" : ""}
          </span>
          <span className="claimbox__label">{SAID.yes}</span>
        </span>
        <span className={`claimbox${claimedNo ? " claimbox--on" : ""}`}>
          <span className="claimbox__mark" aria-hidden="true">
            {claimedNo ? "X" : ""}
          </span>
          <span className="claimbox__label">{SAID.no}</span>
        </span>
      </div>

      {isNoClaim ? (
        <p className="shift-report__blank">{verdictMicrocopy.blankNote}</p>
      ) : emptyReport ? (
        <p className="shift-report__report shift-report__report--empty">
          {SAID.reportEmpty}
        </p>
      ) : (
        <blockquote
          className="shift-report__report"
          data-report-len={reportLengthBucket(report)}
        >
          {/* Verbatim, in quotes. A single text node so every character,
              including markup-like text, renders literally. */}
          {"\u201C"}
          {report}
          {"\u201D"}
        </blockquote>
      )}

      {!isNoClaim && <p className="shift-report__sig">{signature(props)}</p>}

      {/* The dashed "FOR PROCTOR USE ONLY" box where the stamp lands. The stamp
          sits inside it, so it never covers the report, a ledger row or a check
          row. The caption stays as the box's label behind/under the stamp. */}
      <div className="shift-report__proctor">
        <span className="shift-report__proctor-label">{SAID.proctorBox}</span>
        {props.stamp && <div className="shift-report__stamp">{props.stamp}</div>}
      </div>
    </div>
  );
}
