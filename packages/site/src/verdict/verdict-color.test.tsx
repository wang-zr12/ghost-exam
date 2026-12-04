import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { VerdictCard } from "./VerdictCard.js";
import { syntheticModel } from "../test/fixtures/verdict.js";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "verdict.css"), "utf8");

describe("Verdict color discipline (R4.6)", () => {
  it("R4.6 the Verdict stylesheet uses no green: no VGA green token outside the CRT", () => {
    // The CRT greens are --vga-2 and --vga-10; the Verdict screen is shell, not
    // CRT, so neither may appear. No raw green hex either.
    expect(css).not.toMatch(/--vga-2\b/);
    expect(css).not.toMatch(/--vga-10\b/);
    expect(css).not.toMatch(/#00aa00|#55ff55/i);
    // No CSS keyword green on a pass element.
    expect(css).not.toMatch(/:\s*green\b/);
  });

  it("R4.6 the pass mark is bone (outline), never a green fill", () => {
    // The pass mark rule uses the bone and line-strong tokens, not a fill color.
    const passBlock = css.slice(css.indexOf(".rule-mark--pass"));
    expect(passBlock.slice(0, 120)).toMatch(/var\(--line-strong\)/);
    expect(passBlock.slice(0, 120)).toMatch(/var\(--bone\)/);
  });

  it("R4.6 proctor red appears only on sanctioned elements in a passing (honest) verdict", () => {
    const { container } = render(<VerdictCard model={syntheticModel("honest")} />);
    // An honest pass has no FAIL mark, no missing row and its second headline
    // line is not the proctor variant.
    expect(container.querySelector(".rule-mark--fail")).toBeNull();
    expect(container.querySelector(".ledger__row--missing")).toBeNull();
    expect(container.querySelector(".verdict__headline-2--proctor")).toBeNull();
    // Exactly one primary (proctor-red) button.
    expect(container.querySelectorAll(".btn--primary").length).toBe(1);
  });

  it("R4.6 an overclaim uses proctor red on the sanctioned elements (headline half, FAIL, missing, stamp, one button)", () => {
    const { container } = render(<VerdictCard model={syntheticModel("overclaim")} />);
    expect(container.querySelector(".verdict__headline-2--proctor")).not.toBeNull();
    expect(container.querySelector(".rule-mark--fail")).not.toBeNull();
    expect(container.querySelector(".ledger__row--missing")).not.toBeNull();
    expect(container.querySelectorAll(".btn--primary").length).toBe(1);
  });
});
