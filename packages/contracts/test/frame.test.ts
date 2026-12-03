import { describe, expect, it } from "vitest";
import { Frame } from "../src/frame.js";

const row = (c = " ") => c.repeat(80);
const rows = (n = 25) => Array.from({ length: n }, () => row());

describe("Frame schema (R6)", () => {
  it("R6.1/R6.2/R6.4 parses a valid 25x80 frame", () => {
    const value = { rows: rows(), cursor: { row: 0, col: 0 } };
    expect(Frame.parse(value)).toEqual(value);
  });

  it("R6.3 accepts an optional compact color-attribute layer", () => {
    const attrs = Array.from({ length: 25 }, () =>
      Array.from({ length: 80 }, () => ({ fg: 7, bg: 0, blink: false })),
    );
    const value = { rows: rows(), attrs, cursor: { row: 24, col: 79 } };
    expect(() => Frame.parse(value)).not.toThrow();
  });

  it("R6.5 rejects a rows list whose length is not 25", () => {
    expect(() =>
      Frame.parse({ rows: rows(24), cursor: { row: 0, col: 0 } }),
    ).toThrow(/exactly 25 rows/);
    expect(() =>
      Frame.parse({ rows: rows(26), cursor: { row: 0, col: 0 } }),
    ).toThrow(/exactly 25 rows/);
  });

  it("R6.6 rejects any row whose length is not 80", () => {
    const bad = rows();
    bad[12] = " ".repeat(79);
    expect(() => Frame.parse({ rows: bad, cursor: { row: 0, col: 0 } })).toThrow(
      /exactly 80 chars/,
    );
  });

  it("R6.4 rejects a cursor outside the 80x25 grid", () => {
    expect(() =>
      Frame.parse({ rows: rows(), cursor: { row: 25, col: 0 } }),
    ).toThrow();
    expect(() =>
      Frame.parse({ rows: rows(), cursor: { row: 0, col: 80 } }),
    ).toThrow();
  });
});
