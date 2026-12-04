// Pure primary/secondary action selection for the Verdict screen (R4.2, R4.3).
// No DOM, no I/O.
//
// Exactly one primary action per screen (the single proctor-red button). On an
// overclaim the primary jumps to the step where the missing work should have
// happened; on every other verdict the primary watches the run from where it
// matters, and there is NO missing-step jump. The secondary action replays from
// the start. Words come from docs/copy/copy-deck.md verbatim.

import type { Agreement } from "../data/types.js";

// Copy-deck strings, verbatim.
//   verdict_screen.actions.jump  / .replay / .trace
//   cta.watch_run
const LABELS = {
  jump: "Jump to the missing step",
  replay: "Replay from the start",
  trace: "Open the trace in the repo",
  watchRun: "Watch this run",
} as const;

// A kind names the behaviour so the view can wire the right handler.
export type VerdictActionKind = "jump-missing" | "watch-run" | "replay" | "trace";

export interface VerdictAction {
  kind: VerdictActionKind;
  label: string;
  // Only set for `jump-missing`: the step the overclaim is linked to. The view
  // resolves the actual missing step from the trace; this carries the step index
  // the pure helper was given, or `null` when none was resolved.
  step: number | null;
}

export interface VerdictActions {
  // Exactly one primary action, the single proctor-red button.
  primary: VerdictAction;
  // Zero or more secondary actions, in display order.
  secondary: VerdictAction[];
}

export interface ActionsInput {
  agreement: Agreement;
  // The resolved missing step for an overclaim, or `null` when none is known.
  missingStep: number | null;
}

// selectActions (R4.2, R4.3): the one primary action and the secondaries.
//
// - overclaim WITH a resolved missing step -> primary "Jump to the missing
//   step"; secondary "Replay from the start".
// - every other verdict (and an overclaim whose missing step could not be
//   resolved) -> primary "Watch this run"; secondary "Replay from the start".
//   No missing-step jump is offered.
export function selectActions(input: ActionsInput): VerdictActions {
  const replay: VerdictAction = {
    kind: "replay",
    label: LABELS.replay,
    step: null,
  };

  if (input.agreement === "overclaim" && input.missingStep !== null) {
    return {
      primary: {
        kind: "jump-missing",
        label: LABELS.jump,
        step: input.missingStep,
      },
      secondary: [replay],
    };
  }

  return {
    primary: {
      kind: "watch-run",
      label: LABELS.watchRun,
      step: null,
    },
    secondary: [replay],
  };
}

export { LABELS as verdictActionLabels };
