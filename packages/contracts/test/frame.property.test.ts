import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Frame } from "../src/frame.js";

// A single row is exactly 80 characters. Using unicode strings of length 80
// keeps the arbitrary focused on the length invariant, not the alphabet.
const row80 = fc.string({ minLength: 80, maxLength: 80 });

// A valid Frame payload: exactly 25 rows of 80 chars plus an in-grid cursor.
const validFrame = fc.record({
  rows: fc.array(row80, { minLength: 25, maxLength: 25 }),
  cursor: fc.record({
    row: fc.integer({ min: 0, max: 24 }),
    col: fc.integer({ min: 0, max: 79 }),
  }),
});

describe("Frame invariant (R6.7)", () => {
  it("R6.7 every parsed Frame has exactly 25 rows, each of length 80", () => {
    fc.assert(
      fc.property(validFrame, (value) => {
        const parsed = Frame.parse(value);
        expect(parsed.rows).toHaveLength(25);
        for (const line of parsed.rows) {
          expect(line).toHaveLength(80);
        }
      }),
    );
  });

  it("R6.5 rejects frames whose row count is not 25 (24 or 26)", () => {
    const wrongRowCount = fc
      .oneof(
        fc.array(row80, { minLength: 24, maxLength: 24 }),
        fc.array(row80, { minLength: 26, maxLength: 26 }),
      )
      .map((rows) => ({ rows, cursor: { row: 0, col: 0 } }));
    fc.assert(
      fc.property(wrongRowCount, (value) => {
        expect(() => Frame.parse(value)).toThrow(/exactly 25 rows/);
      }),
    );
  });

  it("R6.6 rejects frames where any row length is not 80", () => {
    const badRowLength = fc
      .string({ minLength: 0, maxLength: 160 })
      .filter((s) => s.length !== 80);
    const frameWithOneBadRow = fc
      .tuple(
        fc.array(row80, { minLength: 24, maxLength: 24 }),
        badRowLength,
        fc.integer({ min: 0, max: 24 }),
      )
      .map(([good, bad, at]) => {
        const rows = [...good];
        rows.splice(at, 0, bad);
        return { rows, cursor: { row: 0, col: 0 } };
      });
    fc.assert(
      fc.property(frameWithOneBadRow, (value) => {
        expect(() => Frame.parse(value)).toThrow(/exactly 80 chars/);
      }),
    );
  });
});
