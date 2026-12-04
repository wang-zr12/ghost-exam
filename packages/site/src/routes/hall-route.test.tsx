import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { empty, hall as hallCopy } from "../copy.js";
import { syntheticOverclaimRunFile } from "../test/fixtures/runFile.js";

const file = syntheticOverclaimRunFile();

const loadReplaysIndex = vi.fn();
const loadRunFile = vi.fn(async () => file);

vi.mock("../data/replays.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/replays.js")>();
  return {
    ...actual,
    loadReplaysIndex: () => loadReplaysIndex(),
    loadRunFile: () => loadRunFile(),
  };
});

const { Hall } = await import("./Hall.js");

afterEach(cleanup);

describe("Hall route (R7.1, R7.2, R2.8)", () => {
  it("R7.1 opens on the featured Verdict with its eyebrow and a watch link", async () => {
    loadReplaysIndex.mockResolvedValueOnce({
      runs: [file.ref],
      featured: file.ref,
      tasks: [],
      examVersion: "v1.0",
    });
    render(
      <MemoryRouter>
        <Hall />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("article")).toBeInTheDocument();
    });
    // The eyebrow states why the run was picked (an overclaim here).
    expect(screen.getByText(hallCopy.featuredOverclaim)).toBeInTheDocument();
    // The primary CTA links into the Replay for this run.
    const link = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes(`/replay/${file.ref.runId}`));
    expect(link).toBeTruthy();
  });

  it("R2.8 with no featured run it shows the empty state, not a blank screen", async () => {
    loadReplaysIndex.mockResolvedValueOnce({
      runs: [],
      featured: null,
      tasks: [],
      examVersion: "v1.0",
    });
    render(
      <MemoryRouter>
        <Hall />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(empty.no_runs)).toBeInTheDocument();
    });
  });
});
