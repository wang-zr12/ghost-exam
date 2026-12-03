import { z } from "zod";

// One compact color-attribute cell (R6.3). Attributes are optional, so a
// text-only Frame is valid. `fg`/`bg` are VGA attribute indices (0..15) and
// `blink` is the high attribute bit. The dos-machine spec decides how
// attributes are captured; contracts only pins the storage shape.
const AttrCell = z.object({
  fg: z.number().int().min(0).max(15),
  bg: z.number().int().min(0).max(15),
  blink: z.boolean(),
});

// Frame (R6): a captured 80x25 text screen with an optional color layer and a
// cursor position.
export const Frame = z.object({
  // Exactly 25 rows, each exactly 80 characters (R6.1, R6.2, R6.5, R6.6).
  rows: z
    .array(z.string().length(80, "row must be exactly 80 chars"))
    .length(25, "frame must have exactly 25 rows"),
  // Optional compact color layer: 25 rows of 80 attribute cells (R6.3).
  attrs: z
    .array(z.array(AttrCell).length(80, "attr row must be exactly 80 cells"))
    .length(25, "attrs must have exactly 25 rows")
    .optional(),
  // Cursor position within the 80x25 grid (R6.4).
  cursor: z.object({
    row: z.number().int().min(0).max(24),
    col: z.number().int().min(0).max(79),
  }),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type Frame = z.infer<typeof Frame>;
