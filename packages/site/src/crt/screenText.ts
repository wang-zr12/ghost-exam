// Turn a Frame into its 25 lines of plain text for the "Copy screen text"
// control and the CRT round-trip property (R5.6, R5.9). Pure: no DOM, no I/O.
// This is the character grid only (no row-number prefix, no status line); it is
// the readable text alternative the copy control hands to the clipboard.

import type { Frame } from "../data/types.js";

// The 25 row strings, each exactly 80 characters, as one newline-joined block.
export function screenTextLines(frame: Frame): string[] {
  return frame.rows.slice();
}

// The whole 80x25 grid as one copyable string (rows joined by newlines).
export function screenText(frame: Frame): string {
  return screenTextLines(frame).join("\n");
}
