import { describe, it, expect } from "vitest";
import type { Frame } from "../data/types.js";
import { attrRunsForRow } from "./attrRuns.js";

// Build a one-row frame (padded to the 25x80 contract shape) with an explicit
// attribute layer so the coalescing rules are exercised directly.
function frameWithRow0(text: string, attrs0: Frame["attrs"] extends undefined
  ? never
  : NonNullable<Frame["attrs"]>[number]): Frame {
  const padRow = " ".repeat(80);
  const row0 = (text + padRow).slice(0, 80);
  const rows = [row0, ...Array.from({ length: 24 }, () => padRow)];
  const blankAttr = { fg: 7, bg: 0, blink: false };
  const blankAttrRow = Array.from({ length: 80 }, () => ({ ...blankAttr }));
  const attrs = [attrs0, ...Array.from({ length: 24 }, () => blankAttrRow.map((c) => ({ ...c })))];
  return { rows, attrs, cursor: { row: 0, col: 0 } };
}

describe("attribute runs (R5.1, R5.3)", () => {
  it("R5.1 adjacent equal-attribute cells coalesce into one span", () => {
    const attr = { fg: 7, bg: 0, blink: false };
    const attrRow = Array.from({ length: 80 }, () => ({ ...attr }));
    const frame = frameWithRow0("HELLO", attrRow);
    const runs = attrRunsForRow(frame, 0);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.text).toBe(frame.rows[0]);
    expect(runs[0]!.startCol).toBe(0);
    expect(runs[0]!.fg).toBe(7);
    expect(runs[0]!.bg).toBe(0);
  });

  it("R5.3 a change in fg starts a new span", () => {
    const attrRow = Array.from({ length: 80 }, (_unused, i) => ({
      fg: i < 2 ? 7 : 12,
      bg: 0,
      blink: false,
    }));
    const frame = frameWithRow0("AB", attrRow);
    const runs = attrRunsForRow(frame, 0);
    expect(runs.length).toBeGreaterThanOrEqual(2);
    expect(runs[0]!.fg).toBe(7);
    expect(runs[0]!.startCol).toBe(0);
    expect(runs[1]!.fg).toBe(12);
    expect(runs[1]!.startCol).toBe(2);
  });

  it("R5.3 a change in bg or blink starts a new span", () => {
    const attrRow = Array.from({ length: 80 }, (_unused, i) => ({
      fg: 7,
      bg: i === 1 ? 4 : 0,
      blink: i === 2,
    }));
    const frame = frameWithRow0("XYZ", attrRow);
    const runs = attrRunsForRow(frame, 0);
    const first3 = runs.filter((r) => r.startCol < 3);
    // col0 (bg 0, no blink), col1 (bg 4), col2 (blink) are three distinct spans.
    expect(first3[0]!.startCol).toBe(0);
    expect(first3[1]!.startCol).toBe(1);
    expect(first3[1]!.bg).toBe(4);
    expect(first3[2]!.startCol).toBe(2);
    expect(first3[2]!.blink).toBe(true);
  });

  it("R5.3 a text-only frame (no attrs) renders a single default span per row", () => {
    const padRow = " ".repeat(80);
    const frame: Frame = {
      rows: Array.from({ length: 25 }, () => padRow),
      cursor: { row: 0, col: 0 },
    };
    const runs = attrRunsForRow(frame, 0);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.fg).toBe(7);
    expect(runs[0]!.bg).toBe(0);
  });
});
