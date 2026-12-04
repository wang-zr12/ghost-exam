import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ReplayView } from "../replay/ReplayView.js";
import {
  findRunRef,
  loadReplaysIndex,
  loadRunFile,
  type RunFile,
} from "../data/replays.js";
import { replay as copy, empty } from "../copy.js";
import "../replay/replay.css";

// The Replay route (R6.1, R6.9). It resolves the run id from the index, then
// lazy-loads the matching per-run file and hands it to the presentational
// ReplayView. A default route (/replay) resolves to the featured run. An unknown
// run id or a load failure shows the copy-deck message with a link back to the
// Hall, never a fabricated screen.

type State =
  | { phase: "loading" }
  | { phase: "missing" }
  | { phase: "error"; message: string }
  | { phase: "ready"; file: RunFile };

export function Replay(): React.JSX.Element {
  const { runId } = useParams();
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ phase: "loading" });

    void (async () => {
      try {
        const index = await loadReplaysIndex();
        const ref =
          runId === undefined
            ? index.featured
            : findRunRef(index, runId);
        if (!ref) {
          if (!cancelled) setState({ phase: "missing" });
          return;
        }
        const file = await loadRunFile(ref);
        if (!cancelled) setState({ phase: "ready", file });
      } catch (err) {
        if (!cancelled) {
          setState({
            phase: "error",
            message: err instanceof Error ? err.message : copy.traceFailed,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [runId]);

  if (state.phase === "loading") {
    return (
      <section className="replay-shell" aria-busy="true">
        <p className="replay-shell__status">{copy.loading}</p>
      </section>
    );
  }

  if (state.phase === "missing") {
    return (
      <section className="replay-shell">
        <p className="replay-shell__status">
          {runId === undefined ? empty.no_runs : copy.traceMissing}
        </p>
        <Link className="btn btn--secondary" to="/">
          {copy.backToHall}
        </Link>
      </section>
    );
  }

  if (state.phase === "error") {
    return (
      <section className="replay-shell">
        <p className="replay-shell__status">{copy.traceFailed}</p>
        <Link className="btn btn--secondary" to="/">
          {copy.backToHall}
        </Link>
      </section>
    );
  }

  return <ReplayView file={state.file} initialStep={stepFromHash()} />;
}

// Read a "#step-N" deep link (used by the Hall's "Jump to the missing step"
// CTA) into an initial step index. Returns undefined when absent or malformed.
function stepFromHash(): number | undefined {
  if (typeof window === "undefined") return undefined;
  const match = /#step-(\d+)/.exec(window.location.hash);
  return match ? Number(match[1]) : undefined;
}
