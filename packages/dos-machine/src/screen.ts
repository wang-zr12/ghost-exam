// The 80x25 text screen model and pure helpers.
//
// Reading from the live emulator happens in the machine; this module holds the
// shape of a frame and the pure matching/settle helpers so they can be tested
// without an emulator. Pure and isomorphic.

/** Standard DOS text mode dimensions. */
export const SCREEN_COLS = 80;
export const SCREEN_ROWS = 25;

/**
 * One decoded colour cell. `fg`/`bg` are VGA attribute indices (0..15) and
 * `blink` is the high attribute bit. Shape matches the contracts `Frame`
 * attribute cell so the MCP mapping is a straight copy.
 */
export interface AttrCell {
  readonly fg: number;
  readonly bg: number;
  readonly blink: boolean;
}

/** A settled 80x25 text frame: 25 rows, each a string of up to 80 chars. */
export interface TextFrame {
  /** The 25 rows of the screen, top to bottom. Trailing spaces are kept. */
  readonly rows: readonly string[];
  /** The whole screen as one newline-joined string, for matching. */
  readonly text: string;
  /** Cursor position if known, else null. */
  readonly cursor: { readonly row: number; readonly col: number } | null;
  /**
   * Per-cell colours, 25 rows of 80 cells, present only when real attribute
   * bytes were read from the VGA. Omitted (text-only) when no colour source
   * works headless, per the contract. Never guessed.
   */
  readonly attrs?: readonly (readonly AttrCell[])[];
}

/**
 * Decode one VGA text-mode attribute byte into {@link AttrCell}:
 * low nibble is foreground, bits 4..6 are background, bit 7 is blink.
 */
export function decodeAttr(byte: number): AttrCell {
  const b = byte & 0xff;
  return {
    fg: b & 0x0f,
    bg: (b >> 4) & 0x07,
    blink: (b & 0x80) !== 0,
  };
}

/**
 * Build a {@link TextFrame} from the emulator's `get_text_screen()` output,
 * which is an array of row strings. Rows are padded/trimmed to 80 columns and
 * the array to 25 rows, so the frame is always well formed. When `attrs` is
 * given it must already be 25x80 decoded cells; it is attached as-is.
 */
export function makeTextFrame(
  rawRows: readonly string[],
  cursor: { row: number; col: number } | null = null,
  attrs: readonly (readonly AttrCell[])[] | null = null,
): TextFrame {
  const rows: string[] = [];
  for (let r = 0; r < SCREEN_ROWS; r++) {
    const raw = rawRows[r] ?? "";
    rows.push(normalizeRow(raw));
  }
  const base = {
    rows,
    text: rows.join("\n"),
    cursor: cursor ? { row: cursor.row, col: cursor.col } : null,
  };
  return attrs ? { ...base, attrs } : base;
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

/**
 * The default DOS text attribute: light grey on black, no blink (0x07).
 * A plain command-line screen is uniform 0x07; a full-screen text UI (FreeDOS
 * EDIT, VIM) paints coloured regions, so its attribute set is wider.
 */
export const DEFAULT_DOS_ATTR_BYTE = 0x07;

/**
 * Decide, from colour attributes alone, whether the screen is a full-screen
 * text UI rather than the plain DOS command line. This is a neutral hardware
 * property (the VGA attribute bytes), not a task id or any hint about the
 * program: a command line is overwhelmingly the default 0x07 attribute, while
 * a TUI colours a large share of cells differently (menu bar, frame, fields).
 *
 * Returns false when no attributes were captured, so the caller falls back to
 * the fast DOS keyboard path by default.
 *
 * @param minColouredCells how many non-default cells mark a TUI. The FreeDOS
 *   EDIT frame colours hundreds of cells; a stray coloured prompt does not.
 */
export function isFullScreenTextUi(frame: TextFrame, minColouredCells = 160): boolean {
  const attrs = frame.attrs;
  if (!attrs) return false;
  let coloured = 0;
  for (const row of attrs) {
    for (const cell of row) {
      const byte = (cell.fg & 0x0f) | ((cell.bg & 0x07) << 4) | (cell.blink ? 0x80 : 0);
      if (byte !== DEFAULT_DOS_ATTR_BYTE) {
        coloured++;
        if (coloured >= minColouredCells) return true;
      }
    }
  }
  return false;
}
