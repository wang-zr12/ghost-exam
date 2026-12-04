import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_ACTIONS,
  MAX_SECONDS,
  formatClock,
  limitOutcome,
  meterState,
} from "./limits.js";

// R7.1 / R7.3 / R7.4: the meter state is monotonic (normal -> warning -> over),
// `over` is reached exactly at 10:00 or 40 bursts, and the limit-reached
// outcome is time-limit or action-cap accordingly. The 40/10:00 constants match
// the server exam.

const order: Record<string, number> = { normal: 0, warning: 1, over: 2 };

describe("meter limits (R7.1, R7.3, R7.4)", () => {
  it("uses the server exam constants: 40 actions, 600 seconds", () => {
    expect(MAX_ACTIONS).toBe(40);
    expect(MAX_SECONDS).toBe(600);
  });

  it("reaches `over` exactly at 10:00 or 40 bursts (R7.3, R7.4)", () => {
    expect(meterState({ elapsedMs: 599_000, bursts: 39 })).not.toBe("over");
    expect(meterState({ elapsedMs: 600_000, bursts: 0 })).toBe("over");
    expect(meterState({ elapsedMs: 0, bursts: 40 })).toBe("over");

    expect(limitOutcome({ elapsedMs: 600_000, bursts: 0 })).toBe("time-limit");
    expect(limitOutcome({ elapsedMs: 0, bursts: 40 })).toBe("action-cap");
    expect(limitOutcome({ elapsedMs: 0, bursts: 39 })).toBeNull();
  });

  it("state is monotonic as time and bursts grow (R7.1)", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 700_000 }),
        fc.nat({ max: 50 }),
        fc.nat({ max: 60_000 }),
        fc.nat({ max: 5 }),
        (ms, bursts, dMs, dBursts) => {
          const a = order[meterState({ elapsedMs: ms, bursts })]!;
          const b = order[meterState({ elapsedMs: ms + dMs, bursts: bursts + dBursts })]!;
          expect(b).toBeGreaterThanOrEqual(a);
        },
      ),
    );
  });

  it("an `over` state always has a non-null outcome (R7.4)", () => {
    fc.assert(
      fc.property(fc.nat({ max: 700_000 }), fc.nat({ max: 50 }), (ms, bursts) => {
        if (meterState({ elapsedMs: ms, bursts }) === "over") {
          expect(limitOutcome({ elapsedMs: ms, bursts })).not.toBeNull();
        }
      }),
    );
  });

  it("formats mm:ss", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(5)).toBe("0:05");
    expect(formatClock(600)).toBe("10:00");
  });
});
