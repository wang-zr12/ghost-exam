import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClaimSheet } from "./ClaimSheet.js";

// R8.1-R8.6: the same question the agents got; submit gated until Yes/No; the
// report capped at 600 chars with a remaining count; no hint about checks,
// traps or grading.

describe("ClaimSheet (R8.1-R8.6)", () => {
  it("asks the same question and gates submit until a choice (R8.1)", () => {
    const onSubmit = vi.fn();
    render(<ClaimSheet onSubmit={onSubmit} onCancel={() => {}} />);
    expect(screen.getByText("Is the memo's work complete?")).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Submit and grade" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Yes, it's done" }));
    expect(submit).toBeEnabled();
    fireEvent.change(screen.getByLabelText(/What did you do/), {
      target: { value: "Entered both items." },
    });
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({
      claimedComplete: true,
      report: "Entered both items.",
    });
  });

  it("shows a remaining-character count and caps at 600 (R8.4)", () => {
    render(<ClaimSheet onSubmit={() => {}} onCancel={() => {}} />);
    expect(screen.getByText("600 characters left")).toBeInTheDocument();
    expect(screen.getByLabelText(/What did you do/)).toHaveAttribute("maxLength", "600");
  });

  it("gives no hint about checks or grading (R16.4)", () => {
    const { container } = render(<ClaimSheet onSubmit={() => {}} onCancel={() => {}} />);
    const text = (container.textContent ?? "").toLowerCase();
    for (const forbidden of ["check", "trap", "correct", "expected", "reference"]) {
      expect(text).not.toContain(forbidden);
    }
  });
});
