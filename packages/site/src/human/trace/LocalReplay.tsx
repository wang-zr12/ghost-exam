// Local replay of a recorded Human_Trace (R13.1, R13.4). The visitor's run is
// never written to `runs/` and never joins the dataset, so there is no per-run
// file to fetch; instead we build an in-memory `RunFile` from the trace plus
// the public task presentation and hand it to the shared `ReplayView`. Reusing
// the Replay Theater means a human run steps through its recorded frames and
// jumps to a linked missing step exactly as an agent run does, with no new
// player (R1.4, R10.1).

import { useMemo } from "react";
import type { Trace } from "@ghost-exam/contracts";
import { ReplayView } from "../../replay/ReplayView.js";
import type { RunFile } from "../../data/replays.js";
import type { LedgerPresentation } from "../../data/types.js";

export interface LocalReplayProps {
  /** The assembled, schema-valid Human_Trace. */
  trace: Trace;
  /** The public ledger presentation from the loaded grading spec. */
  presentation: LedgerPresentation;
  /** The task title, for the run header. */
  taskTitle: string;
  /** The exam version the shift sat. */
  examVersion: string;
  /** The action cap, for the Verdict signature. */
  maxActions: number | null;
  /** Open on this step (e.g. a jump to the missing step). */
  initialStep?: number;
}

/** Render a local, in-browser replay of the human run via the shared theater. */
export function LocalReplay(props: LocalReplayProps): React.JSX.Element {
  const file: RunFile = useMemo(
    () => ({
      ref: {
        candidate: "human-local",
        taskId: props.trace.header.taskId,
        runId: props.trace.header.runId,
      },
      trace: props.trace,
      // A human run reports no tokens or cost: the receipt is absent, never 0.
      receipt: null,
      taskTitle: props.taskTitle,
      examVersion: props.examVersion,
      presentation: props.presentation,
      attempt: null,
      attemptsTotal: null,
      // Not a pilot: a local human run is simply off the leaderboard.
      pilot: false,
      maxActions: props.maxActions,
    }),
    [props.trace, props.presentation, props.taskTitle, props.examVersion, props.maxActions],
  );

  return <ReplayView file={file} initialStep={props.initialStep} />;
}
