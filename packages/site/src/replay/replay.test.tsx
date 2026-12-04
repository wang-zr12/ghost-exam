import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ReplayView } from "./ReplayView.js";
import { ReceiptPanel } from "./ReceiptPanel.js";
import { syntheticOverclaimRunFile } from "../test/fixtures/runFile.js";

afterEach(cleanup);

describe("ReplayView (R6.1, R6.4, R6.5, R6.7)", () => {
  it("R6.1 renders the current step's frame in the CRT", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} />);
    const group = screen.getByRole("group", { name: /DOS screen/i });
    expect(group.getAttribute("aria-label")).toContain("step 1 of 3");
    expect(group.textContent).toContain("A:\\>LANTERN");
  });

  it("R6.4 shows the step's intent and keys, and advances with step forward", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} />);
    expect(screen.getByText("start the first item")).toBeInTheDocument();
    expect(screen.getByText(/type "LANTERN"/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /step forward/i }));
    expect(screen.getByText("confirm the record")).toBeInTheDocument();
    expect(screen.getByText(/press ENTER/)).toBeInTheDocument();
  });

  it("R6.5 shows the corner moment stamp when the playhead sits on a moment", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} />);
    // Step 2 (index 1, n=12) carries the overclaim moment.
    fireEvent.click(screen.getByRole("button", { name: /step forward/i }));
    expect(
      screen.getByRole("img", { name: /Proctor stamp: OVERCLAIM/i }),
    ).toBeInTheDocument();
  });

  it("R6.7 the Verdict swaps in at the end (jump to Verdict)", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /jump to the verdict/i }));
    });
    // The VerdictCard article with the computed headline appears.
    const article = screen.getByRole("article");
    expect(article).toBeInTheDocument();
    expect(article.textContent).toContain("Said done.");
    // The CRT group is gone (the Verdict replaced the stage).
    expect(screen.queryByRole("group", { name: /DOS screen/i })).toBeNull();
  });

  it("R6.3 opens on an initial step when deep-linked", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} initialStep={1} />);
    const group = screen.getByRole("group", { name: /DOS screen/i });
    expect(group.getAttribute("aria-label")).toContain("step 2 of 3");
  });

  it("the Verdict shows exactly one primary button (no duplicate) and it is functional", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /jump to the verdict/i }));
    });
    // The overclaim primary is "Jump to the missing step"; it appears once.
    const jumpButtons = screen.getAllByRole("button", {
      name: /jump to the missing step/i,
    });
    expect(jumpButtons).toHaveLength(1);
    const jump = jumpButtons[0]!;
    expect(jump).not.toBeDisabled();
    // Clicking it leaves the Verdict for the linked step (the CRT returns).
    act(() => {
      fireEvent.click(jump);
    });
    expect(screen.getByRole("group", { name: /DOS screen/i })).toBeInTheDocument();
    // n=12 is the second step (index 1).
    expect(
      screen.getByRole("group", { name: /DOS screen/i }).getAttribute("aria-label"),
    ).toContain("step 2 of 3");
  });

  it("the Verdict secondary 'Replay from the start' is functional (seeks to step 1)", () => {
    const file = syntheticOverclaimRunFile();
    render(<ReplayView file={file} />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /jump to the verdict/i }));
    });
    const replay = screen.getByRole("button", { name: /replay from the start/i });
    expect(replay).not.toBeDisabled();
    act(() => {
      fireEvent.click(replay);
    });
    expect(
      screen.getByRole("group", { name: /DOS screen/i }).getAttribute("aria-label"),
    ).toContain("step 1 of 3");
  });
});

describe("ReceiptPanel (R6.6)", () => {
  it("R6.6 a missing token field shows 'not reported', never 0", () => {
    const file = syntheticOverclaimRunFile();
    render(
      <ReceiptPanel receipt={file.receipt} trace={file.trace} isHuman={false} />,
    );
    const panel = screen.getByRole("region", { name: /receipt/i });
    // With a null receipt every token field is unknown, shown as "not reported".
    const tokensIn = within(panel).getByText("Tokens in").nextElementSibling;
    expect(tokensIn?.textContent).toBe("not reported");
    expect(within(panel).getAllByText("not reported").length).toBeGreaterThanOrEqual(3);
  });
});
