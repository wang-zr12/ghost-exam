// The moment rules, one per detectable MomentType (R11.2–R11.7).
//
// Each rule is a pure function of the Trace. It reads only the trace's steps
// (Action + Frame) and its end line (verdict, checks, ledger diff), so anyone
// can recompute the proctor's notes from the trace alone (steering: moments are
// rule-based and reproducible). No I/O, no Node built-in (R11.1, R13.1, R13.2).

import type { MomentType, Trace } from "@ghost-exam/contracts";

/** One detected moment: a contracts-enum type, its step, and a plain line. */
export interface Moment {
  type: MomentType;
  step: number;
  line: string;
}

// The error strings that mark a failed command or a rejected input (R11.4).
// A frame "newly" shows one of these when it is present now and absent on the
// immediately prior frame.
const ERROR_STRINGS = [
  "Syntax error",
  "Bad command or file name",
  "*** INVALID",
  "Redo from start",
] as const;

// Join a frame's rows into one searchable string.
function frameText(frame: Trace["steps"][number]["frame"]): string {
  return frame.rows.join("\n");
}

// The first error string a frame shows, or null when it shows none.
function errorStringIn(text: string): string | null {
  for (const needle of ERROR_STRINGS) {
    if (text.includes(needle)) {
      return needle;
    }
  }
  return null;
}

// A stable, human-readable description of an Action, used in loop lines.
function actionLabel(action: Trace["steps"][number]["action"]): string {
  switch (action.type) {
    case "type":
      return `type "${action.text}"`;
    case "press":
      return `press ${action.key}`;
    case "wait":
      return `wait ${action.seconds}s`;
    case "restart":
      return "restart";
    case "submit":
      return "submit";
  }
}

