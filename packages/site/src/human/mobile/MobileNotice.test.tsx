import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { MobileNotice } from "./MobileNotice.js";

// R15.1-R15.3: the phone notice shows the "best on a keyboard" message and a
// link to watch a replay; it never starts a shift and never disparages the
// device.

describe("MobileNotice (R15.1-R15.3)", () => {
  it("shows the notice and a replay link, with no shift start", () => {
    render(
      <MemoryRouter>
        <MobileNotice />
      </MemoryRouter>,
    );
    expect(screen.getByText("Best on a keyboard")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Watch a replay instead" });
    expect(link).toHaveAttribute("href", "/replay");
    expect(screen.queryByText(/Start the shift/)).toBeNull();
    const text = (screen.getByRole("heading").textContent ?? "").toLowerCase();
    // No disparaging words about the device.
    for (const bad of ["can't", "unsupported", "bad", "weak"]) {
      expect(text).not.toContain(bad);
    }
  });
});
