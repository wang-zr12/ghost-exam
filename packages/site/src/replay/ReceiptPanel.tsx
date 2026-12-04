import { replay as copy } from "../copy.js";
import type { Receipt, Trace } from "../data/types.js";

// The receipt panel (R6.6): harness + version, reported model, tokens
// (in / cached / out), the API-equivalent cost labeled an estimate, steps, wall
// time, restarts and the short exam hash. A missing field shows "not reported",
// never 0. A human run has no tokens or cost.

export interface ReceiptPanelProps {
  receipt: Receipt | null;
  trace: Trace;
  isHuman: boolean;
}

// Render a nullable number as a tabular value or "not reported".
function num(value: number | null | undefined): string {
  return value === null || value === undefined
    ? copy.notReported
    : value.toLocaleString("en-US");
}

function Field({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="receipt__field">
      <dt className="receipt__label">{label}</dt>
      <dd className="receipt__value mono">{value}</dd>
    </div>
  );
}

export function ReceiptPanel({
  receipt,
  trace,
  isHuman,
}: ReceiptPanelProps): React.JSX.Element {
  const totals = trace.end.totals;
  const shortHash = trace.header.taskSha256.slice(0, 12);

  return (
    <section className="receipt" aria-label={copy.receiptTitle}>
      <h3 className="receipt__title">{copy.receiptTitle}</h3>
      <dl className="receipt__fields">
        <Field
          label="Harness"
          value={
            receipt
              ? `${receipt.harness} ${receipt.harnessVersion}`.trim()
              : `${trace.header.candidate.harness} ${trace.header.candidate.harnessVersion}`.trim()
          }
        />
        <Field
          label="Model"
          value={receipt?.model ?? trace.header.candidate.model}
        />
        {!isHuman && (
          <>
            <Field label="Tokens in" value={num(receipt?.tokens.inputTokens)} />
            <Field
              label="Tokens cached"
              value={num(receipt?.tokens.cachedInputTokens)}
            />
            <Field
              label="Tokens out"
              value={num(receipt?.tokens.outputTokens)}
            />
            <Field
              label="API-equivalent (est.)"
              value={
                receipt?.apiEquivalentUsd === null ||
                receipt?.apiEquivalentUsd === undefined
                  ? copy.notReported
                  : `$${receipt.apiEquivalentUsd.toFixed(2)}`
              }
            />
          </>
        )}
        <Field label="Steps" value={num(totals.steps)} />
        <Field
          label="Wall time"
          value={
            receipt
              ? `${(receipt.wallMs / 1000).toFixed(1)}s`
              : `${totals.seconds}s`
          }
        />
        <Field label="Restarts" value={num(totals.restarts)} />
        <Field label="Exam hash" value={shortHash} />
      </dl>
    </section>
  );
}
