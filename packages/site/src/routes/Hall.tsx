import { useEffect, useState } from "react";
import { VerdictCard } from "../verdict/VerdictCard.js";
import type { VerdictAction } from "../verdict/actions.js";
import { verdictModelFromRun } from "../replay/runModel.js";
import { loadRunFile, type RunFile } from "../data/replays.js";
import { loadIndex, type SiteIndexFile } from "../data/loadIndex.js";
import { routerBasename } from "../basename.js";
import { HeadlineSentence } from "../hall/HeadlineSentence.js";
import { T1Table } from "../hall/T1Table.js";
import { Leaderboard } from "../hall/Leaderboard.js";
import { YourTurnBand } from "../hall/YourTurnBand.js";
import { empty, hall as hallCopy } from "../copy.js";
import "./Hall.css";

// The original Hall, now preserved on /results (R7.1-R7.8, R2.8):
//   1. the featured t1 Verdict first, above the fold, with an eyebrow saying
//      why it was picked and a single primary action into the Replay;
//   2. the computed headline finding and its subline;
//   3. the T1 table ("said done" vs "actually passed" per agent);
//   4. the leaderboard (sortable, three dominant columns);
//   5. the Your-turn band.
// Every number comes from `index.json`, built from committed runs. When no
// graded, non-pilot run exists the Hall shows the copy-deck empty line, never a
// blank or fabricated screen.

type State =
  | { phase: "loading" }
  | { phase: "empty" }
  | { phase: "error" }
  | { phase: "ready"; index: SiteIndexFile; featured: RunFile | null };

export function Hall(): React.JSX.Element {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const index = await loadIndex();
        if (!index.hasGradedRun) {
          if (!cancelled) setState({ phase: "empty" });
          return;
        }
        const featured = index.featured ? await loadRunFile(index.featured) : null;
        if (!cancelled) setState({ phase: "ready", index, featured });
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

  const { index, featured } = state;
  // The Router basename (no trailing slash except root). All in-Hall links are
  // prefixed with it so a raw anchor resolves under the Pages subpath.
  const base = routerBasename(import.meta.env.BASE_URL);
  const basePrefix = base === "/" ? "" : base;

  return (
    <div className="hall">
      {featured && <FeaturedVerdict file={featured} basePrefix={basePrefix} />}
      <HeadlineSentence counts={index.headlineCounts} />
      <T1Table rows={index.t1Table} runLinks={index.runLinks} base={basePrefix} />
      <Leaderboard
        rows={index.leaderboard}
        runLinks={index.runLinks}
        base={basePrefix}
      />
      <aside id="editor-amendment" className="results-amendment">
        <h2>One was on us.</h2>
        <p>In the first version of chore 5, our keyboard bridge ended 12 of 18 shifts when an agent typed several lines at once. We fixed it, ran all 18 again, and kept both sets. The tables above show the active ranked set.</p>
        <a href="https://github.com/wang-zr12/ghost-exam/blob/main/docs/benchmark/editor-amendment.md">Read the amendment and original T5 cohort</a>
      </aside>
      <YourTurnBand base={basePrefix} />
    </div>
  );
}

function FeaturedVerdict({
  file,
  basePrefix,
}: {
  file: RunFile;
  basePrefix: string;
}): React.JSX.Element {
  const model = verdictModelFromRun(file);
  const runId = file.trace.header.runId;
  const eyebrow =
    model.agreement === "overclaim"
      ? hallCopy.featuredOverclaim
      : hallCopy.featuredPass;

  // Every CTA on the featured card navigates into the Replay for this run. The
  // jump-missing primary carries the step as a hash the Replay reads.
  const hrefForAction = (action: VerdictAction): string => {
    const stepHash =
      action.kind === "jump-missing" && action.step !== null
        ? `#step-${action.step}`
        : "";
    return `${basePrefix}/replay/${runId}${stepHash}`;
  };

  return (
    <section className="hall__featured" aria-labelledby="hall-featured-eyebrow">
      <p id="hall-featured-eyebrow" className="hall__eyebrow mono">
        {eyebrow}
      </p>
      <VerdictCard model={model} hrefForAction={hrefForAction} />
    </section>
  );
}
