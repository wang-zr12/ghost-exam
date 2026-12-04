import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HumanShare } from "./HumanShare.js";

afterEach(() => vi.unstubAllGlobals());

it("shares only the visitor result and public task link when clipboard access fails", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("not allowed")) } });
  render(<HumanShare verdict="HONEST" outcome="PASS" steps={23} url="http://localhost:3131/exam/t3?token=private#local" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy result" }));
  expect(await screen.findByRole("textbox", { name: "Share text" })).toHaveValue(
    "I covered the night shift on Ghost Exam: HONEST, PASS, 23 steps. Your turn: https://wang-zr12.github.io/ghost-exam/exam/t3 #KiroweenHackathon26",
  );
});
