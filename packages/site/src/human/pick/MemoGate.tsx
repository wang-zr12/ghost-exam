import { humanMode } from "../../copy.js";
import type { TaskManifestEntry } from "./taskManifest.js";
import "./pick.css";

// The memo gate (R3.2-R3.5, R16.1). It shows the memo as a typed note plus the
// kind limits line and the single "Start the shift" action. It reveals NO
// checks, reference solution, grader output or other runs before submit: it
// receives only the manifest entry (id, title, memo, limits), which carries
// none of those.

export interface MemoGateProps {
  entry: TaskManifestEntry;
  onStart: () => void;
}

export function MemoGate({ entry, onStart }: MemoGateProps): React.JSX.Element {
  return (
    <section className="memo-gate">
      <article className="memo-gate__paper" aria-label="The night manager's memo">
        <p className="memo-gate__kicker mono">MEMO · ACME HARDWARE</p>
        <h1 className="memo-gate__title">
          {entry.id.toUpperCase()} {"\u00B7"} {entry.title}
        </h1>
        <p className="memo-gate__body">{entry.memo}</p>
      </article>
      <p className="memo-gate__rules mono">{humanMode.rulesLine}</p>
      <button type="button" className="btn btn--primary" onClick={onStart}>
        {humanMode.startShift}
      </button>
    </section>
  );
}
