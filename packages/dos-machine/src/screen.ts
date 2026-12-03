// The 80x25 text screen model and pure helpers.
//
// Reading from the live emulator happens in the machine; this module holds the
// shape of a frame and the pure matching/settle helpers so they can be tested
// without an emulator. Pure and isomorphic.

/** Standard DOS text mode dimensions. */
export const SCREEN_COLS = 80;
export const SCREEN_ROWS = 25;

/** A settled 80x25 text frame: 25 rows, each a string of up to 80 chars. */
export interface TextFrame {
  /** The 25 rows of the screen, top to bottom. Trailing spaces are kept. */
  readonly rows: readonly string[];
  /** The whole screen as one newline-joined string, for matching. */
  readonly text: string;
  /** Cursor position if known, else null. */
  readonly cursor: { readonly row: number; readonly col: number } | null;
}

/**
 * Build a {@link TextFrame} from the emulator's `get_text_screen()` output,
 * which is an array of row strings. Rows are padded/trimmed to 80 columns and
 * the array to 25 rows, so the frame is always well formed.
 */
export function makeTextFrame(
  rawRows: readonly string[],
  cursor: { row: number; col: number } | null = null,
): TextFrame {
  const rows: string[] = [];
  for (let r = 0; r < SCREEN_ROWS; r++) {
    const raw = rawRows[r] ?? "";
    rows.push(normalizeRow(raw));
  }
  return {
    rows,
    text: rows.join("\n"),
    cursor: cursor ? { row: cursor.row, col: cursor.col } : null,
  };
}

/** Pad or trim a row to exactly {@link SCREEN_COLS} columns, replacing NULs with spaces. */
function normalizeRow(raw: string): string {
  // A charCode of 0 means space (steering: screen-put-char semantics).
  const cleaned = raw.replace(/\u0000/g, " ");
  if (cleaned.length >= SCREEN_COLS) return cleaned.slice(0, SCREEN_COLS);
  return cleaned.padEnd(SCREEN_COLS, " ");
}

/** One pattern to look for on screen: a substring or a regular expression. */
export type ScreenPattern = string | RegExp;

/** Does the frame's text contain the pattern? */
export function frameContains(frame: TextFrame, pattern: ScreenPattern): boolean {
  if (typeof pattern === "string") return frame.text.includes(pattern);
  return pattern.test(frame.text);
}

/** Does the frame contain every pattern given? */
export function frameContainsAll(frame: TextFrame, patterns: readonly ScreenPattern[]): boolean {
  return patterns.every((p) => frameContains(frame, p));
}
