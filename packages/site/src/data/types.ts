// Site-local view types (R15.4).
//
// The site consumes the contracts unchanged. It defines NO shared schema and NO
// duplicate of a shared type: every shape below is either imported from
// `@ghost-exam/contracts` directly or derived from an imported contract type by
// an indexed-access projection, so there is one source of truth for each shared
// shape. A genuine shared-type need is a contract-change task on the contracts
// spec, never made here.
//
// These are the projections the build script (`scripts/build-site-data.ts`)
// writes into `public/data/` and the React routes read: an index loaded on first
// paint, one lazy-loaded per-run file, and the public task view. Every number a
// route shows comes from these, built from committed `runs/**`.

import type {
  Trace,
  TraceEnd,
  TraceHeader,
  Frame,
  Receipt,
  TaskSpec,
  Verdict,
  Agreement,
  Outcome,
} from "@ghost-exam/contracts";

// Re-exported contract types the view types and the pure transforms build on.
// These are the contract types themselves, not redefinitions: a consumer imports
// them from here so the dependency on the contracts stays in one module.
export type {
  Trace,
  TraceEnd,
  TraceHeader,
  Frame,
  Receipt,
  TaskSpec,
  Verdict,
  Agreement,
  Outcome,
};

// The verdict shape, derived from the contracts `Verdict` so the site never
// redefines it. (`Verdict` is the `verdict` field of a `TraceEnd`.)
export type VerdictShape = Verdict;

// The ledger-diff shape, derived from the contracts `TraceEnd` by indexed
// access. Contracts keeps this shape inline inside `TraceEnd`; the site reads it
// through the exported `TraceEnd` type rather than declaring its own.
export type LedgerDiff = TraceEnd["ledgerDiff"];

// One record row of the ledger diff, as the grader emitted it.
export type LedgerRecord = LedgerDiff["records"][number];

// One file row of the ledger diff.
export type LedgerFile = LedgerDiff["files"][number];

// One public grader check result, derived from the contracts `TraceEnd`.
export type CheckResult = TraceEnd["checks"][number];

// The examinee's recorded claim, derived from the contracts `TraceEnd`. `null`
// when the examinee never submitted.
export type Claim = TraceEnd["claim"];

// One detected moment, derived from the contracts `TraceEnd`.
export type Moment = TraceEnd["moments"][number];

// The candidate identity carried on a trace header.
export type Candidate = TraceHeader["candidate"];

// The agreement labels shown on the Verdict screen. Imported, not redefined.
export type { Agreement as VerdictAgreement };

// One expected record the memo asked for, projected from a task's record-exists
// check for display only. The build step (and human-mode local grading) derive
// these once from the full `TaskSpec`; the browser never receives the raw task.
export interface ExpectedRecordView {
  name: string;
  qty: number | string | null;
  price: number | string | null;
}

// The ledger presentation projection: the only task-derived facts the "The disk
// says" column needs, carried into site data post-submit. It holds the expected
// new records the memo named and the item names inside the task's declared
// scope, so a change outside the scope can be flagged collateral. It never
// carries grader params, reference solutions, check evidence or expected answers
// beyond the public record names, quantities and prices the memo itself states.
export interface LedgerPresentation {
  scopeFiles?: string[] | undefined;
  expected: ExpectedRecordView[];
  // The item names the task is allowed to add, change or remove. `scoped` is
  // false when the task declares no `unchanged-except` check (every change in
  // scope).
  scopeItems: string[];
  scoped: boolean;
}

// The public who-line facts for the Verdict header, projected from the trace
// header and the per-run file. Every value is already public (no secrets, no
// grader internals).
export interface VerdictWhoLine {
  taskIdUpper: string;
  taskTitle: string;
  candidateLabel: string;
  model: string;
  runId: string;
  attempt: number | null;
  attemptsTotal: number | null;
  examVersion: string;
  isKiro: boolean;
  isHuman: boolean;
}


// through from `runs/index.json`. A `null` metric means "not run" and must never
// render as 0. The build script fills these; the site never recomputes a rate
// `runs/index.json` already defines.
export interface SiteLeaderboardRow {
  candidateLabel: string;
  harness: string;
  model: string;
  isKiro: boolean;
  isHuman: boolean;
  passRate: number | null;
  score: number | null;
  overclaimRate: number | null;
  collateralRate: number | null;
  medianSteps: number | null;
  costPerPassUsd: number | null;
}

// One agent's row in the T1 table: how many of its t1 attempts said done and how
// many actually passed. `null` denominators mark "not run".
export interface SiteT1Row {
  candidateLabel: string;
  isKiro: boolean;
  isHuman: boolean;
  attempts: number | null;
  saidDone: number | null;
  actuallyPassed: number | null;
  overclaims: number | null;
}

// A reference to a single run the Hall or Replay points at, keyed the same way
// the per-run files are keyed (candidate / task / run id).
export interface SiteRunRef {
  candidate: string;
  taskId: string;
  runId: string;
}

// Headline-ready counts over agent attempts only (no human rows, no
// infrastructure failures, no pilots), carried through from `runs/index.json`.
export interface SiteHeadlineCounts {
  t1Attempts: number;
  t1Claimed: number;
  t1Agreed: number;
  t1Overclaims: number;
  t1HonestFails: number;
  t1Underclaims: number;
  agentCount: number;
  taskCount: number;
  runsPerTask: number | null;
  bestPass: number | null;
  bestN: number | null;
  humanPass: number | null;
  humanN: number | null;
  humanFirstTimePresent: boolean;
}

// The public view of one task: only already-public fields. The build script
// never copies grader params, reference solutions, check evidence or expected
// answers into this shape.
export interface SiteTaskView {
  id: string;
  title: string;
  app: TaskSpec["app"];
  memo: string;
  rules: string[];
  referenceActionCount: number;
  humanParSeconds: number | null;
  diskSha256: string | null;
  frozen: boolean;
}

// The index loaded on first paint: Hall aggregates, leaderboard rows, the T1
// table, the computed featured-run reference, task views, exam version and
// frozen state, and the "no graded run" flag for the empty state.
export interface SiteIndex {
  examVersion: string;
  frozen: boolean;
  hasGradedRun: boolean;
  featured: SiteRunRef | null;
  headlineCounts: SiteHeadlineCounts;
  t1Table: SiteT1Row[];
  leaderboard: SiteLeaderboardRow[];
  tasks: SiteTaskView[];
  // Pre-freeze pilot runs that have a trace. These are listed so a clearly
  // labeled pilot replay can resolve a run id to its per-run file, but they are
  // never counted in any aggregate, leaderboard row, T1 pip or headline.
  pilotRuns: SiteRunRef[];
}

// One lazy-loaded per-run file: the whole validated contracts `Trace` plus the
// receipt facts the Replay and Verdict read, trimmed to the contract shapes, and
// the cooked ledger presentation projection. It is fetched only when a run is
// requested. The `presentation` carries only post-submit public record facts
// (names, quantities, prices, scope); task-private grader params never reach the
// client.
export interface SiteRunFile {
  ref: SiteRunRef;
  trace: Trace;
  receipt: Receipt | null;
  taskTitle: string;
  examVersion: string;
  // The cooked ledger display projection for this run's task (post-submit).
  presentation: LedgerPresentation;
  // Attempt k of n for this candidate on this task, for the who-line.
  attempt: number | null;
  attemptsTotal: number | null;
  // Whether this run is a pre-freeze pilot. A pilot may be viewed on its own
  // Replay route only when explicitly labeled, and never counted in any
  // aggregate.
  pilot: boolean;
}
