import { describe, it, expect } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { App } from "./App.js";
import { empty, shell, nav } from "./copy.js";

describe("site shell and routing", () => {
  it("R1.3 the root renders the copy-deck empty state, not a blank screen", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    // Hall is lazy, so wait for it to resolve.
    await waitFor(() => {
      expect(screen.getByText(empty.no_runs)).toBeInTheDocument();
    });
  });

  it("R1.2 the shell shows the wordmark, the frozen clock and a skip link", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText(shell.wordmark)).toBeInTheDocument();
    const clock = screen.getByText(shell.clock);
    expect(clock).toHaveAttribute("datetime", "1991-10-31T23:47:00");
    expect(screen.getByText(shell.skipToMain)).toHaveAttribute("href", "#main");
  });

  it("R1.2 every nav route label renders in the primary navigation", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );
    const primary = screen.getByRole("navigation", { name: "Primary" });
    for (const label of [nav.hall, nav.replay, nav.your_turn, nav.tasks, nav.byo, nav.about]) {
      expect(within(primary).getByText(label)).toBeInTheDocument();
    }
  });

  it("R1.4 an unknown path resolves to the not-found screen (deep links handled)", async () => {
    render(
      <MemoryRouter initialEntries={["/does-not-exist"]}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Nothing on this shelf/)).toBeInTheDocument();
    });
  });
});
