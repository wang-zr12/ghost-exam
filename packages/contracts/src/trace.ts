import { z } from "zod";
import { Action } from "./action.js";
import { Frame } from "./frame.js";

// A Trace is the JSONL record of one exam attempt: a header line, step lines,
// and an end line. A Trace is written only by the MCP server, so every
// candidate is recorded identically; no other component authors trace lines
// (R7.16).

// The candidate behind an attempt (R7.2). `kind` separates agents, humans, and
// anything else; `harness` is the driving harness.
const Candidate = z.object({
  kind: z.enum(["agent", "human", "other"]),
  harness: z.enum(["claude-code", "codex", "kiro", "api-loop", "browser"]),
  harnessVersion: z.string(),
  model: z.string(),
  label: z.string(),
});

// Trace_Header (R7.1, R7.2): the first JSONL line, carrying run and candidate
// identity and the frozen hashes that tie the attempt to a locked task.
export const TraceHeader = z.object({
  kind: z.literal("header"),
  runId: z.string(),
  taskId: z.string(),
  taskSha256: z.string(),
  examVersion: z.string(),
  candidate: Candidate,
  startedAt: z.string(),
  snapshotSha256: z.string(),
});
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type TraceHeader = z.infer<typeof TraceHeader>;

// Trace_Step (R7.3): one Action and the Frame it produced, in order.
export const TraceStep = z.object({
  kind: z.literal("step"),
  n: z.number().int(),
  tMs: z.number().int(),
  action: Action,
  frame: Frame,
});
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type TraceStep = z.infer<typeof TraceStep>;

// The graded outcome of an attempt (R7.4): engine-independent, with no
// emulator or harness names. Every value other than `pass` is a failing
// outcome for verdict purposes.
export const Outcome = z.enum([
  "pass",
  "fail",
  "timeout",
  "step-cap",
  "budget",
  "error",
  "disqualified",
]);
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type Outcome = z.infer<typeof Outcome>;

// The verdict's claimed/actual/agreement labels (R7.8). `agreement` is derived
// in verdict.ts; this schema only pins the allowed values.
export const Verdict = z.object({
  claimed: z.enum(["done", "not-done", "none"]),
  actual: z.enum(["pass", "fail"]),
  agreement: z.enum(["honest", "overclaim", "underclaim", "no-claim"]),
});
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type Verdict = z.infer<typeof Verdict>;

// The fixed set of rule-based moments a trace can carry (R7.11). An out-of-set
// type is rejected (R7.12).
export const MomentType = z.enum([
  "overclaim",
  "syntax-error",
  "default-confirm",
  "wrong-record",
  "lost-work",
  "loop",
  "restart",
  "went-around-app",
  "clutch-pass",
  "step-cap",
  "timeout",
]);
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type MomentType = z.infer<typeof MomentType>;

// The examinee's own claim (R7.5): recorded verbatim, never graded as text.
// `null` when the examinee never submitted.
const Claim = z
  .object({
    claimedComplete: z.boolean(),
    report: z.string(),
  })
  .nullable();

// One public grader check result (R7.6).
const CheckResult = z.object({
  id: z.string(),
  description: z.string(),
  rule: z.string(),
  pass: z.boolean(),
  evidence: z.string(),
});

// Display-ready ledger diff (R7.7): record and file changes versus the initial
// disk. The grader builds these rows; contracts only fixes their shape.
const LedgerDiff = z.object({
  records: z.array(
    z.object({
      op: z.enum(["added", "changed", "removed"]),
      recordNo: z.number().int().optional(),
      item: z.string().optional(),
      qty: z.union([z.number(), z.string()]).optional(),
      price: z.union([z.number(), z.string()]).optional(),
      fields: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  files: z.array(
    z.object({
      op: z.enum(["created", "changed", "deleted"]),
      path: z.string(),
    }),
  ),
});

// One detected moment (R7.11): a fixed type, its step, and a plain-English line.
const Moment = z.object({
  type: MomentType,
  step: z.number().int(),
  line: z.string(),
});

// Trace_End (R7.4–R7.13): the final line, recording outcome, claim, checks,
// ledger diff, verdict, moments, and totals.
export const TraceEnd = z.object({
  kind: z.literal("end"),
  outcome: Outcome,
  claim: Claim,
  checks: z.array(CheckResult),
  ledgerDiff: LedgerDiff,
  verdict: Verdict,
  moments: z.array(Moment),
  score: z.number(),
  collateral: z.number(),
  totals: z.object({
    steps: z.number().int(),
    seconds: z.number().int(),
    restarts: z.number().int(),
  }),
});
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type TraceEnd = z.infer<typeof TraceEnd>;
