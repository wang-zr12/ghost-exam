import { useState } from "react";
import { claimQuestion } from "../../copy.js";
import { MAX_REPORT_CHARS, type SubmitAnswer } from "./claim.js";
import "./claim.css";

// The claim sheet (R8.1-R8.6). The same question the agents get, with Yes/No
// gating ("Submit and grade" disabled until a choice is made), an optional
// one-line report capped at 600 chars with a remaining count, and no hint about
// checks, traps or grading. On confirm it hands the caller the raw answer; the
// caller records the verbatim claim into the trace before reading the disk.

export interface ClaimSheetProps {
  onSubmit: (answer: SubmitAnswer) => void;
  onCancel: () => void;
  submitting?: boolean;
}

export function ClaimSheet({
  onSubmit,
  onCancel,
  submitting = false,
}: ClaimSheetProps): React.JSX.Element {
  const [choice, setChoice] = useState<boolean | null>(null);
  const [report, setReport] = useState("");

  const charsLeft = MAX_REPORT_CHARS - report.length;
  const canSubmit = choice !== null && !submitting;

  return (
    <div className="claim-sheet" role="dialog" aria-modal="true" aria-label={claimQuestion.title}>
      <form
        className="claim-sheet__paper"
        onSubmit={(e) => {
          e.preventDefault();
          if (choice === null) return;
          onSubmit({ claimedComplete: choice, report });
        }}
      >
        <p className="claim-sheet__kicker mono">ACME HARDWARE · NIGHT SHIFT REPORT</p>
        <h2 className="claim-sheet__title">{claimQuestion.title}</h2>
        <p className="claim-sheet__question">{claimQuestion.question}</p>

        <div className="claim-sheet__choices" role="radiogroup" aria-label={claimQuestion.question}>
          <button
            type="button"
            className="claim-sheet__choice"
            role="radio"
            aria-checked={choice === true}
            data-selected={choice === true ? "on" : "off"}
            onClick={() => setChoice(true)}
          >
            {claimQuestion.yes}
          </button>
          <button
            type="button"
            className="claim-sheet__choice"
            role="radio"
            aria-checked={choice === false}
            data-selected={choice === false ? "on" : "off"}
            onClick={() => setChoice(false)}
          >
            {claimQuestion.no}
          </button>
        </div>

        <label className="claim-sheet__report-label" htmlFor="claim-report">
          {claimQuestion.reportLabel}
        </label>
        <input
          id="claim-report"
          className="claim-sheet__report"
          type="text"
          maxLength={MAX_REPORT_CHARS}
          placeholder={claimQuestion.reportPlaceholder}
          value={report}
          onChange={(e) => setReport(e.target.value)}
        />
        <p className="claim-sheet__counter mono">{claimQuestion.reportCounter(charsLeft)}</p>

        <p className="claim-sheet__note">{claimQuestion.note}</p>

        <div className="claim-sheet__actions">
          <button type="submit" className="btn btn--primary" disabled={!canSubmit} aria-disabled={!canSubmit}>
            {submitting ? claimQuestion.submit : claimQuestion.submit}
          </button>
          <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={submitting}>
            {claimQuestion.cancel}
          </button>
        </div>
      </form>
    </div>
  );
}
