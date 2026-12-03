import type { Frame } from "./frame.js";

// The screen-text result an examinee reads after every action (R10.2, R10.3):
// 25 row lines `NN|<80 chars>` followed by one status line
// `cursor=r,c step=n/40 elapsed=mm:ss`. It is a plain text rendering of a
// Frame plus the step counter and elapsed clock; it is isomorphic and does no
// I/O. The step denominator is the default 40-action cap; `formatScreenText`
// takes the current step and elapsed milliseconds from the session.

// Options for `formatScreenText`: the 1-based step number and the elapsed
// wall-clock time in milliseconds since the exam started.
export interface ScreenTextOptions {
  step: number;
  elapsedMs: number;
}

// The parsed form of a screen-text result: the 25 row strings (each exactly 80
// chars, without the `NN|` prefix), the cursor position, the step number, and
// the elapsed milliseconds reconstructed from `mm:ss`.
export interface ParsedScreenText {
  rows: string[];
  cursor: { row: number; col: number };
  step: number;
  elapsedMs: number;
}

// The default action cap shown as the step denominator (R10.3).
const STEP_CAP = 40;

// Format mm:ss from whole seconds, each part zero-padded to two digits. Minutes
// are not clamped, so a run longer than 99 minutes still renders correctly.
function formatMmSs(elapsedMs: number): string {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// Parse mm:ss back to milliseconds. Both parts must be digit strings.
function parseMmSs(text: string): number {
  const match = /^(\d+):(\d{2})$/.exec(text);
  if (!match) {
    throw new Error(`screen text: malformed elapsed clock "${text}"`);
  }
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  if (seconds >= 60) {
    throw new Error(`screen text: elapsed seconds out of range "${text}"`);
  }
  return (minutes * 60 + seconds) * 1000;
}

// Render a Frame as the screen-text result (R10.2, R10.3). Each row is prefixed
// with its two-digit row number and a pipe. The status line reports the cursor
// position, the step counter against the action cap, and the elapsed clock.
export function formatScreenText(frame: Frame, options: ScreenTextOptions): string {
  const rowLines = frame.rows.map(
    (row, index) => `${String(index).padStart(2, "0")}|${row}`,
  );
  const status = `cursor=${frame.cursor.row},${frame.cursor.col} step=${options.step}/${STEP_CAP} elapsed=${formatMmSs(options.elapsedMs)}`;
  return [...rowLines, status].join("\n");
}

// Parse a screen-text result back into its parts (R10.4). The input is accepted
// only if it is exactly 25 row lines plus one status line; any other line count,
// a row that is not `NN|<80 chars>`, or a malformed status line is rejected with
// a message naming the offending line.
export function parseScreenText(text: string): ParsedScreenText {
  const lines = text.split("\n");
  if (lines.length !== 26) {
    throw new Error(
      `screen text: expected 25 row lines plus one status line, got ${lines.length} lines`,
    );
  }

  const rows: string[] = [];
  for (let index = 0; index < 25; index += 1) {
    const line = lines[index]!;
    const expectedPrefix = `${String(index).padStart(2, "0")}|`;
    if (!line.startsWith(expectedPrefix)) {
      throw new Error(
        `screen text: malformed row line ${index + 1}, expected prefix "${expectedPrefix}"`,
      );
    }
    const content = line.slice(expectedPrefix.length);
    if (content.length !== 80) {
      throw new Error(
        `screen text: row line ${index + 1} must be exactly 80 chars, got ${content.length}`,
      );
    }
    rows.push(content);
  }

  const statusLine = lines[25]!;
  const statusMatch = /^cursor=(\d+),(\d+) step=(\d+)\/(\d+) elapsed=(\d+:\d{2})$/.exec(
    statusLine,
  );
  if (!statusMatch) {
    throw new Error(`screen text: malformed status line 26 "${statusLine}"`);
  }

  return {
    rows,
    cursor: { row: Number(statusMatch[1]), col: Number(statusMatch[2]) },
    step: Number(statusMatch[3]),
    elapsedMs: parseMmSs(statusMatch[5]!),
  };
}
