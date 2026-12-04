import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ScrollX } from "./ScrollX.js";

// ScrollX keeps wide content (a table or the CRT) inside its own box so the page
// never scrolls sideways, and becomes a keyboard-focusable region ONLY when it
// overflows (axe scrollable-region-focusable). jsdom reports no layout, so we
// drive scrollWidth/clientWidth with getters to exercise both states.

function stubWidths(scrollWidth: number, clientWidth: number): void {
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get() {
      return scrollWidth;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() {
      return clientWidth;
    },
  });
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", undefined);
});

afterEach(() => {
  cleanup();
  // Remove the stubbed getters so other tests see the real prototype.
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  vi.unstubAllGlobals();
});

describe("ScrollX keyboard-accessible scrolling", () => {
  it("is focusable and a labelled region when the content overflows", () => {
    stubWidths(900, 300);
    render(
      <ScrollX label="Leaderboard">
        <div style={{ width: 900 }}>wide</div>
      </ScrollX>,
    );
    const region = screen.getByRole("region", { name: "Leaderboard" });
    expect(region).toHaveAttribute("tabindex", "0");
  });

  it("adds no tab stop when the content fits", () => {
    stubWidths(300, 300);
    render(
      <ScrollX label="Leaderboard">
        <div>narrow</div>
      </ScrollX>,
    );
    expect(screen.queryByRole("region", { name: "Leaderboard" })).toBeNull();
    // The scroll container itself owns overflow-x so the page never scrolls.
    expect(document.querySelector(".scroll-x")).not.toBeNull();
  });
});
