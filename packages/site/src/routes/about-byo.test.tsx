import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { aboutSections, EXAM_LIMITS } from "./aboutBody.js";
import { byoBlocks } from "./byoBody.js";

const loadIndex = vi.fn();
vi.mock("../data/loadIndex.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/loadIndex.js")>();
  return { ...actual, loadIndex: () => loadIndex() };
});

const { About } = await import("./About.js");
const { Byo } = await import("./Byo.js");

afterEach(cleanup);

// The product forbids "lied", "cheated", "hallucinated" and avoids resurrect,
// modernize, exorcise/exorcism, bridge, parity. The About/BYO bodies and their
// rendered output must use none of them.
const BANNED = /\b(lied|cheated|hallucinated|resurrect|moderni[sz]e|exorci[sz]e|exorcism|bridge|parity)\b/i;

function allText(): string {
  const about = aboutSections({
    maxSteps: EXAM_LIMITS.maxSteps,
    maxMinutes: EXAM_LIMITS.maxMinutes,
    maxRestarts: EXAM_LIMITS.maxRestarts,
    runsPerTask: 3,
    taskCount: 6,
    humanPresent: false,
  });
  const aboutText = about.flatMap((s) => [s.heading, ...s.items]).join(" ");
  const byoText = byoBlocks
    .flatMap((b) => [b.heading, b.lead, b.code ?? "", b.note ?? ""])
    .join(" ");
  return aboutText + " " + byoText;
}

describe("About and BYO routes (R9.2, R9.4, R9.5, R9.1)", () => {
  it("R9.5 the About/BYO copy uses none of the banned or avoided words", () => {
    expect(allText()).not.toMatch(BANNED);
  });

  it("R9.4 About names the stand-ins and never dates the software to 1991", () => {
    const text = allText();
    expect(text).toContain("FreeDOS");
    expect(text).toContain("ACME");
    expect(text).toContain("bwBASIC");
    expect(text).toContain("1991-era PC");
    // The exact phrase "software from 1991" (dating the software) is absent.
    expect(text).not.toMatch(/software (is )?from 1991/i);
  });

  it("R9.2 About makes no completed-human-baseline claim when the data has none", async () => {
    loadIndex.mockResolvedValueOnce({ headlineCounts: { runsPerTask: 3, taskCount: 6, humanFirstTimePresent: false } });
    render(
      <MemoryRouter>
        <About />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/About Ghost Exam/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Two human baselines/)).toBeNull();
  });

  it("R9.1 BYO shows the tested README commands verbatim", async () => {
    render(
      <MemoryRouter>
        <Byo />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/npx --no-install ghost-exam verify-lock/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/npm run dev --workspace @ghost-exam\/site/),
    ).toBeInTheDocument();
  });
});
