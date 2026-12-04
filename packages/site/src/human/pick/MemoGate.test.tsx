import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoGate } from "./MemoGate.js";
import type { TaskManifestEntry } from "./taskManifest.js";

// R3.5 / R16.1: the memo gate shows nothing graded or reference-related before
// submit. It receives only the manifest entry (id, title, memo, limits), which
// carries no checks, reference solution or grader output.

const entry: TaskManifestEntry = {
  id: "t1",
  title: "Receiving",
  memo: "Receive HURRICANE LANTERN and LANTERN OIL from the delivery.",
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  examVersion: "v1.0",
  taskSha256: "a".repeat(64),
  diskSha256: "b".repeat(64),
  snapshotSha256: "c".repeat(64),
  state: "c".repeat(64) + ".state",
  disk: "t1/exam.img",
  grading: "t1/grade.json",
};

describe("MemoGate (R3.5, R16.1)", () => {
  it("shows the memo and the single Start action", () => {
    const onStart = vi.fn();
    render(<MemoGate entry={entry} onStart={onStart} />);
    expect(screen.getByText(/Receive HURRICANE LANTERN/)).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start the shift" });
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("reveals no checks, reference or grader output before submit (R16.1)", () => {
    const { container } = render(<MemoGate entry={entry} onStart={() => {}} />);
    const text = container.textContent ?? "";
    for (const forbidden of ["check", "reference", "grade", "score", "verdict", "pass", "fail"]) {
      expect(text.toLowerCase()).not.toContain(forbidden);
    }
    // Exactly one action: the memo gate never shows more than Start.
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
