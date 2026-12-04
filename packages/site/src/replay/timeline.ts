// Pure timeline transforms for the Replay screen (R6.3, R6.10). No DOM, no I/O.
// Every tick, moment pin and the playhead must resolve to a step index inside
// `[0, steps)` and never outside, so a malformed moment step or an out-of-range
// seek can never read past the recorded frames.

import type { Moment } from "../data/types.js";

// Clamp any index into the valid range `[0, steps)`. With zero steps the only
// valid index is 0 (a defensive floor; the Replay never renders with no steps).
export function clampStep(index: number, steps: number): number {
  if (steps <= 0) return 0;
  const i = Math.trunc(index);
  if (i < 0) return 0;
  if (i > steps - 1) return steps - 1;
  return i;
}

// One timeline tick: an in-bounds step index. One tick per recorded step.
export function timelineTicks(steps: number): number[] {
  const n = Math.max(0, Math.trunc(steps));
  return Array.from({ length: n }, (_unused, i) => i);
}

// A moment pin resolved to an in-bounds tick index. The `label` is the short
// upper-case word shown on the timeline; the caller maps the moment type to it.
export interface MomentPin {
  type: Moment["type"];
  // The in-bounds step index this moment maps to.
  index: number;
  line: string;
}

// Map a moment's recorded `step` to the index of the step with that `n`, falling
// back to clamping the raw step number when no step carries that `n`. `stepNs`
// is the ordered list of each recorded step's `n` value.
export function resolveMomentIndex(
  moment: Moment,
  stepNs: number[],
): number {
  const byN = stepNs.indexOf(moment.step);
  if (byN !== -1) return byN;
  return clampStep(moment.step, stepNs.length);
}

// Build the in-bounds moment pins for a run from its moments and the ordered
// step `n` values.
export function momentPins(moments: Moment[], stepNs: number[]): MomentPin[] {
  return moments.map((m) => ({
    type: m.type,
    index: resolveMomentIndex(m, stepNs),
    line: m.line,
  }));
}
