import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { replay as copy } from "../copy.js";
import { syntheticOverclaimRunFile } from "../test/fixtures/runFile.js";

// Mock the data loaders so the route test drives the resolve/missing/ready paths
// without a network. The module exports the loaders the route imports.
const file = syntheticOverclaimRunFile();
const index = {
  runs: [file.ref],
  featured: file.ref,
  tasks: [],
  examVersion: "v1.0",
};

vi.mock("../data/replays.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/replays.js")>();
  return {
    ...actual,
    loadReplaysIndex: vi.fn(async () => index),
    loadRunFile: vi.fn(async () => file),
  };
});

const { Replay } = await import("./Replay.js");

afterEach(cleanup);

function renderAt(path: string): void {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/replay" element={<Replay />} />
        <Route path="/replay/:runId" element={<Replay />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Replay route (R6.1, R6.9)", () => {
  it("R6.1 a known run id resolves and renders the CRT", async () => {
    renderAt(`/replay/${file.ref.runId}`);
    await waitFor(() => {
      expect(screen.getByRole("group", { name: /DOS screen/i })).toBeInTheDocument();
    });
  });

  it("R6.9 an unknown run id shows the trace-missing message and a link back", async () => {
    renderAt("/replay/UNKNOWN-9999");
    await waitFor(() => {
      expect(screen.getByText(copy.traceMissing)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: copy.backToHall })).toBeInTheDocument();
  });

  it("R6.1 the default /replay route resolves the featured run", async () => {
    renderAt("/replay");
    await waitFor(() => {
      expect(screen.getByRole("group", { name: /DOS screen/i })).toBeInTheDocument();
    });
  });

  it("?still=1 renders only the still Verdict card: no transport, no buttons", async () => {
    renderAt(`/replay/${file.ref.runId}?still=1`);
    await waitFor(() => {
      expect(screen.getByRole("article")).toBeInTheDocument();
    });
    // The still layout drops every CTA and the whole player (no CRT, no
    // transport play control).
    expect(screen.queryByRole("group", { name: /DOS screen/i })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /jump to the missing step/i }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /replay from the start/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /play|pause/i })).toBeNull();
    // The still shows the real exact model id from the who-line.
    const article = screen.getByRole("article");
    expect(article).toHaveAttribute("data-layout", "still");
  });
});
