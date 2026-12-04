import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BrowserMachine } from "@ghost-exam/dos-machine/browser";
import type { Frame } from "../../data/types.js";
import { DOS_INPUT_HELP, ExamStage } from "./ExamStage.js";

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
  it("reports rejected editor text and accepts the next printable burst", async () => {
    const message = "Use printable US keyboard characters in this DOS editor.";
    const onBurst = vi.fn();
    const machine = {
      screen: () => frame,
      type: vi.fn().mockRejectedValueOnce(new RangeError(message)).mockResolvedValue(undefined),
      settle: async () => frame,
    };
    render(<ExamStage machine={machine as unknown as BrowserMachine} frame={frame}
      startedAtMs={0} onBurst={onBurst} onHandIn={vi.fn()} currentLimit={() => null}
      restarts={0} maxRestarts={1} restore={async () => {}} onError={vi.fn()}
      elapsedMs={0} bursts={0} maxActions={40} maxSeconds={600} />);
    const glass = screen.getByRole("application");
    fireEvent.focus(glass);
    fireEvent.keyDown(glass, { key: "é" });
    fireEvent.blur(glass);
    expect(await screen.findByText(message)).toBeTruthy();
    expect(onBurst).not.toHaveBeenCalled();
    fireEvent.focus(glass);
    fireEvent.keyDown(glass, { key: "A" });
    fireEvent.blur(glass);
    await waitFor(() => expect(onBurst).toHaveBeenCalledOnce());
    expect(screen.queryByText(message)).toBeNull();
    expect(machine.type.mock.calls).toEqual([["é"], ["A"]]);
  });

  it("delivers and displays printable keys before Enter, then records the run once", async () => {
    let text = "";
    const shown = () => ({ ...frame, rows: [text.padEnd(80), ...frame.rows.slice(1)] });
    const onBurst = vi.fn();
    const handIn = vi.fn();
    const machine = {
      screen: vi.fn(shown),
      type: vi.fn(async (char: string) => { text += char; }),
      press: vi.fn(async () => {}),
      settle: vi.fn(async () => shown()),
    };
    render(<ExamStage machine={machine as unknown as BrowserMachine} frame={frame}
      startedAtMs={0} onBurst={onBurst} onHandIn={handIn} currentLimit={() => null}
      restarts={0} maxRestarts={1} restore={async () => {}} onError={vi.fn()}
      elapsedMs={0} bursts={0} maxActions={40} maxSeconds={600} />);
    const glass = screen.getByRole("application");fireEvent.focus(glass);
    fireEvent.keyDown(glass, { key: "D" });
    await waitFor(() => expect(glass.textContent).toContain("D"));
    expect(machine.type.mock.calls).toEqual([["D"]]);
    expect(onBurst).not.toHaveBeenCalled();
    fireEvent.keyDown(glass, { key: "I" });fireEvent.keyDown(glass, { key: "R" });
    await waitFor(() => expect(glass.textContent).toContain("DIR"));
    expect(machine.type.mock.calls).toEqual([["D"], ["I"], ["R"]]);
    expect(onBurst).not.toHaveBeenCalled();
    fireEvent.keyDown(glass, { key: "Enter" });
    await waitFor(() => expect(onBurst).toHaveBeenCalledTimes(2));
    expect(onBurst.mock.calls[0]![0].action).toMatchObject({ type: "type", text: "DIR" });
    expect(onBurst.mock.calls[1]![0].action).toMatchObject({ type: "press", key: "enter" });
    expect(machine.type).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "Hand in" }));
    await waitFor(() => expect(handIn).toHaveBeenCalledOnce());
  });

  it("reannounces the input help on IME composition and blocks composing keys", async () => {
    const machine = { screen: () => frame, type: vi.fn(async () => {}), settle: async () => frame };
    render(<ExamStage machine={machine as unknown as BrowserMachine} frame={frame}
      startedAtMs={0} onBurst={vi.fn()} onHandIn={vi.fn()} currentLimit={() => null}
      restarts={0} maxRestarts={1} restore={async () => {}} onError={vi.fn()}
      elapsedMs={0} bursts={0} maxActions={40} maxSeconds={600} />);
    expect(screen.getByText(DOS_INPUT_HELP)).toBeInTheDocument();
    const glass = screen.getByRole("application");fireEvent.focus(glass);
    fireEvent.compositionStart(glass);
    fireEvent.keyDown(glass, { key: "I", isComposing: true });
    expect(screen.getByRole("alert")).toHaveTextContent(DOS_INPUT_HELP);
    expect(machine.type).not.toHaveBeenCalled();
    fireEvent.compositionEnd(glass);fireEvent.keyDown(glass, { key: "A" });
    await waitFor(() => expect(machine.type).toHaveBeenCalledWith("A"));
    const alert = screen.getByRole("alert");fireEvent.compositionStart(glass);
    expect(screen.getByRole("alert")).not.toBe(alert);
    fireEvent.compositionEnd(glass);
  });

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
