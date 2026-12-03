// The single path from the machine's settled screen to a tool result.
//
// The dos-machine `settle`/`readScreen` returns a dos-machine `TextFrame` (25
// rows of up to 80 chars, with a nullable cursor). The contract `Frame` is 25
// rows of exactly 80 chars with a required cursor. This module adapts the one
// to the other at the single screen boundary (it defines no new shared type),
// and formats the examinee-facing screen-text result.
//
// The screen-text format is fixed by the contract (R5.2): 25 row lines
// `NN|<80 chars>` plus one status line `cursor=r,c step=n/40 elapsed=mm:ss`.
// When `@ghost-exam/contracts` exports `formatScreenText`, this local formatter
// is replaced by that import; the output already matches so the surface does not
// drift. English throughout (R13.4).

import type { Frame } from "@ghost-exam/contracts";

/** The dos-machine settled frame shape (a structural subset we depend on). */
export interface TextFrameLike {
  readonly rows: readonly string[];
  readonly cursor: { readonly row: number; readonly col: number } | null;
}

const ROWS = 25;
const COLS = 80;

/** Pad or trim a row to exactly 80 columns, replacing any NUL with a space. */
function normalizeRow(raw: string): string {
  const cleaned = raw.replace(/\u0000/g, " ");
  if (cleaned.length >= COLS) return cleaned.slice(0, COLS);
  return cleaned.padEnd(COLS, " ");
}

/** Clamp a value into an inclusive integer range. */
function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  const n = Math.trunc(value);
  return n < min ? min : n > max ? max : n;
}

/**
 * Adapt a dos-machine `TextFrame` to the contract `Frame`: exactly 25 rows of
 * 80 characters and a cursor (defaulting to 0,0 when the machine reported none).
 * This is the only type bridge between the two packages.
 */
export function toContractFrame(frame: TextFrameLike): Frame {
  const rows: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    rows.push(normalizeRow(frame.rows[r] ?? ""));
  }
  const cursor = frame.cursor
    ? { row: clamp(frame.cursor.row, 0, ROWS - 1), col: clamp(frame.cursor.col, 0, COLS - 1) }
    : { row: 0, col: 0 };
  return { rows, cursor };
}

/** Inputs to the status line, from the session's counting and clock. */
export interface ScreenTextStatus {
  /** The current action count (0 at start_exam). */
  readonly step: number;
  /** The task's action cap, shown as the denominator. */
  readonly maxActions: number;
  /** Elapsed time in milliseconds since the clock started. */
  readonly elapsedMs: number;
}

/** Format elapsed milliseconds as `mm:ss`, clamped at zero. */
function formatElapsed(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(mm)}:${pad(ss)}`;
}

/**
 * Produce the canonical screen-text result for a contract `Frame`: 25 lines
 * `NN|<80 chars>` (NN is the two-digit, zero-padded row number 00..24) followed
 * by one status line `cursor=r,c step=n/40 elapsed=mm:ss` (R5.2, R5.3, R5.4).
 */
export function formatScreenText(frame: Frame, status: ScreenTextStatus): string {
  const lines: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    const nn = String(r).padStart(2, "0");
    lines.push(`${nn}|${frame.rows[r]}`);
  }
  const { row, col } = frame.cursor;
  const statusLine =
    `cursor=${row},${col} ` +
    `step=${status.step}/${status.maxActions} ` +
    `elapsed=${formatElapsed(status.elapsedMs)}`;
  lines.push(statusLine);
  return lines.join("\n");
}