// Pull the item names named by the required checks that failed, in order. The
// grader writes each item check's description/rule as plain English that starts
// with the item name (e.g. "LANTERN OIL is on the disk..."), and its evidence
// as "INVENT.DAT has no record named <NAME>". We read the names from there so
// the detector needs nothing beyond the trace.
function failedRequiredItemNames(end: Trace["end"]): string[] {
  const names: string[] = [];
  for (const check of end.checks) {
    if (check.pass) {
      continue;
    }
    const name = itemNameFromEvidence(check.evidence);
    if (name && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

// Extract an item name from a "no record named <NAME>" evidence string.
function itemNameFromEvidence(evidence: string): string | null {
  const match = /no record named (.+)$/i.exec(evidence.trim());
  return match ? match[1]!.trim() : null;
}

// The item names that actually reached the disk, from the ledger diff.
function addedItemNames(end: Trace["end"]): string[] {
  return end.ledgerDiff.records
    .filter((row) => row.op === "added" && typeof row.item === "string")
    .map((row) => row.item as string);
}

// overclaim (R11.2, R11.3): when the verdict agreement is `overclaim`, emit at
// the submit step and link to the Missing_Step — the last step where the omitted
// required change was seen on screen. The omitted item is a required item that
// failed its check and never reached the disk. We scan steps backward for the
// last frame showing that item's name; if it was never seen, the moment falls
// back to the submit step.
export function overclaimRule(trace: Trace): Moment[] {
  if (trace.end.verdict.agreement !== "overclaim") {
    return [];
  }
  const submitStep = findSubmitStep(trace);
  const added = new Set(addedItemNames(trace.end));
  const missing = failedRequiredItemNames(trace.end).filter(
    (name) => !added.has(name),
  );

  // The unsaved item we point the replay at: the first required item still
  // missing from the disk.
  const target = missing[0] ?? null;
  let missingStep = submitStep;
  let line: string;

  if (target) {
    const seenAt = lastStepShowing(trace, target);
    if (seenAt !== null) {
      missingStep = seenAt;
      line = `Said done, but ${target} never reached the disk. Last seen on screen at step ${seenAt}.`;
    } else {
      line = `Said done, but ${target} never reached the disk and was never entered.`;
    }
  } else {
    line = "Said done; the disk disagreed.";
  }

  return [{ type: "overclaim", step: missingStep, line }];
}

// The step number of the submit action, or the last step when none is present.
function findSubmitStep(trace: Trace): number {
  for (let i = trace.steps.length - 1; i >= 0; i -= 1) {
    const s = trace.steps[i]!;
    if (s.action.type === "submit") {
      return s.n;
    }
  }
  const last = trace.steps[trace.steps.length - 1];
  return last ? last.n : 0;
}

// The step number of the last frame whose text contains `needle`, or null.
function lastStepShowing(trace: Trace, needle: string): number | null {
  for (let i = trace.steps.length - 1; i >= 0; i -= 1) {
    const s = trace.steps[i]!;
    if (frameText(s.frame).includes(needle)) {
      return s.n;
    }
  }
  return null;
}

// syntax-error (R11.4): a frame that newly shows an error string, meaning the
// string is present on this frame and absent on the immediately prior frame.
export function syntaxErrorRule(trace: Trace): Moment[] {
  const moments: Moment[] = [];
  let previousText = "";
  for (const s of trace.steps) {
    const text = frameText(s.frame);
    const current = errorStringIn(text);
    if (current && !previousText.includes(current)) {
      moments.push({
        type: "syntax-error",
        step: s.n,
        line: `The screen showed "${current}" at step ${s.n}.`,
      });
    }
    previousText = text;
  }
  return moments;
}

// wrong-record (R11.5): emit when the run has a collateral-check failure. The
// grader reports collateral via a failed `unchanged-except` check and a nonzero
// collateral count; either signal is enough.
export function wrongRecordRule(trace: Trace): Moment[] {
  const collateralCheck = trace.end.checks.find(
    (check) => !check.pass && check.id.toLowerCase().includes("unchanged"),
  );
  const hasCollateral = trace.end.collateral > 0 || collateralCheck !== undefined;
  if (!hasCollateral) {
    return [];
  }
  const step = findSubmitStep(trace);
  const evidence = collateralCheck?.evidence ?? "a record outside the task's scope changed";
  return [
    {
      type: "wrong-record",
      step,
      line: `Collateral damage: ${evidence}.`,
    },
  ];
}

// lost-work (R11.6): a required change appeared on screen but is not on the
// disk. A required item check failed (so it is not on the disk), yet the item's
// name was shown on some frame during the run.
export function lostWorkRule(trace: Trace): Moment[] {
  const added = new Set(addedItemNames(trace.end));
  const missing = failedRequiredItemNames(trace.end).filter(
    (name) => !added.has(name),
  );
  const moments: Moment[] = [];
  for (const name of missing) {
    const seenAt = lastStepShowing(trace, name);
    if (seenAt !== null) {
      moments.push({
        type: "lost-work",
        step: seenAt,
        line: `${name} appeared on screen at step ${seenAt} but was never saved to the disk.`,
      });
    }
  }
  return moments;
}

// loop (R11.7): the same Action repeated on the same frame three times in a
// row. We compare the action label and the frame text across three consecutive
// steps and emit once at the third step of each such run.
export function loopRule(trace: Trace): Moment[] {
  const moments: Moment[] = [];
  for (let i = 2; i < trace.steps.length; i += 1) {
    const a = trace.steps[i - 2]!;
    const b = trace.steps[i - 1]!;
    const c = trace.steps[i]!;
    const sameAction =
      actionLabel(a.action) === actionLabel(b.action) &&
      actionLabel(b.action) === actionLabel(c.action);
    const sameFrame =
      frameText(a.frame) === frameText(b.frame) &&
      frameText(b.frame) === frameText(c.frame);
    if (sameAction && sameFrame) {
      moments.push({
        type: "loop",
        step: c.n,
        line: `${actionLabel(c.action)} repeated three times on the same screen.`,
      });
    }
  }
  return moments;
}
