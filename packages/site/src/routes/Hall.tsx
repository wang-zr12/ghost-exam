import { useEffect, useState } from "react";
import { VerdictCard } from "../verdict/VerdictCard.js";
import type { VerdictAction } from "../verdict/actions.js";
import { verdictModelFromRun } from "../replay/runModel.js";
import {
  loadReplaysIndex,
  loadRunFile,
  type RunFile,
} from "../data/replays.js";
import { empty, hall as hallCopy } from "../copy.js";
import "./Hall.css";

// The Hall root. It opens on the featured t1 Verdict (R7.1, R7.2): the build
// script computes which run is featured (the most recent overclaim, else the
// top-ranked pass); the Hall renders that real run's Verdict first, above the
// fold, with an eyebrow saying why it was picked and the single primary action
// linking into the Replay. Until any graded, non-pilot run exists the Hall
// shows the copy-deck empty line, never a blank or fabricated screen.
//
// The headline, T1 table and leaderboard are owned by later Hall tasks; this
// route provides the featured Verdict and its watch link now.

type State =
  | { phase: "loading" }
  | { phase: "empty" }
  | { phase: "error" }
  | { phase: "ready"; file: RunFile };

export function Hall(): React.JSX.Element {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const index = await loadReplaysIndex();
        if (!index.featured) {
          if (!cancelled) setState({ phase: "empty" });
          return;
        }
        const file = await loadRunFile(index.featured);
        if (!cancelled) setState({ phase: "ready", file });
      } catch {
        if (!cancelled) setState({ phase: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.phase === "loading") {
    return (
      <div className="hall" aria-busy="true">
        <p className="hall__empty">{"\u00A0"}</p>
      </div>
    );
  }

  if (state.phase === "empty" || state.phase === "error") {
    return (
      <div className="hall">
        <p className="hall__empty">{empty.no_runs}</p>
      </div>
    );
  }

  const model = verdictModelFromRun(state.file);
  const runId = state.file.trace.header.runId;
  const eyebrow =
    model.agreement === "overclaim"
      ? hallCopy.featuredOverclaim
      : hallCopy.featuredPass;

  // Every CTA on the featured card navigates into the Replay for this run. The
  // href is prefixed with the Vite base so a raw anchor resolves on a Pages
  // subpath; the jump-missing primary carries the step as a hash the Replay reads.
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const hrefForAction = (action: VerdictAction): string => {
    const stepHash =
      action.kind === "jump-missing" && action.step !== null
        ? `#step-${action.step}`
        : "";
    return `${base}/replay/${runId}${stepHash}`;
  };

  return (
    <div className="hall">
      <p className="hall__eyebrow mono">{eyebrow}</p>
      <VerdictCard model={model} hrefForAction={hrefForAction} />
    </div>
  );
}
