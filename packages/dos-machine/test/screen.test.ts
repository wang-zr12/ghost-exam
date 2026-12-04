import { describe, expect, it } from "vitest";

import {
  SCREEN_COLS,
  SCREEN_ROWS,
  DEFAULT_DOS_ATTR_BYTE,
  decodeAttr,
  frameContains,
  frameContainsAll,
  isFullScreenTextUi,
  makeTextFrame,
  type AttrCell,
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

// Helpers for the colour tests below.
function attrGrid(byte: number): AttrCell[][] {
  const cell = decodeAttr(byte);
  return Array.from({ length: SCREEN_ROWS }, () =>
    Array.from({ length: SCREEN_COLS }, () => ({ ...cell })),
  );
}

describe("colour attributes (R10.4, R10.5)", () => {
  it("R-ATTR.1: decodeAttr splits fg/bg/blink per the VGA attribute byte", () => {
    // 0x07 = light grey on black, no blink (the DOS default).
    expect(decodeAttr(DEFAULT_DOS_ATTR_BYTE)).toEqual({ fg: 7, bg: 0, blink: false });
    // 0x1E = yellow (14) on blue (1), no blink.
    expect(decodeAttr(0x1e)).toEqual({ fg: 14, bg: 1, blink: false });
    // 0x87 = blink set, grey on black.
    expect(decodeAttr(0x87)).toEqual({ fg: 7, bg: 0, blink: true });
    // 0xF4 = blink + red (4) on grey (7).
    expect(decodeAttr(0xf4)).toEqual({ fg: 4, bg: 7, blink: true });
  });

  it("R-ATTR.2: makeTextFrame attaches attrs only when provided", () => {
    const attrs = attrGrid(DEFAULT_DOS_ATTR_BYTE);
    expect(makeTextFrame(["A:\\>"], null, attrs).attrs).toBe(attrs);
    expect(makeTextFrame(["A:\\>"]).attrs).toBeUndefined();
  });

  it("R-ATTR.3: isFullScreenTextUi is false for a uniform DOS screen", () => {
    const frame = makeTextFrame(["A:\\>"], null, attrGrid(DEFAULT_DOS_ATTR_BYTE));
    expect(isFullScreenTextUi(frame)).toBe(false);
  });

  it("R-ATTR.4: isFullScreenTextUi is false when colours are absent (text-only)", () => {
    expect(isFullScreenTextUi(makeTextFrame(["A:\\>"]))).toBe(false);
  });

  it("R-ATTR.5: isFullScreenTextUi is true when many cells are non-default (a TUI)", () => {
    // FreeDOS EDIT paints a blue menu bar / frame: attribute 0x17 widely used.
    const attrs = attrGrid(0x17);
    expect(isFullScreenTextUi(makeTextFrame(["File  Edit"], null, attrs))).toBe(true);
  });

  it("R-ATTR.6: a few stray coloured cells do not count as a TUI", () => {
    const attrs = attrGrid(DEFAULT_DOS_ATTR_BYTE);
    // Colour a handful of cells (fewer than the threshold).
    for (let i = 0; i < 10; i++) {
      const row = attrs[0];
      if (row) row[i] = decodeAttr(0x4f);
    }
    expect(isFullScreenTextUi(makeTextFrame(["A:\\>"], null, attrs))).toBe(false);
  });
});
