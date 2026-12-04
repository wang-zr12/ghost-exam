import type { Agreement } from "../data/types.js";
import { verdictScreen } from "../copy.js";
import type { VerdictModel } from "./model.js";
import type { VerdictAction } from "./actions.js";
import { ItSaid } from "./ItSaid.js";
import { DiskSays } from "./DiskSays.js";
import { TheRule } from "./TheRule.js";
import { Stamp } from "./Stamp.js";
import "./verdict.css";

// The VerdictCard: the product's centerpiece (R3.1, R3.8, R3.9, R3.10, R4.1,
// R4.6). An <article> whose heading is the computed two-line headline; three
// <section> columns labeled by the copy-deck column labels; the proctor stamp as
// role="img" with its caption in the reserved zone. The who-line uses the
// copy-deck header facts (task, candidate, exact model id, run id, attempt k of
// n, exam version). Layout follows the viewport (page ≥1024, still 1600x900
// without nav/buttons, stacked ≤720) and keeps the claim and verdict as the
// readable layer at 320px, not in tooltips.
//
// Proctor red means the proctor is speaking: the stamp, the FAIL marks, the
// missing row and the one primary button. Pass states are bone, never green.
//
// The card is a pure presentation component: it takes a built VerdictModel and
// renders it, so a test (or the stills export) can mount it directly with
// fixture data without any fixture route or product data.

const COLS = verdictScreen.columns;

export type VerdictLayout = "page" | "still" | "stacked";

export interface VerdictCardProps {
  model: VerdictModel;
  // Force a layout for the still export or a test; by default CSS drives it from
  // the viewport. "still" also drops the nav/buttons per the design.
  layout?: VerdictLayout;
  // Optional hrefs for the CTAs. When a CTA has an href it renders as a real
  // link. When it has neither an href nor an `onAction` handler it renders as a
  // disabled-looking non-navigating control.
  hrefForAction?: (action: VerdictAction) => string | undefined;
  // Optional click handler for CTAs that act in place (the Replay player wires
  // watch/replay/jump here). A CTA with no href uses this to become a real,
  // functional button; each action fires once per click.
  onAction?: (action: VerdictAction) => void;
}

// The second headline line takes proctor red only when the proctor is pointing
// at a disagreement (overclaim, underclaim). An honest or no-claim second line
// stays dim bone.
function line2IsProctor(agreement: Agreement): boolean {
  return agreement === "overclaim" || agreement === "underclaim";
}

function WhoLine({ model }: { model: VerdictModel }): React.JSX.Element {
  const w = model.who;
  const attempt =
    w.attempt !== null && w.attemptsTotal !== null
      ? `attempt ${w.attempt} of ${w.attemptsTotal}`
      : null;
  // Don't repeat the exact model id when the candidate label already equals or
  // embeds it (e.g. "api-loop · gpt-4o"); the distinct label alone is enough.
  // When the label omits the model, both are shown so no exact fact is lost.
  const model_ = w.model.trim();
  const label = w.candidateLabel.trim();
  const showModel =
    model_ !== "" && label !== model_ && !label.includes(model_);
  return (
    <div className="verdict__who">
      <p className="verdict__who-task">
        {w.taskIdUpper} {"\u00B7"} {w.taskTitle.toUpperCase()}{w.taskIdUpper === "T1" && <> {"\u00B7"} THE HERO TASK</>}
      </p>
      <p className="verdict__who-agent">
        <span className="verdict__who-name">{w.candidateLabel}</span>
        {showModel && (
          <>
            {" \u00B7 "}
            <span className="verdict__who-model mono">{w.model}</span>
          </>
        )}
      </p>
      <p className="verdict__who-meta mono">
        {w.runId}
        {attempt && (
          <>
            {" \u00B7 "}
            {attempt}
          </>
        )}
        {" \u00B7 "}
        exam {w.examVersion}
      </p>
    </div>
  );
}

