// Baseline labels for a recorded human run (R12.2, exam-integrity §14 "Honest
// labels"). A visitor's run is anonymous by default and never joins the
// committed dataset. For the two agreed-to human baselines we bind an optional
// URL parameter (`?baseline=author` or `?baseline=friend`) to the exact
// authorized label from the copy deck, so a genuine baseline trace downloads
// with the right name. Any other value, or none, keeps the generic label.
//
// Pure: no DOM, no URL parsing side effects. The caller reads the query param
// and passes it in at header creation time; this module only maps it.

import type { TraceHeader } from "@ghost-exam/contracts";

/** The default, anonymous human-run label shown everywhere a visitor plays. */
export const DEFAULT_HUMAN_LABEL = "YOU · human run";

/**
 * The only two authorized baseline identities, verbatim from the honesty rules
 * (steering "Exam integrity" §14 and the copy deck). No real names; each states
 * what the person agreed to.
 */
const AUTHORIZED_BASELINES: Readonly<Record<string, string>> = {
  author: "Human · project author (knew the tasks)",
  friend: "Human · first-time DOS user",
};

/**
 * Resolve a `baseline` URL parameter to a candidate label. Only the two
 * authorized keys bind to a baseline label; anything else (including null, an
 * empty string, or a made-up value) returns the generic anonymous label, so no
 * visitor can mint an authoritative-looking baseline.
 */
export function resolveBaselineLabel(param: string | null | undefined): string {
  if (param == null) return DEFAULT_HUMAN_LABEL;
  return AUTHORIZED_BASELINES[param] ?? DEFAULT_HUMAN_LABEL;
}

/** Build the human candidate identity with the resolved baseline label. */
export function humanCandidateWithLabel(label: string): TraceHeader["candidate"] {
  return {
    kind: "human",
    harness: "browser",
    harnessVersion: "1",
    model: "human",
    label,
  };
}
