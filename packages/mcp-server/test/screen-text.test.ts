// Screen boundary and screen-text format (R5.2, R5.3, R5.4, R5.5).

import { describe, it, expect } from "vitest";
import { Frame } from "@ghost-exam/contracts";
import { formatScreenText, toContractFrame } from "../src/screen.js";

/** A dos-machine-style frame with short, ragged rows and a cursor. */
function sampleTextFrame(): { rows: string[]; cursor: { row: number; col: number } | null } {
  const rows: string[] = [];
  for (let r = 0; r < 25; r++) rows.push(r === 0 ? "B:\\>" : "");
  return { rows, cursor: { row: 0, col: 4 } };
}

describe("toContractFrame (R5.3)", () => {
  it("R5.3 adapts a ragged TextFrame to exactly 25 rows of 80 chars with a cursor", () => {
    const frame = toContractFrame(sampleTextFrame());
    const parsed = Frame.safeParse(frame);
    expect(parsed.success).toBe(true);
    expect(frame.rows).toHaveLength(25);
    for (const row of frame.rows) expect(row).toHaveLength(80);
    expect(frame.cursor).toEqual({ row: 0, col: 4 });
  });

  it("R5.3 defaults a missing cursor to 0,0 and clamps out-of-range rows/cols", () => {
    const frame = toContractFrame({ rows: [], cursor: null });
    expect(frame.cursor).toEqual({ row: 0, col: 0 });
    const clamped = toContractFrame({ rows: ["x"], cursor: { row: 99, col: 999 } });
    expect(clamped.cursor).toEqual({ row: 24, col: 79 });
  });
});

describe("formatScreenText (R5.2, R5.4, R5.5)", () => {
  it("R5.2 produces exactly 25 NN|<80 chars> row lines plus one status line", () => {
    const frame = toContractFrame(sampleTextFrame());
    const text = formatScreenText(frame, { step: 0, maxActions: 40, elapsedMs: 0 });
    const lines = text.split("\n");
    expect(lines).toHaveLength(26);
    for (let r = 0; r < 25; r++) {
      const nn = String(r).padStart(2, "0");
      expect(lines[r]!.startsWith(`${nn}|`)).toBe(true);
      // Row payload after "NN|" is exactly 80 characters.
      expect(lines[r]!.slice(3)).toHaveLength(80);
    }
    expect(lines[25]).toMatch(/^cursor=\d+,\d+ step=\d+\/\d+ elapsed=\d\d:\d\d$/);
  });

  it("R5.4 tracks step=n/maxActions and elapsed=mm:ss from the injected count and clock", () => {
    const frame = toContractFrame(sampleTextFrame());
    const text = formatScreenText(frame, { step: 7, maxActions: 40, elapsedMs: 83_000 });
    const status = text.split("\n")[25]!;
    expect(status).toContain("step=7/40");
    expect(status).toContain("elapsed=01:23");
    expect(status).toContain("cursor=0,4");
  });

  it("R5.5 a no-change frame still formats to the full 25-row result", () => {
    const frame = toContractFrame({ rows: ["unchanged"], cursor: { row: 2, col: 3 } });
    const text = formatScreenText(frame, { step: 3, maxActions: 40, elapsedMs: 0 });
    expect(text.split("\n")).toHaveLength(26);
    expect(text.split("\n")[25]).toBe("cursor=2,3 step=3/40 elapsed=00:00");
  });
});
