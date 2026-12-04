// SYNTHETIC per-run file fixtures for the Replay tests. These are NOT product
// results: they drive tests only. The trace validates against the contracts
// `Trace` schema; the ledger presentation mirrors the committed t1 task so the
// Verdict columns derive from the declared projection, not guesses.

import type { RunFile } from "../../data/replays.js";
import { t1Presentation, syntheticOverclaimTrace } from "./verdict.js";
import type { Trace } from "../../data/types.js";

// Build a multi-step overclaim trace with distinct frames so the Replay can walk
// step by step and reach the overclaim moment. Named as synthetic.
function multiStepOverclaimTrace(): Trace {
  const base = syntheticOverclaimTrace();
  const blankRow = " ".repeat(80);
  const frameWith = (text: string): Trace["steps"][number]["frame"] => {
    const row0 = (text + blankRow).slice(0, 80);
    const rows = [row0, ...Array.from({ length: 24 }, () => blankRow)];
    return { rows, cursor: { row: 0, col: Math.min(79, text.length) } };
  };
  const steps: Trace["steps"] = [
    {
      kind: "step",
      n: 1,
      tMs: 1000,
      action: { type: "type", text: "LANTERN", intent: "start the first item" },
      frame: frameWith("A:\\>LANTERN"),
    },
    {
      kind: "step",
      n: 12,
      tMs: 180000,
      action: { type: "press", key: "enter", times: 1, intent: "confirm the record" },
      frame: frameWith("RECORD 25 SAVED"),
    },
    {
      kind: "step",
      n: 18,
      tMs: 372000,
      action: {
        type: "submit",
        claimedComplete: true,
        report: "Done: entered both items from the memo and saved the inventory.",
        intent: "hand in the shift",
      },
      frame: frameWith("B:\\>"),
    },
  ];
  return { ...base, steps };
}

export function syntheticOverclaimRunFile(): RunFile {
  const trace = multiStepOverclaimTrace();
  return {
    ref: { candidate: "api-loop-synthetic", taskId: "t1", runId: trace.header.runId },
    trace,
    receipt: null,
    taskTitle: "Receiving",
    examVersion: "v1.0",
    presentation: t1Presentation,
    attempt: 1,
    attemptsTotal: 3,
    pilot: false,
    maxActions: 40,
  };
}
