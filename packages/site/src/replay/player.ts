// Map the playback clock to a current step index at speed 1x/2x/4x (R6.2).
// Pure: no DOM, no I/O. The player advances one step per fixed interval; the
// speed multiplies how many steps elapse for a given wall-clock delta. The
// result is always clamped into `[0, steps)`.

import { clampStep } from "./timeline.js";

// Supported playback speeds.
export type PlaySpeed = 1 | 2 | 4;

// The base interval between steps at 1x, in milliseconds. A replay is a
// keystroke-by-keystroke walk, so a steady beat reads better than real timing.
export const BASE_STEP_MS = 900;

// The step index reached after `elapsedMs` of playback from `fromIndex` at
// `speed`, over a run of `steps` recorded frames. Clamped in bounds.
export function stepAtClock(
  fromIndex: number,
  elapsedMs: number,
  speed: PlaySpeed,
  steps: number,
): number {
  const advanced = Math.floor((elapsedMs * speed) / BASE_STEP_MS);
  return clampStep(fromIndex + advanced, steps);
}

// Whether playback has reached the last step (so the Verdict can swap in).
export function atEnd(index: number, steps: number): boolean {
  return steps > 0 && index >= steps - 1;
}
