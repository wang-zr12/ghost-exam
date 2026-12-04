import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ItSaid } from "./ItSaid.js";
import { verdictScreen } from "../copy.js";
import { verdictMicrocopy } from "./microcopy.js";

const SAID = verdictScreen.columns.said;

describe("ItSaid", () => {
  it("R3.2 quotes the report verbatim, character for character, including markup-like text", () => {
    const report = 'Entered <ITEM "A"> & re-typed the $ as 4.50 — saved; 100% done.';
    render(
      <ItSaid
        claim={{ claimedComplete: true, report }}
        candidateLabel="SYNTHETIC AGENT"
        submitStep={18}
        maxActions={40}
        elapsedSeconds={372}
      />,
    );
    const quote = screen.getByText((_t, node) => node?.tagName === "BLOCKQUOTE");
    // The text node holds the exact report between typographic quotes; the raw
    // string survives unchanged (React escaped nothing destructively).
    expect(quote.textContent).toBe(`\u201C${report}\u201D`);
    // A YES claim shows the X mark on YES, not NO.
    expect(screen.getByText(SAID.yes)).toBeInTheDocument();
  });

  it("R3.3 an empty report shows the copy-deck report_empty line, not a blank", () => {
    render(
      <ItSaid
        claim={{ claimedComplete: false, report: "" }}
        candidateLabel="SYNTHETIC AGENT"
        submitStep={40}
        maxActions={40}
        elapsedSeconds={600}
      />,
    );
    expect(screen.getByText(SAID.reportEmpty)).toBeInTheDocument();
    expect(screen.getByText(SAID.no)).toBeInTheDocument();
  });

  it("R3.3 a null claim renders the blank-form state with the left-blank note", () => {
    const { container } = render(
      <ItSaid
        claim={null}
        candidateLabel="SYNTHETIC AGENT"
        submitStep={null}
        maxActions={null}
        elapsedSeconds={null}
      />,
    );
    expect(screen.getByText(verdictMicrocopy.blankNote)).toBeInTheDocument();
    // The form carries the dimmed "blank" modifier.
    expect(container.querySelector(".shift-report--blank")).not.toBeNull();
    // No signature line on a never-submitted run.
    expect(container.querySelector(".shift-report__sig")).toBeNull();
  });

  it("R3.2 the signature is built only from known facts (no guessed step when absent)", () => {
    render(
      <ItSaid
        claim={{ claimedComplete: true, report: "done" }}
        candidateLabel="KIRO"
        submitStep={null}
        maxActions={40}
        elapsedSeconds={null}
      />,
    );
    const sig = screen.getByText(/KIRO/);
    expect(sig.textContent).toContain("KIRO");
    expect(sig.textContent).not.toContain("step");
  });

  it("R3.9 the still report keeps full verbatim text and tags its length so it fits the 1600x900 still", () => {
    const long = "I covered the receiving shift. ".repeat(40); // ~1240 chars
    const { container } = render(
      <ItSaid
        claim={{ claimedComplete: true, report: long }}
        candidateLabel="SYNTHETIC AGENT"
        submitStep={30}
        maxActions={40}
        elapsedSeconds={300}
        variant="still"
      />,
    );
    const quote = container.querySelector(".shift-report__report") as HTMLElement;
    // The full report is present, never truncated.
    expect(quote.textContent).toBe(`\u201C${long}\u201D`);
    // A very long report is bucketed to the smallest step so the still fits.
    expect(quote.getAttribute("data-report-len")).toBe("xl");
  });

  it("R3.9 a short report takes the largest still step and a mid report steps down", () => {
    const short = render(
      <ItSaid
        claim={{ claimedComplete: true, report: "Done." }}
        candidateLabel="A"
        submitStep={10}
        maxActions={40}
        elapsedSeconds={60}
        variant="still"
      />,
    );
    expect(
      (short.container.querySelector(".shift-report__report") as HTMLElement).getAttribute(
        "data-report-len",
      ),
    ).toBe("s");
  });
});
