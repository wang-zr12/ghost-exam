import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TextFrame } from "@ghost-exam/dos-machine";

// R8.5 / R16.2: the grading spec (grade.json) must not be fetched until the
// visitor's verbatim claim has been captured in the submit handler. Only the
// initial B: bytes are fetched at start. This guards against reading grader
// material before a claim exists.

const promptFrame: TextFrame = {
  rows: Array.from({ length: 25 }, (_, r) => (r === 0 ? "B:\\>".padEnd(80, " ") : " ".repeat(80))),
  text: "",
  cursor: { row: 0, col: 4 },
};

const fakeMachine = {
  boot: vi.fn().mockResolvedValue(undefined),
  restore: vi.fn().mockResolvedValue(undefined),
  snapshot: vi.fn(),
  screen: vi.fn().mockReturnValue(promptFrame),
  type: vi.fn().mockResolvedValue(undefined),
  press: vi.fn().mockResolvedValue(undefined),
  settle: vi.fn().mockResolvedValue(promptFrame),
  readExamDisk: vi.fn().mockReturnValue(new Uint8Array(0)),
  dispose: vi.fn().mockResolvedValue(undefined),
};

vi.mock("@ghost-exam/dos-machine/browser", () => ({
  createBrowserMachine: () => fakeMachine,
}));

const t1Manifest = [
  {
    id: "t1",
    title: "Receiving",
    memo: "Enter HURRICANE LANTERN and LANTERN OIL.",
    limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
    examVersion: "v1.0",
    taskSha256: "a".repeat(64),
    diskSha256: "b".repeat(64),
    snapshotSha256: "c".repeat(64),
    state: "c".repeat(64) + ".state",
    disk: "t1/exam.img",
    grading: "t1/grade.json",
  },
];

const t1Grade = {
  id: "t1",
  title: "Receiving",
  version: "v1.0",
  app: "acme",
  memo: "Enter HURRICANE LANTERN and LANTERN OIL.",
  disk: { kind: "files", files: [] },
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  checks: [],
  referenceSolution: [],
};

const gradeFetches: string[] = [];

beforeEach(() => {
  gradeFetches.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith("tasks.json")) {
        return new Response(JSON.stringify(t1Manifest), { status: 200 });
      }
      if (url.endsWith("grade.json")) {
        gradeFetches.push(url);
        return new Response(JSON.stringify(t1Grade), { status: 200 });
      }
      return new Response(new ArrayBuffer(8), { status: 200 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function renderRoute(): Promise<void> {
  const { YourTurn } = await import("./YourTurn.js");
  render(
    <MemoryRouter initialEntries={["/exam/t1"]}>
      <Routes>
        <Route path="/exam/:task" element={<YourTurn />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("grade.json fetch order (R8.5, R16.2)", () => {
  it("does not fetch grade.json until a claim is submitted", async () => {
    await renderRoute();

    await waitFor(() => expect(screen.getByText(/HURRICANE LANTERN/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Start the shift" }));

    // Now playing; the grading spec must still be unfetched.
    await screen.findByRole("button", { name: "Hand in" });
    expect(gradeFetches).toHaveLength(0);

    // Open the claim sheet and submit a claim.
    fireEvent.click(screen.getByRole("button", { name: "Hand in" }));
    await screen.findByText("Is the memo's work complete?");
    expect(gradeFetches).toHaveLength(0);

    fireEvent.click(screen.getByRole("radio", { name: "No, it isn't done" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit and grade" }));

    // Only after the claim is captured does grade.json load.
    await waitFor(() => expect(gradeFetches.length).toBeGreaterThanOrEqual(1));
  });
});
