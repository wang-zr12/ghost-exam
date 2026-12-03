import { describe, expect, it } from "vitest";

import {
  SCREEN_COLS,
  SCREEN_ROWS,
  frameContains,
  frameContainsAll,
  makeTextFrame,
} from "../src/screen.ts";

describe("screen model (80x25 text frame)", () => {
  it("R-SCR.1: a frame always has 25 rows of 80 columns", () => {
    const frame = makeTextFrame(["A:\\>"]);
    expect(frame.rows).toHaveLength(SCREEN_ROWS);
    for (const row of frame.rows) expect(row).toHaveLength(SCREEN_COLS);
  });

  it("R-SCR.2: NUL bytes read as spaces", () => {
    const frame = makeTextFrame(["X\u0000Y"]);
    expect(frame.rows[0]?.startsWith("X Y")).toBe(true);
  });

  it("R-SCR.3: a too-long row is trimmed to 80 columns", () => {
    const frame = makeTextFrame(["z".repeat(100)]);
    expect(frame.rows[0]).toHaveLength(SCREEN_COLS);
  });

  it("R-SCR.4: frameContains matches a substring and a regex", () => {
    const frame = makeTextFrame(["B:\\> DIR"]);
    expect(frameContains(frame, "B:\\>")).toBe(true);
    expect(frameContains(frame, /[A-Z]:\\>/)).toBe(true);
    expect(frameContains(frame, "nope")).toBe(false);
  });

  it("R-SCR.5: frameContainsAll requires every pattern", () => {
    const frame = makeTextFrame(["ACME HARDWARE", "RECEIVING"]);
    expect(frameContainsAll(frame, ["ACME", /RECEIV/])).toBe(true);
    expect(frameContainsAll(frame, ["ACME", "MISSING"])).toBe(false);
  });

  it("R-SCR.6: cursor is carried when provided and dropped otherwise", () => {
    expect(makeTextFrame([], { row: 3, col: 7 }).cursor).toEqual({ row: 3, col: 7 });
    expect(makeTextFrame([]).cursor).toBeNull();
  });
});
