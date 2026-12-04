import { describe, it, expect } from "vitest";
import fc from "fast-check";
import type { Frame } from "../data/types.js";
import { attrRunsForRow } from "./attrRuns.js";
import { screenTextLines } from "./screenText.js";

// R5.9: decoding a Frame into CRT attribute-run spans and re-reading the 25
// lines must round-trip the character grid exactly. The runs carry every
// character of a row, in order; concatenating them reproduces the row, and the
// screen-text lines reproduce the grid. Runs honour PBT_RUNS (200 CI / 1,000
// local).

const RUNS = Number(process.env.PBT_RUNS ?? 200);

// An arbitrary 80-char row of printable ASCII (space..~) so the grid is a real
// string of exactly 80 code units, matching the contracts Frame constraint.
const row80 = fc
  .array(fc.integer({ min: 32, max: 126 }), { minLength: 80, maxLength: 80 })
  .map((codes) => codes.map((c) => String.fromCharCode(c)).join(""));

const attrCell = fc.record({
  fg: fc.integer({ min: 0, max: 15 }),
  bg: fc.integer({ min: 0, max: 15 }),
  blink: fc.boolean(),
});

const attrRow = fc.array(attrCell, { minLength: 80, maxLength: 80 });

// A valid Frame: 25 rows of 80 chars, an optional 25x80 attribute layer, and a
// cursor inside the grid.
const frameArb: fc.Arbitrary<Frame> = fc.record({
  rows: fc.array(row80, { minLength: 25, maxLength: 25 }),
  attrs: fc.option(fc.array(attrRow, { minLength: 25, maxLength: 25 }), {
    nil: undefined,
  }),
  cursor: fc.record({
    row: fc.integer({ min: 0, max: 24 }),
    col: fc.integer({ min: 0, max: 79 }),
  }),
});

describe("CRT round-trip (R5.9)", () => {
  it("R5.9 attribute runs concatenate back into each row exactly", () => {
    fc.assert(
      fc.property(frameArb, (frame) => {
        for (let r = 0; r < 25; r += 1) {
          const runs = attrRunsForRow(frame, r);
          const rebuilt = runs.map((run) => run.text).join("");
          expect(rebuilt).toBe(frame.rows[r]);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("R5.9 the copyable screen text reproduces the 80x25 grid", () => {
    fc.assert(
      fc.property(frameArb, (frame) => {
        const lines = screenTextLines(frame);
        expect(lines).toEqual(frame.rows);
      }),
      { numRuns: RUNS },
    );
  });

  it("R5.9 run start columns are contiguous and cover the whole row", () => {
    fc.assert(
      fc.property(frameArb, (frame) => {
        for (let r = 0; r < 25; r += 1) {
          const runs = attrRunsForRow(frame, r);
          let expectedCol = 0;
          for (const run of runs) {
            expect(run.startCol).toBe(expectedCol);
            expect(run.text.length).toBeGreaterThan(0);
            expectedCol += run.text.length;
          }
          expect(expectedCol).toBe(80);
        }
      }),
      { numRuns: RUNS },
    );
  });
});
