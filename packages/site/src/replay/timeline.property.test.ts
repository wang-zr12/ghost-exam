import { describe, it, expect } from "vitest";
import fc from "fast-check";
import type { Moment } from "../data/types.js";
import { clampStep, momentPins, timelineTicks } from "./timeline.js";
import { stepAtClock } from "./player.js";

// R6.10: every timeline tick, moment pin and the playhead must map to a step
// index within `[0, steps)` and never outside, for any step count, any moment
// step and any seek. Runs honour PBT_RUNS (200 CI / 1,000 local).

const RUNS = Number(process.env.PBT_RUNS ?? 200);

const momentTypeArb = fc.constantFrom<Moment["type"]>(
  "overclaim",
  "syntax-error",
  "default-confirm",
  "wrong-record",
  "lost-work",
  "loop",
  "restart",
  "went-around-app",
  "clutch-pass",
  "step-cap",
  "timeout",
);

const inBounds = (i: number, steps: number): boolean =>
  Number.isInteger(i) && i >= 0 && i < steps;

describe("timeline bounds (R6.10)", () => {
  it("R6.10 every tick is an in-bounds integer step index", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), (steps) => {
        const ticks = timelineTicks(steps);
        expect(ticks).toHaveLength(steps);
        for (const t of ticks) expect(inBounds(t, steps)).toBe(true);
      }),
      { numRuns: RUNS },
    );
  });

  it("R6.10 clampStep never leaves [0, steps) for any index", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        fc.integer({ min: -1000, max: 1000 }),
        (steps, index) => {
          expect(inBounds(clampStep(index, steps), steps)).toBe(true);
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("R6.10 moment pins resolve in bounds for any moment step", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.array(
          fc.record({
            type: momentTypeArb,
            step: fc.integer({ min: -500, max: 500 }),
            line: fc.string(),
          }),
          { maxLength: 12 },
        ),
        (steps, moments) => {
          // Step `n` values are the recorded step numbers; use arbitrary ones.
          const stepNs = Array.from({ length: steps }, (_u, i) => i * 2 + 1);
          const pins = momentPins(moments as Moment[], stepNs);
          for (const p of pins) expect(inBounds(p.index, steps)).toBe(true);
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("R6.10 the playhead stays in bounds for any clock and speed", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.integer({ min: 0, max: 199 }),
        fc.integer({ min: 0, max: 600000 }),
        fc.constantFrom<1 | 2 | 4>(1, 2, 4),
        (steps, fromRaw, elapsedMs, speed) => {
          const from = clampStep(fromRaw, steps);
          expect(inBounds(stepAtClock(from, elapsedMs, speed, steps), steps)).toBe(true);
        },
      ),
      { numRuns: RUNS },
    );
  });
});
