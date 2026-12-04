import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeyStrip } from "./KeyStrip.js";

// R6.1-R6.5: a latched Alt + "f" sends press("alt+f"); arrow/Enter send their
// named keys; the latched state is visible and keyboard-reachable; the strip
// works regardless of CRT focus (it owns its own buttons).

describe("KeyStrip (R6.1-R6.5)", () => {
  it("a latched Alt then 'f' sends alt+f (R6.3)", () => {
    const onPress = vi.fn();
    render(<KeyStrip onPress={onPress} />);
    fireEvent.click(screen.getByRole("button", { name: "Alt" }));
    // The latched modifier is visible via aria-pressed.
    expect(screen.getByRole("button", { name: "Alt" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "alt+f" }));
    expect(onPress).toHaveBeenCalledWith("alt+f");
    // The latch clears after use.
    expect(screen.getByRole("button", { name: "Alt" })).toHaveAttribute("aria-pressed", "false");
  });

  it("arrows and Enter send their named keys (R6.1)", () => {
    const onPress = vi.fn();
    render(<KeyStrip onPress={onPress} />);
    fireEvent.click(screen.getByRole("button", { name: "enter" }));
    fireEvent.click(screen.getByRole("button", { name: "up" }));
    expect(onPress).toHaveBeenNthCalledWith(1, "enter");
    expect(onPress).toHaveBeenNthCalledWith(2, "up");
  });

  it("is disabled once the shift is over (R6.5)", () => {
    render(<KeyStrip onPress={() => {}} disabled />);
    expect(screen.getByRole("button", { name: "enter" })).toBeDisabled();
  });
});
