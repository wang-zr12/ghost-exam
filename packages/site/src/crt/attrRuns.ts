// Split a Frame row into runs of equal attribute for the CRT's one-<span>-per-run
// rendering (R5.1, R5.3). Foreground is the low nibble, background bits 4–6, and
// the blink bit (high bit) is carried but rendered as steady text (never
// animated) by the component. When a Frame has no color layer, every cell uses
// the DOS default (light gray on black), so a text-only trace still renders a
// span per row. Pure: no DOM, no I/O.

import type { Frame } from "../data/types.js";
import { DEFAULT_BG, DEFAULT_FG } from "./vgaPalette.js";

// One attribute-run span: the contiguous text sharing one fg/bg/blink, and the
// column where it starts (so the cursor overlay can be positioned by column).
export interface AttrRun {
  text: string;
  fg: number;
  bg: number;
  blink: boolean;
  startCol: number;
}

// The resolved attribute of a single cell, read from the optional color layer
// or the DOS default when the layer is absent.
function cellAttr(
  frame: Frame,
  row: number,
  col: number,
): { fg: number; bg: number; blink: boolean } {
  const attrRow = frame.attrs?.[row];
  const cell = attrRow?.[col];
  if (!cell) return { fg: DEFAULT_FG, bg: DEFAULT_BG, blink: false };
  return { fg: cell.fg, bg: cell.bg, blink: cell.blink };
}

// Coalesce one row's 80 cells into attribute runs. Adjacent cells with an equal
// fg, bg and blink join one run; any change in fg, bg or blink starts a new run.
export function attrRunsForRow(frame: Frame, row: number): AttrRun[] {
  const text = frame.rows[row] ?? "";
  const runs: AttrRun[] = [];
  let current: AttrRun | null = null;

  for (let col = 0; col < text.length; col += 1) {
    const ch = text[col]!;
    const { fg, bg, blink } = cellAttr(frame, row, col);
    if (
      current !== null &&
      current.fg === fg &&
      current.bg === bg &&
      current.blink === blink
    ) {
      current.text += ch;
    } else {
      current = { text: ch, fg, bg, blink, startCol: col };
      runs.push(current);
    }
  }

  return runs;
}
