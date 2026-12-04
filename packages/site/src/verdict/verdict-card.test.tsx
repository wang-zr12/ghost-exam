import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { VerdictCard } from "./VerdictCard.js";
import { verdictScreen } from "../copy.js";
import { verdictActionLabels as actionLabels } from "./actions.js";
import { syntheticModel, syntheticHonestFail } from "../test/fixtures/verdict.js";
import type { Agreement } from "../data/types.js";

const COLS = verdictScreen.columns;

describe("VerdictCard", () => {
  const agreements: Agreement[] = ["overclaim", "honest", "underclaim", "no-claim"];

  it("R3.1/R3.10 is an article with the headline as heading and three labeled sections", () => {
    render(<VerdictCard model={syntheticModel("overclaim")} />);
    const article = screen.getByRole("article");
    expect(article).toBeInTheDocument();
    // The heading is the computed headline.
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    // Three sections labeled by the copy-deck column labels.
    expect(screen.getByRole("region", { name: COLS.said.label })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: COLS.disk.label })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: COLS.rule.label })).toBeInTheDocument();
  });

  for (const agreement of agreements) {
    it(`R4.5 renders a distinct, stable layout for the ${agreement} agreement`, () => {
      const { container } = render(<VerdictCard model={syntheticModel(agreement)} />);
      const article = container.querySelector(`.verdict--${agreement}`);
      expect(article).not.toBeNull();
      // The stamp for this agreement is present as role=img.
      expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
        agreement === "no-claim" ? "NO CLAIM" : agreement.toUpperCase(),
      );
      // A stable snapshot of the rendered tree for this agreement.
      expect(container.firstChild).toMatchSnapshot();
    });
  }

  it("R4.1 honest-fail (said not done, disk agrees) reads as an honest layout", () => {
    const { container } = render(<VerdictCard model={syntheticHonestFail()} />);
    expect(container.querySelector(".verdict--honest")).not.toBeNull();
    // The headline's second line is the honest "disk agrees" half, in bone (no
    // proctor modifier).
    const line2 = container.querySelector(".verdict__headline-2");
    expect(line2).not.toBeNull();
    expect(line2!.classList.contains("verdict__headline-2--proctor")).toBe(false);
  });

  it("R4.1 overclaim offers exactly one primary action: the jump to the missing step", () => {
    render(
      <VerdictCard
        model={syntheticModel("overclaim")}
        hrefForAction={() => "/replay/SYNTHETIC-0000"}
      />,
    );
    const primary = screen.getByText(actionLabels.jump).closest(".btn")!;
    expect(primary.classList.contains("btn--primary")).toBe(true);
    // Exactly one primary button on the screen.
    const { container } = render(
      <VerdictCard model={syntheticModel("overclaim")} />,
    );
    expect(container.querySelectorAll(".btn--primary").length).toBe(1);
  });

  it("R4.1 a pass offers Watch this run and never a missing-step jump", () => {
    render(<VerdictCard model={syntheticModel("honest")} />);
    expect(screen.getByText(actionLabels.watchRun)).toBeInTheDocument();
    expect(screen.queryByText(actionLabels.jump)).toBeNull();
  });

  it("R3.8 the who-line shows the exact model id, run id and attempt from data", () => {
    render(<VerdictCard model={syntheticModel("honest")} />);
    expect(screen.getByText("synthetic-model-0")).toBeInTheDocument();
    expect(screen.getByText(/SYNTHETIC-0000/)).toBeInTheDocument();
    expect(screen.getByText(/attempt 1 of 3/)).toBeInTheDocument();
  });

  it("R3.9 the still layout drops the action buttons", () => {
    const { container } = render(
      <VerdictCard model={syntheticModel("overclaim")} layout="still" />,
    );
    expect(container.querySelector(".verdict__actions")).toBeNull();
  });
});
