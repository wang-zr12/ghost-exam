import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExamMeter } from "./ExamMeter.js";
import { Restart } from "./Restart.js";

// R7.1 / R7.3 / R7.5: the meter warns near a limit; Restart confirms first and
// returns to the frozen start. (Advancing to the claim sheet at a limit is
// wired in YourTurn and covered by limits.property.test.ts.)

describe("ExamMeter (R7.1, R7.3)", () => {
  it("renders the clock and action count", () => {
    render(<ExamMeter elapsedMs={65_000} bursts={5} />);
    expect(screen.getByText("1:05 / 10:00")).toBeInTheDocument();
    expect(screen.getByText("5 / 40 actions")).toBeInTheDocument();
  });

  it("takes the warning state near a limit (R7.3)", () => {
    const { container } = render(<ExamMeter elapsedMs={0} bursts={32} />);
    expect(container.querySelector('.exam-meter[data-state="warning"]')).not.toBeNull();
  });
});

describe("Restart (R7.5)", () => {
  it("confirms first, then returns to the frozen start", () => {
    const onRestart = vi.fn();
    render(<Restart used={0} onRestart={onRestart} />);
    fireEvent.click(screen.getByRole("button", { name: /Restart/ }));
    expect(screen.getByText(/back to 23:47/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Restart/ }));
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it("offers no restart when none remain", () => {
    render(<Restart used={1} onRestart={() => {}} />);
    expect(screen.getByRole("button", { name: /Restart \(0 left\)/ })).toBeDisabled();
  });
});
