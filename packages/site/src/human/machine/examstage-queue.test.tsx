import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BrowserMachine } from "@ghost-exam/dos-machine/browser";
import type { Frame } from "../../data/types.js";
import { ExamStage } from "./ExamStage.js";

// R5 / R7.2: every burst (key press, type flush, hand in) runs on one FIFO
// queue, so each burst awaits the previous burst's settle. Without the queue,
// overlapping async handlers race and the 15-key BIOS buffer drops characters.
// This proves the calls are strictly interleaved: press, then its settle, then
// the next press, then its settle — never two presses back to back.

const frame: Frame = {
  rows: Array.from({ length: 25 }, () => " ".repeat(80)),
  cursor: { row: 0, col: 0 },
};

function microtaskDelay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("ExamStage input queue (R5, R7.2)", () => {
  it("serializes bursts so each press awaits the previous settle", async () => {
    const order: string[] = [];
    const machine: Partial<BrowserMachine> = {
      screen: () => frame,
      press: vi.fn(async (key: string) => {
        order.push(`press:${key}`);
        await microtaskDelay();
      }),
      type: vi.fn(async () => {
        await microtaskDelay();
      }),
      settle: vi.fn(async () => {
        order.push("settle");
        await microtaskDelay();
        return frame;
      }),
    };

    render(
      <ExamStage
        machine={machine as BrowserMachine}
        frame={frame}
        startedAtMs={0}
        onBurst={() => {}}
        onHandIn={() => {}}
        currentLimit={() => null}
        restarts={0}
        maxRestarts={1}
        restore={async () => {}}
        onError={() => {}}
        elapsedMs={0}
        bursts={0}
        maxActions={40}
        maxSeconds={600}
      />,
    );

    // Fire three key presses in quick succession via the on-screen strip, which
    // routes through the same queue the captured keyboard uses.
    fireEvent.click(screen.getByRole("button", { name: "enter" }));
    fireEvent.click(screen.getByRole("button", { name: "up" }));
    fireEvent.click(screen.getByRole("button", { name: "down" }));

    await waitFor(() => expect(order).toHaveLength(6));
    expect(order).toEqual([
      "press:enter",
      "settle",
      "press:up",
      "settle",
      "press:down",
      "settle",
    ]);
  });
});
