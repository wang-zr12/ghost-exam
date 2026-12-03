import { describe, expect, it } from "vitest";
import { Frame } from "../src/frame.js";
import { formatScreenText, parseScreenText } from "../src/screen-text.js";

// A valid Frame: 25 rows of exactly 80 chars with a cursor. Each row embeds its
// index so a round trip can be checked per row.
function makeFrame(): Frame {
  const rows = Array.from({ length: 25 }, (_row, index) => {
    const label = `row ${index}`;
    return (label + " ".repeat(80)).slice(0, 80);
  });
  return Frame.parse({ rows, cursor: { row: 3, col: 12 } });
}

describe("screen-text format (R10)", () => {
  it("R10.2/R10.3 formats 25 NN|row lines plus one status line", () => {
    const frame = makeFrame();
    const text = formatScreenText(frame, { step: 7, elapsedMs: 83_000 });
    const lines = text.split("\n");
    expect(lines).toHaveLength(26);
    expect(lines[0]).toBe(`00|${frame.rows[0]}`);
    expect(lines[24]).toBe(`24|${frame.rows[24]}`);
    expect(lines[25]).toBe("cursor=3,12 step=7/40 elapsed=01:23");
  });

  it("R10.4 round-trips format then parse for a frame", () => {
    const frame = makeFrame();
    const parsed = parseScreenText(
      formatScreenText(frame, { step: 7, elapsedMs: 83_000 }),
    );
    expect(parsed.rows).toEqual(frame.rows);
    expect(parsed.cursor).toEqual(frame.cursor);
    expect(parsed.step).toBe(7);
    expect(parsed.elapsedMs).toBe(83_000);
  });

  it("R10.4 rejects a result with too few lines", () => {
    expect(() => parseScreenText("00|short")).toThrow(/25 row lines/i);
  });

  it("R10.4 rejects a result with the wrong line count", () => {
    const frame = makeFrame();
    const text = formatScreenText(frame, { step: 1, elapsedMs: 0 });
    const withExtra = `${text}\nextra`;
    expect(() => parseScreenText(withExtra)).toThrow(/27 lines/i);
  });

  it("R10.4 rejects a malformed row line, naming the line", () => {
    const frame = makeFrame();
    const lines = formatScreenText(frame, { step: 1, elapsedMs: 0 }).split("\n");
    lines[4] = `04|${"x".repeat(79)}`; // 79 chars, not 80
    expect(() => parseScreenText(lines.join("\n"))).toThrow(/row line 5/i);
  });

  it("R10.4 rejects a row line with a wrong index prefix, naming the line", () => {
    const frame = makeFrame();
    const lines = formatScreenText(frame, { step: 1, elapsedMs: 0 }).split("\n");
    lines[0] = `99|${frame.rows[0]}`;
    expect(() => parseScreenText(lines.join("\n"))).toThrow(/row line 1/i);
  });

  it("R10.4 rejects a malformed status line, naming it", () => {
    const frame = makeFrame();
    const lines = formatScreenText(frame, { step: 1, elapsedMs: 0 }).split("\n");
    lines[25] = "cursor=bad";
    expect(() => parseScreenText(lines.join("\n"))).toThrow(/status line 26/i);
  });
});
