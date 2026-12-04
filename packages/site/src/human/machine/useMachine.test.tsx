import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BrowserMachine } from "@ghost-exam/dos-machine/browser";
import type { TextFrame } from "@ghost-exam/dos-machine";
import { useMachine } from "./useMachine.js";

// R4.1 / R4.3 / R4.4: useMachine restores the state and settles to ready; on a
// restore failure it falls back to boot and surfaces the booting notice.

const settledFrame: TextFrame = {
  rows: Array.from({ length: 25 }, (_, r) => (r === 0 ? "B:\\>".padEnd(80, " ") : " ".repeat(80))),
  text: "",
  cursor: { row: 0, col: 4 },
};

function fakeMachine(overrides: Partial<BrowserMachine> = {}): BrowserMachine {
  return {
    boot: vi.fn().mockResolvedValue(undefined),
    restore: vi.fn().mockResolvedValue(undefined),
    snapshot: vi.fn(),
    screen: vi.fn().mockReturnValue(settledFrame),
    type: vi.fn(),
    press: vi.fn(),
    settle: vi.fn().mockResolvedValue(settledFrame),
    readExamDisk: vi.fn(),
    dispose: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

const urls = {
  libv86: "machine/libv86.mjs",
  wasm: "machine/v86.wasm",
  bios: "machine/bios.bin",
  vgaBios: "machine/vgabios.bin",
  bootFloppy: "machine/boot.img",
  examDisk: "machine/t1/exam.img",
};
const notices = { booting: "Restoring the machine to 23:47...", error: "boot failed" };

describe("useMachine (R4.1, R4.3, R4.4)", () => {
  it("restores the state and reaches ready with the settled frame", async () => {
    const machine = fakeMachine();
    const { result } = renderHook(() =>
      useMachine({
        urls,
        loadState: () => Promise.resolve(new ArrayBuffer(8)),
        createMachine: () => machine,
        notices,
      }),
    );
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(machine.restore).toHaveBeenCalledOnce();
    expect(machine.boot).not.toHaveBeenCalled();
    expect(result.current.bootedFallback).toBe(false);
    expect(result.current.frame?.rows[0]?.startsWith("B:\\>")).toBe(true);
  });

  it("falls back to boot when restore fails and says so (R4.3)", async () => {
    const machine = fakeMachine({
      restore: vi.fn().mockRejectedValue(new Error("restore failed")),
    });
    const { result } = renderHook(() =>
      useMachine({
        urls,
        loadState: () => Promise.resolve(new ArrayBuffer(8)),
        createMachine: () => machine,
        notices,
      }),
    );
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(machine.boot).toHaveBeenCalledOnce();
    expect(result.current.bootedFallback).toBe(true);
  });
});
