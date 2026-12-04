// The kind limits meter (R7.1, R7.3, R7.4). It maps elapsed time and burst
// count to a meter state (normal | warning | over) and produces the
// limit-reached outcome. The constants match the MCP server's exam exactly:
// 40 actions and 10 minutes, one restart. One Action_Burst is one counted
// action, so `bursts` is the same count the 40-action cap watches.
//
// Pure: no DOM, no timers. The React layer samples a clock and calls these.

/** The action cap: 40 counted actions (bursts). */
export const MAX_ACTIONS = 40;

/** The time cap: 10 minutes. */
export const MAX_SECONDS = 600;

/** Fraction of a limit at which the meter warns (design: >= 80%). */
export const WARNING_FRACTION = 0.8;

/** The meter state for display and gating. */
export type MeterState = "normal" | "warning" | "over";

/** Why the shift ended at a limit. */
export type LimitOutcome = "time-limit" | "action-cap";

/** Inputs to the meter: elapsed time in ms and the burst (action) count. */
export interface MeterInput {
  readonly elapsedMs: number;
  readonly bursts: number;
  readonly maxActions?: number;
  readonly maxSeconds?: number;
}

function clampNonNegative(n: number): number {
  return n > 0 ? n : 0;
}

/**
 * The meter state. `over` the instant either limit is reached (>= the cap);
 * `warning` once either limit passes {@link WARNING_FRACTION}; else `normal`.
 * State is monotonic as time and bursts only grow.
 */
export function meterState(input: MeterInput): MeterState {
  const maxActions = input.maxActions ?? MAX_ACTIONS;
  const maxSeconds = input.maxSeconds ?? MAX_SECONDS;
  const seconds = clampNonNegative(input.elapsedMs) / 1000;
  const bursts = clampNonNegative(input.bursts);

  if (seconds >= maxSeconds || bursts >= maxActions) return "over";
  if (
    seconds >= maxSeconds * WARNING_FRACTION ||
    bursts >= maxActions * WARNING_FRACTION
  ) {
    return "warning";
  }
  return "normal";
}

/**
 * The limit-reached outcome, or null when no limit is reached. Time is checked
 * first when both are reached; the action cap otherwise.
 */
export function limitOutcome(input: MeterInput): LimitOutcome | null {
  const maxActions = input.maxActions ?? MAX_ACTIONS;
  const maxSeconds = input.maxSeconds ?? MAX_SECONDS;
  const seconds = clampNonNegative(input.elapsedMs) / 1000;
  const bursts = clampNonNegative(input.bursts);
  if (seconds >= maxSeconds) return "time-limit";
  if (bursts >= maxActions) return "action-cap";
  return null;
}

/** Whole seconds remaining before the time cap, floored at 0. */
export function secondsRemaining(input: MeterInput): number {
  const maxSeconds = input.maxSeconds ?? MAX_SECONDS;
  const elapsed = Math.floor(clampNonNegative(input.elapsedMs) / 1000);
  return Math.max(0, maxSeconds - elapsed);
}

/** Format `mm:ss` from whole seconds. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${String(ss).padStart(2, "0")}`;
}
