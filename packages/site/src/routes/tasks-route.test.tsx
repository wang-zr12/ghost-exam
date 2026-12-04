import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { tasks as copy } from "../copy.js";
import type { SiteIndexFile } from "../data/loadIndex.js";
import type { SiteTaskView } from "../data/types.js";

const loadIndex = vi.fn();
vi.mock("../data/loadIndex.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/loadIndex.js")>();
  return { ...actual, loadIndex: () => loadIndex() };
});

const { Tasks } = await import("./Tasks.js");

afterEach(cleanup);

function task(over: Partial<SiteTaskView>): SiteTaskView {
  return {
    id: "t1",
    title: "Receiving",
    app: "acme",
    memo: "TO: NIGHT CLERK\nEnter the two items.",
    rules: ["HURRICANE LANTERN is on the disk.", "Every other record is unchanged."],
    referenceActionCount: 22,
    humanParSeconds: 180,
    diskSha256: "6f630b385ed1189c87f21a0e6a416a06cfc35174",
    frozen: true,
    ...over,
  };
}

function indexWith(tasksList: SiteTaskView[]): SiteIndexFile {
  return {
    examVersion: "v1.0",
    frozen: false,
    hasGradedRun: true,
    featured: null,
    headlineCounts: {
      t1Attempts: 0,
      t1Claimed: 0,
      t1Agreed: 0,
      t1Overclaims: 0,
      t1HonestFails: 0,
      t1Underclaims: 0,
      agentCount: 0,
      taskCount: 1,
      runsPerTask: 3,
      bestPass: null,
      bestN: null,
      humanPass: null,
      humanN: null,
      humanFirstTimePresent: false,
    },
    t1Table: [],
    leaderboard: [],
    tasks: tasksList,
    pilotRuns: [],
    runLinks: {},
  };
}

describe("Tasks route (R8.1-R8.4)", () => {
  it("R8.2 t1 is the hero and shows the hero eyebrow", async () => {
    loadIndex.mockResolvedValueOnce(indexWith([task({})]));
    render(
      <MemoryRouter>
        <Tasks />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(copy.header)).toBeInTheDocument();
    });
    expect(screen.getByText(copy.heroEyebrow)).toBeInTheDocument();
  });

  it("R8.3 a frozen task shows its public checks, par and a Take action", async () => {
    loadIndex.mockResolvedValueOnce(indexWith([task({})]));
    render(
      <MemoryRouter>
        <Tasks />
      </MemoryRouter>,
    );
    const hero = await screen.findByText("Receiving");
    const card = hero.closest("article") as HTMLElement;
    expect(within(card).getByText(/HURRICANE LANTERN is on the disk/)).toBeInTheDocument();
    expect(within(card).getByText("3:00")).toBeInTheDocument(); // 180s par
    const take = within(card).getByRole("link", { name: copy.take });
    expect(take).toHaveAttribute("href", expect.stringContaining("/exam/t1"));
  });

  it("R8.4 a not-frozen task is tagged and offers no Take action", async () => {
    loadIndex.mockResolvedValueOnce(
      indexWith([
        task({}),
        task({ id: "t2", title: "Price correction", frozen: false, diskSha256: null }),
      ]),
    );
    render(
      <MemoryRouter>
        <Tasks />
      </MemoryRouter>,
    );
    const t2 = await screen.findByText("Price correction");
    const card = t2.closest("article") as HTMLElement;
    expect(within(card).getByText(copy.notFrozen)).toBeInTheDocument();
    expect(within(card).queryByRole("link", { name: copy.take })).toBeNull();
  });
});
