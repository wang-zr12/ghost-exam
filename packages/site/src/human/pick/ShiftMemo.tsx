import type { TaskManifestEntry } from './taskManifest.js';

/** Public task instructions, kept beside the machine throughout the shift. */
export function ShiftMemo({ entry }: { entry: TaskManifestEntry }): React.JSX.Element {
  return <aside className="shift-memo" aria-label="The manager's instructions">
    <article className="shift-memo__desktop">
      <p className="shift-memo__kicker">MORT'S MEMO · {entry.title}</p>
      <pre className="shift-memo__body">{entry.memo}</pre>
    </article>
    <details className="shift-memo__compact">
      <summary>Read Mort's memo · {entry.title}</summary>
      <pre className="shift-memo__body">{entry.memo}</pre>
    </details>
  </aside>;
}
