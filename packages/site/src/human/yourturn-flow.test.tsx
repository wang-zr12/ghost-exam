import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TextFrame } from "@ghost-exam/dos-machine";

// R2.1 / R3.x / R5 / R8.x: the route reaches the claim sheet for t1 by driving
// the real controls (Start, Hand in) with a fake machine. A visitor never
// touches a private back door: input and hand-in go through the same UI. The
// full grade/verdict equality is proven by the Playwright reference test; here
// we prove the state machine and that the claim question is the same one the
// agents got, with nothing graded shown before submit.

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

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith("tasks.json")) {
        return new Response(JSON.stringify(t1Manifest), { status: 200 });
      }
      if (url.endsWith("grade.json")) {
        return new Response(JSON.stringify(t1Grade), { status: 200 });
      }
      // state and exam.img are binary; a small buffer suffices for the fakes.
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

describe("YourTurn flow (R2.1, R3, R5, R8)", () => {
  it("keeps the full memo visible while the machine is still restoring", async () => {
    let ready!: () => void;
    fakeMachine.restore.mockImplementationOnce(() => new Promise<void>(resolve => { ready = resolve; }));
    await renderRoute();
    fireEvent.click(await screen.findByRole("button", { name: "Start the shift" }));
    await waitFor(() => expect(document.querySelector(".shift-memo__desktop .shift-memo__body")?.textContent).toBe(t1Manifest[0]!.memo));
    expect(screen.queryByRole("button", { name: "Hand in" })).toBeNull();
    await waitFor(() => expect(ready).toBeTypeOf("function"));ready();
    await screen.findByRole("button", { name: "Hand in" });
    expect(document.querySelector(".shift-memo__desktop .shift-memo__body")?.textContent).toBe(t1Manifest[0]!.memo);
  });

  it("drives memo -> start -> play -> hand in -> the claim question through the real controls", async () => {
    await renderRoute();

    // Memo gate: the memo and the single Start action, nothing graded.
    await waitFor(() => expect(screen.getByText(/HURRICANE LANTERN/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Start the shift" }));

    // Playing: the restore path was taken and the stage is up.
    await waitFor(() => expect(fakeMachine.restore).toHaveBeenCalled());
    const handIn = await screen.findByRole("button", { name: "Hand in" });
    expect(document.querySelector(".shift-memo__desktop .shift-memo__body")?.textContent).toBe(t1Manifest[0]!.memo);
    expect(document.querySelector(".shift-memo__compact .shift-memo__body")?.textContent).toBe(t1Manifest[0]!.memo);

    // Hand in opens the claim sheet: the same question the agents got.
    fireEvent.click(handIn);
    expect(await screen.findByText("Is the memo's work complete?")).toBeInTheDocument();
    expect(document.querySelector(".shift-memo__desktop .shift-memo__body")?.textContent).toBe(t1Manifest[0]!.memo);
    expect(screen.getByRole("button", { name: "Submit and grade" })).toBeDisabled();
  });
});
