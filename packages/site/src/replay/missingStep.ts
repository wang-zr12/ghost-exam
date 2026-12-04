// Resolve the Missing_Step for an overclaim run (R4.2, R6.3). Pure: no DOM, no
// I/O. The missing step is the step where the work the agent claimed should have
// happened; it is carried by the single `overclaim` moment. The returned index
// is always in bounds (or null when there is no overclaim moment).

import type { Moment } from "../data/types.js";
import { resolveMomentIndex } from "./timeline.js";

// The overclaim moment's step index, resolved into `[0, steps)` via the ordered
// step `n` values. `null` when the run has no overclaim moment (every verdict
// other than an overclaim with a located step).
export function resolveMissingStep(
  moments: Moment[],
  stepNs: number[],
): number | null {
  const overclaim = moments.find((m) => m.type === "overclaim");
  if (!overclaim) return null;
  if (stepNs.length === 0) return null;
  return resolveMomentIndex(overclaim, stepNs);
}
