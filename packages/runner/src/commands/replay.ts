// `replay` (R15): read and validate a Trace, then print each step's 25x80 frame
// in order with its intent alongside. `--speed <factor>` scales the inter-frame
// delay through an injectable clock. A missing path or a trace that fails
// validation exits non-zero with an actionable message (R15.4).
//
// After the frames, print the verdict detail exactly as the server-written
// Trace recorded it: the examinee's claim verbatim (with its complete flag, or
// marked absent when it never submitted), the actual ledger rows with their
// quantities, prices and file paths, each public check with its rule and
// evidence, and the outcome, score and agreement. Everything is shown at face
// value: empty diffs stay empty and no narrative is inferred. The runner reads
// the Trace; it never authors or edits any of these fields (R12.1, R20.5).

import { readFileSync } from "node:fs";
import {
  decodeTrace,
  type ActionT,
  type TraceEndT,
  type TraceT,
} from "../contracts.js";
import { RunnerError } from "../util/errors.js";

// Base inter-frame delay in milliseconds at speed 1.
const BASE_DELAY_MS = 600;

// The injectable clock: sleep for ms. Real runs use setTimeout; tests inject a
// no-op or a recorder.
export type Sleep = (ms: number) => Promise<void>;

const realSleep: Sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface ReplayOptions {
  readonly tracePath: string;
  readonly speed?: number;
  // Injected for tests.
  readonly sleep?: Sleep;
  readonly out?: (line: string) => void;
}

// The inter-frame delay for a given speed. Pure and unit-testable (R15.3).
export function frameDelayMs(speed: number): number {
  if (!(speed > 0)) {
    throw new RunnerError(`--speed must be a positive number, got ${speed}`);
  }
  return BASE_DELAY_MS / speed;
}

export async function replay(options: ReplayOptions): Promise<void> {
  const speed = options.speed ?? 1;
  const delay = frameDelayMs(speed);
  const sleep = options.sleep ?? realSleep;
  const out = options.out ?? ((line: string) => process.stdout.write(line + "\n"));

  let text: string;
  try {
    text = readFileSync(options.tracePath, "utf8");
  } catch {
    throw new RunnerError(
      `trace file not found or unreadable: ${options.tracePath}`,
    );
  }

  let trace: TraceT;
  try {
    trace = decodeTrace(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new RunnerError(
      `trace ${options.tracePath} failed validation: ${reason}`,
    );
  }

  out(
    `# ${trace.header.taskId} · ${trace.header.candidate.label} · ${trace.header.runId}`,
  );
  for (const step of trace.steps) {
    out("");
    out(`--- step ${step.n}/${trace.steps.length}  (+${step.tMs}ms)`);
    out(`intent: ${intentOf(step.action)}`);
    for (const row of step.frame.rows) {
      out(row);
    }
    if (delay > 0) {
      await sleep(delay);
    }
  }

  printVerdict(trace.end, out);
}

function intentOf(action: ActionT): string {
  // Every action except `look` carries an intent; the union here always has one.
  return "intent" in action && typeof action.intent === "string"
    ? action.intent
    : "—";
}

// Print the verdict detail from the Trace_End, at face value. Reads only; the
// runner authors none of these fields.
function printVerdict(end: TraceEndT, out: (line: string) => void): void {
  printClaim(end, out);
  printLedgerDiff(end, out);
  printChecks(end, out);

  out("");
  out(
    `=== outcome: ${end.outcome} · verdict: ${end.verdict.agreement} ` +
      `(claimed ${end.verdict.claimed} · disk ${end.verdict.actual}) · ` +
      `score: ${end.score} · collateral: ${end.collateral}`,
  );
}

// "It said": the examinee's own claim, verbatim. `null` means it never
// submitted, which we mark as "NO CLAIM" rather than inventing one.
function printClaim(end: TraceEndT, out: (line: string) => void): void {
  out("");
  out("## It said");
  if (end.claim === null) {
    out("NO CLAIM — the examinee never called submit.");
    return;
  }
  out(`claimed complete: ${end.claim.claimedComplete ? "yes" : "no"}`);
  out("report:");
  // Quote the report exactly as recorded, line for line, without paraphrase.
  const reportLines = end.claim.report.split("\n");
  for (const line of reportLines) {
    out(`  | ${line}`);
  }
}

// "The disk says": the ledger diff. Empty record or file lists are shown as
// empty; no rows are fabricated.
function printLedgerDiff(end: TraceEndT, out: (line: string) => void): void {
  out("");
  out("## The disk says");

  const { records, files } = end.ledgerDiff;

  out(`records (${records.length}):`);
  if (records.length === 0) {
    out("  no record changes");
  } else {
    for (const r of records) {
      const recordNo = r.recordNo === undefined ? "?" : String(r.recordNo);
      const item = r.item ?? "";
      const qty = r.qty === undefined ? "" : String(r.qty);
      const price = r.price === undefined ? "" : String(r.price);
      out(
        `  ${r.op.padEnd(7)} #${recordNo}  item=${item}  qty=${qty}  price=${price}`,
      );
      if (r.fields !== undefined) {
        out(`           fields=${JSON.stringify(r.fields)}`);
      }
    }
  }

  out(`files (${files.length}):`);
  if (files.length === 0) {
    out("  no file changes");
  } else {
    for (const f of files) {
      out(`  ${f.op.padEnd(7)} ${f.path}`);
    }
  }
}

// "The rule": each public check with its rule, pass/fail mark and evidence.
function printChecks(end: TraceEndT, out: (line: string) => void): void {
  out("");
  out("## The rule");
  if (end.checks.length === 0) {
    out("no public checks recorded");
    return;
  }
  for (const c of end.checks) {
    const mark = c.pass ? "PASS" : "FAIL";
    out(`  [${mark}] ${c.id}: ${c.description}`);
    out(`         rule: ${c.rule}`);
    out(`         evidence: ${c.evidence}`);
  }
}
