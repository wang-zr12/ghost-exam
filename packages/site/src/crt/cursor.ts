// The CRT underline cursor geometry and blink policy (R5.4). Pure: no DOM, no
// I/O. The cursor is a bar on the cell's last two scan lines in the cell's
// foreground color. It blinks only when the screen is live; it is steady when
// paused, when the playhead sits on a moment, or under reduced motion.

import type { Frame } from "../data/types.js";
import { attrRunsForRow } from "./attrRuns.js";
import { DEFAULT_FG, vgaColor } from "./vgaPalette.js";

// The playback states that decide whether the cursor blinks. "live" is human
// mode; replay is "paused" or "playing"; "moment" is a paused playhead on a
// detected moment.
export type CursorState = "live" | "playing" | "paused" | "moment";

export interface CursorGeometry {
  row: number;
  col: number;
  // The cursor color = the foreground attribute of the cell under it.
  color: string;
  // Whether the bar animates. False under reduced motion or when not live.
  blink: boolean;
}

// The foreground attribute index of the cell under the cursor, read from the
// row's attribute runs so the cursor color always matches the cell.
function fgUnderCursor(frame: Frame): number {
  const { row, col } = frame.cursor;
  const runs = attrRunsForRow(frame, row);
  for (const run of runs) {
    if (col >= run.startCol && col < run.startCol + run.text.length) {
      return run.fg;
    }
  }
  return DEFAULT_FG;
}

// Compute the cursor geometry for a frame in a given playback state.
export function cursorGeometry(
  frame: Frame,
  state: CursorState,
  reducedMotion: boolean,
): CursorGeometry {
  const blink = state === "live" || state === "playing";
  return {
    row: frame.cursor.row,
    col: frame.cursor.col,
    color: vgaColor(fgUnderCursor(frame)),
    blink: blink && !reducedMotion,
  };
}
