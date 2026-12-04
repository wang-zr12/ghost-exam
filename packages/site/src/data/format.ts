// Pure formatting and not-run helpers for the Hall and the leaderboard (R2.6).
// No DOM, no I/O. A metric that is `null`/absent is "not run" and renders as the
// copy-deck dash, never as 0; a real 0 renders as "0". Rates render as whole
// percents with the count kept nearby by the caller (the design forbids a bare
// rounded percent). Money and counts use tabular figures at the call site.

// The dash shown for an absent/"not run" metric. One em dash, matching the
// design system ("—" for not run, never 0).
export const NOT_RUN_DASH = "\u2014";

// Render a metric cell: the formatted value, or the dash when it is null or
// undefined. A real 0 is formatted by `format`, never swallowed.
export function cell(
  value: number | null | undefined,
  format: (v: number) => string,
): string {
  if (value === null || value === undefined) return NOT_RUN_DASH;
  return format(value);
}

// A rate in [0, 1] as a whole-number percent, e.g. 0.667 -> "67%". The caller
// keeps the underlying count beside it; this never stands alone as the only
// number.
export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

// A count as an integer string (tabular figures applied in CSS).
export function count(value: number): string {
  return String(Math.round(value));
}

// A score in [0, 1] to two decimals, e.g. 1 -> "1.00", 0.5 -> "0.50".
export function score(value: number): string {
  return value.toFixed(2);
}

// API-equivalent US dollars, e.g. 0.0321 -> "$0.03", 1.5 -> "$1.50". The label
// ("API-equivalent", "estimate") is the caller's; this is only the figure.
export function money(value: number): string {
  if (value > 0 && value < 0.005) return "<$0.01";
  return `$${value.toFixed(2)}`;
}

// The fiction clock, frozen at 31 October 1991, 23:47. Returns the display
// string in the fiction's format and the machine-readable ISO value for a
// <time datetime> (R11.6). It is a constant here because every screen shows the
// same frozen moment; a real per-run timestamp uses `isoFromEpoch` below.
export function fictionClock(): { display: string; iso: string } {
  return { display: "THU 31 OCT 1991 \u00B7 23:47", iso: "1991-10-31T23:47:00" };
}

// A real wall-clock timestamp (ms since epoch) as an ISO string for a
// <time datetime>, so a replay's receipt time stays machine-readable even while
// the shown label uses the fiction format.
export function isoFromEpoch(ms: number): string {
  return new Date(ms).toISOString();
}

// A duration in seconds as mm:ss, e.g. 27 -> "0:27", 185 -> "3:05".
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}
