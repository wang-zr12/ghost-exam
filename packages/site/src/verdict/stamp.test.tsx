import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Stamp } from "./Stamp.js";
import { stamps } from "../copy.js";
import type { Agreement } from "../data/types.js";

describe("Stamp", () => {
  const cases: Agreement[] = ["honest", "overclaim", "underclaim", "no-claim"];

  for (const agreement of cases) {
    it(`R3.7 the ${agreement} stamp shows its exact word, caption and a role=img label`, () => {
      render(<Stamp agreement={agreement} />);
      const { word, caption } = stamps.verdict[agreement];
      // The word and the caption both render.
      expect(screen.getByText(word)).toBeInTheDocument();
      expect(screen.getByText(caption)).toBeInTheDocument();
      // role="img" whose label includes the caption, so a screen reader hears
      // the proctor's line.
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute(
        "aria-label",
        `Proctor stamp: ${word}. ${caption}`,
      );
      // The proctor signature line is present.
      expect(screen.getByText(stamps.signature)).toBeInTheDocument();
    });
  }
});
