// The restart budget (R7.5). A shift gets one restart to the frozen snapshot
// with nothing carried over. Pure helper the Restart UI reads.

/** The number of restarts a shift is allowed. */
export const MAX_RESTARTS = 1;

/** Restarts remaining, floored at 0. */
export function restartsRemaining(used: number, max: number = MAX_RESTARTS): number {
  return Math.max(0, max - Math.max(0, used));
}

/** Whether another restart is allowed. */
export function canRestart(used: number, max: number = MAX_RESTARTS): boolean {
  return restartsRemaining(used, max) > 0;
}
