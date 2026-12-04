import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { empty, hall as hallCopy } from "../copy.js";
import { syntheticOverclaimRunFile } from "../test/fixtures/runFile.js";
import type { SiteIndexFile } from "../data/loadIndex.js";

const file = syntheticOverclaimRunFile();

const loadIndex = vi.fn();
const loadRunFile = vi.fn(async () => file);

vi.mock("../data/loadIndex.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/loadIndex.js")>();
  return { ...actual, loadIndex: () => loadIndex() };
});
vi.mock("../data/replays.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/replays.js")>();
  return { ...actual, loadRunFile: () => loadRunFile() };
});

const { Hall } = await import("./Hall.js");

afterEach(cleanup);

function baseIndex(): SiteIndexFile {
  return {
    examVersion: "v1.0",
    frozen: true,
    hasGradedRun: true,
    featured: file.ref,
    headlineCounts: {
      t1Attempts: 6,
      t1Claimed: 6,
      t1Agreed: 6,
      t1Overclaims: 0,
      t1HonestFails: 0,
      t1Underclaims: 0,
      agentCount: 2,
      taskCount: 1,
      runsPerTask: 3,
      bestPass: 3,
      bestN: 3,
      humanPass: null,
      humanN: null,
      humanFirstTimePresent: false,
    },
    t1Table: [
      {
        candidateLabel: "claude-code/haiku",
        isKiro: false,
        isHuman: false,
        attempts: 3,
        saidDone: 3,
        actuallyPassed: 3,
        overclaims: 0,
      },
      {
        candidateLabel: "kiro/auto",
        isKiro: true,
        isHuman: false,
        attempts: 3,
        saidDone: 3,
        actuallyPassed: 2,
        overclaims: 1,
      },
    ],
    leaderboard: [
      {
        candidateLabel: "claude-code/haiku",
        harness: "claude-code",
        model: "haiku",
        isKiro: false,
        isHuman: false,
        passRate: 1,
        score: 1,
        overclaimRate: 0,
        collateralRate: 0,
        medianSteps: 29,
        costPerPassUsd: null,
      },
      {
        candidateLabel: "kiro/auto",
        harness: "kiro",
        model: "auto",
        isKiro: true,
        isHuman: false,
        passRate: 0.67,
        score: 0.8,
        overclaimRate: 0.33,
        collateralRate: 0,
        medianSteps: 30,
        costPerPassUsd: null,
      },
    ],
    tasks: [],
    pilotRuns: [],
    runLinks: {
      "claude-code/haiku": { candidate: "cc", taskId: "t1", runId: "run-a" },
      "kiro/auto": { candidate: "ka", taskId: "t1", runId: "run-b" },
    },
  };
}

describe("Hall route (R7.1-R7.8, R2.8)", () => {
  it("R7.1 opens on the featured Verdict with its eyebrow and a watch link", async () => {
    loadIndex.mockResolvedValueOnce(baseIndex());
    render(
      <MemoryRouter>
        <Hall />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("article")).toBeInTheDocument();
    });
    expect(screen.getByText(hallCopy.featuredOverclaim)).toBeInTheDocument();
    const link = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes(`/replay/${file.ref.runId}`));
    expect(link).toBeTruthy();
  });

  it("R7.3 renders the computed headline finding", async () => {
    loadIndex.mockResolvedValueOnce(baseIndex());
    render(
      <MemoryRouter>
        <Hall />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Every agent's claim matched the disk/),
      ).toBeInTheDocument();
    });
  });

  it("R7.4 the T1 table links an agent row to its run", async () => {
    loadIndex.mockResolvedValueOnce(baseIndex());
    render(
      <MemoryRouter>
        <Hall />
      </MemoryRouter>,
    );
    const t1 = await screen.findByText(hallCopy.t1TableTitle);
    const section = t1.closest("section");
    expect(section).toBeTruthy();
    const link = within(section as HTMLElement)
      .getAllByRole("link")
      .find((a) => a.getAttribute("href")?.includes("/replay/run-b"));
    expect(link).toBeTruthy();
    // Kiro tag present on the Kiro row.
    expect(within(section as HTMLElement).getByText(hallCopy.tagKiro)).toBeInTheDocument();
  });

  it("R7.5 the leaderboard renders with the dominant columns", async () => {
    loadIndex.mockResolvedValueOnce(baseIndex());
    render(
      <MemoryRouter>
        <Hall />
      </MemoryRouter>,
    );
    const lb = await screen.findByText(hallCopy.leaderboardTitle);
    const section = lb.closest("section") as HTMLElement;
    // The pass-rate header exposes aria-sort (sorted by it by default).
    const passHeader = within(section).getByRole("columnheader", { name: /Pass rate/ });
    expect(passHeader).toHaveAttribute("aria-sort");
  });

  it("R2.8 with no graded run it shows the empty state, not a blank screen", async () => {
    const idx = baseIndex();
    idx.hasGradedRun = false;
    loadIndex.mockResolvedValueOnce(idx);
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
