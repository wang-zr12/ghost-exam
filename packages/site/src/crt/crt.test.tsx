import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Frame } from "../data/types.js";
import { Crt } from "./Crt.js";

afterEach(cleanup);

// A frame with a known colored run in row 0 so the per-row text and the
// attribute-run span boundaries can be asserted.
function sampleFrame(): Frame {
  const pad = " ".repeat(80);
  const row0 = ("A:\\>DIR" + pad).slice(0, 80);
  const rows = [row0, ...Array.from({ length: 24 }, () => pad)];
  const defaultCell = { fg: 7, bg: 0, blink: false };
  const row0Attrs = Array.from({ length: 80 }, (_u, i) => ({
    fg: i < 4 ? 15 : 7,
    bg: 0,
    blink: false,
  }));
  const attrs = [
    row0Attrs,
    ...Array.from({ length: 24 }, () =>
      Array.from({ length: 80 }, () => ({ ...defaultCell })),
    ),
  ];
  return { rows, attrs, cursor: { row: 0, col: 7 } };
}

describe("Crt (R5.6, R5.8)", () => {
  it("R5.8 renders one row element per line with the row text", () => {
    const frame = sampleFrame();
    const { container } = render(
      <Crt frame={frame} step={14} totalSteps={31} />,
    );
    const rows = container.querySelectorAll(".crt__row");
    expect(rows).toHaveLength(25);
    expect(rows[0]!.textContent).toBe(frame.rows[0]);
  });

  it("R5.8 breaks a row into attribute-run spans at an attribute change", () => {
    const frame = sampleFrame();
    const { container } = render(
      <Crt frame={frame} step={1} totalSteps={1} />,
    );
    const firstRow = container.querySelector(".crt__row")!;
    const spans = firstRow.querySelectorAll(".crt__run");
    // fg 15 for cols 0..3, fg 7 for the rest: at least two spans.
    expect(spans.length).toBeGreaterThanOrEqual(2);
    expect(spans[0]!.textContent).toBe("A:\\>");
  });

  it("R5.6 exposes the group role, the step label and a copy control", () => {
    render(<Crt frame={sampleFrame()} step={14} totalSteps={31} />);
    const group = screen.getByRole("group");
    expect(group.getAttribute("aria-roledescription")).toBe("DOS screen");
    expect(group.getAttribute("aria-label")).toBe("DOS screen, step 14 of 31");
    expect(
      screen.getByRole("button", { name: /copy screen text/i }),
    ).toBeTruthy();
  });
});
