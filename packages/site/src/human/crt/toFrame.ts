// Convert the dos-machine TextFrame (rows + optional attrs + nullable cursor)
// into the contracts Frame the CRT and the trace consume (exactly 25 rows of 80
// chars, a non-null cursor, optional attrs). Pure. The dos-machine model
// already pads rows to 80 and the frame to 25 rows, so this only fixes the
// cursor default and widens the type.

import type { TextFrame } from "@ghost-exam/dos-machine";
import type { Frame } from "../../data/types.js";

/** Map a dos-machine TextFrame to a contracts Frame. */
export function toContractFrame(text: TextFrame): Frame {
  const cursor = text.cursor ?? { row: 0, col: 0 };
  const base: Frame = { rows: [...text.rows], cursor };
  if (text.attrs) {
    return { ...base, attrs: text.attrs.map((row) => row.map((c) => ({ ...c }))) };
  }
  return base;
}
