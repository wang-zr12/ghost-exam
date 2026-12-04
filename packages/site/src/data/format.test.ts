import { describe, it, expect } from "vitest";
import {
  cell,
  percent,
  count,
  score,
  money,
  duration,
  fictionClock,
  isoFromEpoch,
  NOT_RUN_DASH,
} from "./format.js";

describe("format helpers (R2.6, R11.6)", () => {
  it("R2.6 a null/undefined metric renders the dash, not 0", () => {
    expect(cell(null, count)).toBe(NOT_RUN_DASH);
    expect(cell(undefined, count)).toBe(NOT_RUN_DASH);
  });

  it("R2.6 a real 0 renders as 0, never swallowed as not-run", () => {
    expect(cell(0, count)).toBe("0");
    expect(cell(0, percent)).toBe("0%");
    expect(cell(0, money)).toBe("$0.00");
  });

  it("formats rates, scores, counts and money", () => {
    expect(percent(0.667)).toBe("67%");
    expect(percent(1)).toBe("100%");
    expect(score(1)).toBe("1.00");
    expect(score(0.5)).toBe("0.50");
    expect(money(0.0321)).toBe("$0.03");
    expect(money(1.5)).toBe("$1.50");
    expect(money(0.0029)).toBe("<$0.01");
    expect(duration(27)).toBe("0:27");
    expect(duration(185)).toBe("3:05");
  });

  it("R11.6 the fiction clock pairs a display string with a machine-readable ISO value", () => {
    const { display, iso } = fictionClock();
    expect(display).toContain("31 OCT 1991");
    expect(iso).toBe("1991-10-31T23:47:00");
    expect(isoFromEpoch(0)).toBe("1970-01-01T00:00:00.000Z");
  });
});
