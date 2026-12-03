// The moments detector (R11.1, R11.8).
//
// `detectMoments(trace)` runs every rule over the Trace and returns the merged
// list of Moments, ordered by step. It is a pure function of the Trace: no I/O,
// no Node built-in, so the MCP server can attach the moments to a trace's end
// record and anyone can recompute the same list from the trace alone (steering:
// moments are rule-based and reproducible). Every emitted `type` is a value of
// the contracts `MomentType` enum (R11.8).

import type { Trace } from "@ghost-exam/contracts";
import {
  loopRule,
  lostWorkRule,
  overclaimRule,
  syntaxErrorRule,
  wrongRecordRule,
  type Moment,
} from "./rules.js";

export type { Moment } from "./rules.js";

// Run every rule and return the moments ordered by step (stable within a step).
export function detectMoments(trace: Trace): Moment[] {
  const moments: Moment[] = [
    ...overclaimRule(trace),
    ...syntaxErrorRule(trace),
    ...wrongRecordRule(trace),
    ...lostWorkRule(trace),
    ...loopRule(trace),
  ];
  return moments
    .map((moment, index) => ({ moment, index }))
    .sort((a, b) => a.moment.step - b.moment.step || a.index - b.index)
    .map(({ moment }) => moment);
}
