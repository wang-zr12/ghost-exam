// The Trace-header candidate identity for an attempt, shared by `pilot` and
// `run`. The candidate records the actual harness build: the harness version is
// read from the resolved Harness, not hard-coded to "unknown", so the Trace
// candidate reflects the CLI that actually ran (R6.3 companion; honest labels).
//
// `run` produces a plain candidate; `pilot` tags the label "(pilot)" so pilot
// attempts are visibly pre-freeze and never confused with a real result (R9.2).

import type { Harness } from "../harness/types.js";
import type { CandidateIdentity } from "../attempt/serverConfig.js";

export interface CandidateInput {
  readonly harness: Harness;
  readonly model: string;
  // True for pilot attempts: tags the label pre-freeze (R9.2).
  readonly pilot: boolean;
}

/**
 * Map a resolved harness + model to the contracts Trace-header candidate. The
 * `fake` and `api` harnesses map to the `api-loop` candidate harness; the real
 * CLIs keep their own names. The harness version is taken verbatim from the
 * resolved Harness.
 */
export function candidateFor(input: CandidateInput): CandidateIdentity {
  const { harness, model, pilot } = input;
  const suffix = pilot ? " (pilot)" : "";

  if (harness.name === "fake") {
    return {
      kind: "other",
      harness: "api-loop",
      harnessVersion: harness.version,
      model,
      label: `fake/${model}${suffix}`,
    };
  }

  const harnessName: CandidateIdentity["harness"] =
    harness.name === "api" ? "api-loop" : harness.name;

  return {
    kind: harness.name === "api" ? "other" : "agent",
    harness: harnessName,
    // Use the actual harness build, not a placeholder.
    harnessVersion: harness.version,
    model,
    label: `${harness.name}/${model}${suffix}`,
  };
}
