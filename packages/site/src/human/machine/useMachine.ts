import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowserMachine, BrowserMachineUrls } from "@ghost-exam/dos-machine/browser";
import type { Frame } from "../../data/types.js";
import { toContractFrame } from "../crt/toFrame.js";

// The machine lifecycle hook (R4.1, R4.3, R4.4). It restores the frozen `.state`
// asset (the exact machine the agents started from); on a restore or load
// failure it falls back to booting from the boot floppy and surfaces a one-line
// "Booting…" notice. Input is blocked until the machine has settled at the
// prompt. The loader factory is injected so a fake loader drives the fallback
// path in a test without a real emulator.

export type MachinePhase = "idle" | "starting" | "ready" | "error";

export interface UseMachineResult {
  phase: MachinePhase;
  /** True when the restore failed and we booted the floppy instead. */
  bootedFallback: boolean;
  /** The settled frame once ready, else null. */
  frame: Frame | null;
  /** A one-line notice for the booting/fallback/error state, or null. */
  notice: string | null;
  /** The live machine handle once started, else null. */
  machine: BrowserMachine | null;
  /** Begin: restore the state, fall back to boot on failure, settle. */
  start: () => Promise<void>;
  /** Refresh the cached frame from the live screen (after an input settles). */
  refreshFrame: () => Frame | null;
}

/** The async bytes of the frozen state (fetched by the caller). */
export type StateLoader = () => Promise<ArrayBuffer>;

/** Factory the hook calls to create the loader (injected for tests). */
export type MachineFactory = (urls: BrowserMachineUrls) => BrowserMachine;

export interface UseMachineOptions {
  urls: BrowserMachineUrls;
  loadState: StateLoader;
  createMachine: MachineFactory;
  notices: { booting: string; error: string };
}

export function useMachine(options: UseMachineOptions): UseMachineResult {
  const { urls, loadState, createMachine, notices } = options;
  const [phase, setPhase] = useState<MachinePhase>("idle");
  const [bootedFallback, setBootedFallback] = useState(false);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const machineRef = useRef<BrowserMachine | null>(null);

  const refreshFrame = useCallback((): Frame | null => {
    const machine = machineRef.current;
    if (!machine) return null;
    const next = toContractFrame(machine.screen());
    setFrame(next);
    return next;
  }, []);

  const start = useCallback(async (): Promise<void> => {
    setPhase("starting");
    setNotice(notices.booting);
    const machine = createMachine(urls);
    machineRef.current = machine;
    try {
      const state = await loadState();
      await machine.restore(state);
    } catch {
      // Restore or state load failed: fall back to a clean boot and say so.
      setBootedFallback(true);
      try {
        await machine.boot();
      } catch {
        setPhase("error");
        setNotice(notices.error);
        return;
      }
    }
    try {
      const settled = await machine.settle();
      setFrame(toContractFrame(settled));
      setNotice(null);
      setPhase("ready");
    } catch {
      setPhase("error");
      setNotice(notices.error);
    }
  }, [createMachine, loadState, notices.booting, notices.error, urls]);

  useEffect(() => {
    return () => {
      void machineRef.current?.dispose();
      machineRef.current = null;
    };
  }, []);

  return {
    phase,
    bootedFallback,
    frame,
    notice,
    machine: machineRef.current,
    start,
    refreshFrame,
  };
}