function Cta({
  action,
  primary,
  href,
  onAction,
}: {
  action: VerdictAction;
  primary: boolean;
  href: string | undefined;
  onAction: ((action: VerdictAction) => void) | undefined;
}): React.JSX.Element {
  const className = primary ? "btn btn--primary" : "btn btn--secondary";
  // The "jump" primary carries the step hint the design shows as a trailing
  // meta ("step n"); it is a measured number from the trace, never a literal.
  const hint =
    action.kind === "jump-missing" && action.step !== null
      ? `step ${action.step}`
      : null;
  const inner = (
    <>
      {primary && <span className="btn__play" aria-hidden="true">{"\u25B6"}</span>}
      {action.label}
      {hint && <span className="btn__hint mono">{hint}</span>}
    </>
  );
  if (href !== undefined) {
    return (
      <a className={className} href={href}>
        {inner}
      </a>
    );
  }
  if (onAction !== undefined) {
    return (
      <button type="button" className={className} onClick={() => onAction(action)}>
        {inner}
      </button>
    );
  }
  return (
    <button type="button" className={className} aria-disabled="true" disabled>
      {inner}
    </button>
  );
}

export function VerdictCard({
  model,
  layout,
  hrefForAction,
  onAction,
}: VerdictCardProps): React.JSX.Element {
  const { headline } = model.summary;
  const forcedLayout = layout ?? "auto";
  const isStill = layout === "still";
  const proctorLine2 = line2IsProctor(model.agreement);
  const itSaidVariant = isStill ? "still" : "page";

  return (
    <article
      className={`verdict verdict--${model.agreement}`}
      data-layout={forcedLayout}
    >
      <header className="verdict__header">
        <h1 className="verdict__headline">
          <span className="verdict__headline-1">{headline.line1}</span>
          {headline.line2 !== "" && (
            <span
              className={`verdict__headline-2${
                proctorLine2 ? " verdict__headline-2--proctor" : ""
              }`}
            >
              {headline.line2}
            </span>
          )}
        </h1>
        <WhoLine model={model} />
      </header>

      <div className="verdict__columns">
        <section className="verdict__col verdict__col--said" aria-label={COLS.said.label}>
          <div className="verdict__col-head">
            <span className="verdict__col-label">{COLS.said.label}</span>
            <span className="verdict__col-caption mono">{COLS.said.reportCaption}</span>
          </div>
          <ItSaid
            claim={model.claim}
            candidateLabel={model.who.candidateLabel}
            submitStep={model.submitStep}
            maxActions={model.maxActions}
            elapsedSeconds={model.elapsedSeconds}
            variant={itSaidVariant}
            stamp={<Stamp agreement={model.agreement} size={isStill ? "still" : "hero"} />}
          />
        </section>

        <section className="verdict__col verdict__col--disk" aria-label={COLS.disk.label}>
          <div className="verdict__col-head">
            <span className="verdict__col-label">{COLS.disk.label}</span>
            <span className="verdict__col-caption mono">{COLS.disk.caption}</span>
          </div>
          <DiskSays ledger={model.ledger} />
        </section>

        <section className="verdict__col verdict__col--rule" aria-label={COLS.rule.label}>
          <div className="verdict__col-head">
            <span className="verdict__col-label">{COLS.rule.label}</span>
            <span className="verdict__col-caption mono">{COLS.rule.caption}</span>
          </div>
          <TheRule checks={model.checks} tally={model.tally} />
        </section>
      </div>

      {!isStill && (
        <div className="verdict__actions">
          <Cta
            action={model.actions.primary}
            primary
            href={hrefForAction?.(model.actions.primary)}
            onAction={onAction}
          />
          {model.actions.secondary.map((a) => (
            <Cta
              key={a.kind}
              action={a}
              primary={false}
              href={hrefForAction?.(a)}
              onAction={onAction}
            />
          ))}
        </div>
      )}
    </article>
  );
}
