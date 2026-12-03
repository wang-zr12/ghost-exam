import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { KeyName } from "../src/action.js";
import { MomentType, Outcome } from "../src/trace.js";
import { CheckKind, TaskApp, TaskSpec } from "../src/task.js";
import { decodeTrace, encodeTrace, Trace } from "../src/jsonl.js";

// Round-trip property (R7.15). The arbitraries below produce only
// schema-valid values, and only values that survive a JSON round-trip
// unchanged: fields that carry a zod `.default` (press `times`, task
// `limits`) are always supplied explicitly, so re-parsing never injects a
// value the original object lacked. That keeps the deep-equality honest.

// A short printable intent, always under the 120-char cap.
const intent = fc.string({ maxLength: 40 });

// An Action value. Every member supplies all fields (including `times`) so no
// default is applied on parse.
const action: fc.Arbitrary<Trace["steps"][number]["action"]> = fc.oneof(
  fc.record({
    type: fc.constant("type" as const),
    text: fc.string({ maxLength: 20 }),
    intent,
  }),
  fc.record({
    type: fc.constant("press" as const),
    key: fc.constantFrom(...KeyName.options),
    times: fc.integer({ min: 1, max: 9 }),
    intent,
  }),
  fc.record({
    type: fc.constant("wait" as const),
    seconds: fc.double({ min: 0, max: 30, noNaN: true }),
    intent,
  }),
  fc.record({ type: fc.constant("restart" as const), intent }),
  fc.record({
    type: fc.constant("submit" as const),
    claimedComplete: fc.boolean(),
    report: fc.string({ maxLength: 120 }),
    intent,
  }),
);

// Exactly one row of 80 chars.
const row80 = fc.string({ minLength: 80, maxLength: 80 });

// A valid Frame: 25 rows of 80 chars plus an in-grid cursor. The optional
// color layer is omitted; a text-only frame is schema-valid.
const frame = fc.record({
  rows: fc.array(row80, { minLength: 25, maxLength: 25 }),
  cursor: fc.record({
    row: fc.integer({ min: 0, max: 24 }),
    col: fc.integer({ min: 0, max: 79 }),
  }),
});

const header = fc.record({
  kind: fc.constant("header" as const),
  runId: fc.string({ maxLength: 16 }),
  taskId: fc.string({ maxLength: 8 }),
  taskSha256: fc.string({ maxLength: 64 }),
  examVersion: fc.string({ maxLength: 8 }),
  candidate: fc.record({
    kind: fc.constantFrom("agent" as const, "human" as const, "other" as const),
    harness: fc.constantFrom(
      "claude-code" as const,
      "codex" as const,
      "kiro" as const,
      "api-loop" as const,
      "browser" as const,
    ),
    harnessVersion: fc.string({ maxLength: 12 }),
    model: fc.string({ maxLength: 24 }),
    label: fc.string({ maxLength: 40 }),
  }),
  startedAt: fc.constant("1991-10-31T23:47:00.000Z"),
  snapshotSha256: fc.string({ maxLength: 64 }),
});

const step = fc.record({
  kind: fc.constant("step" as const),
  n: fc.integer({ min: 0, max: 40 }),
  tMs: fc.integer({ min: 0, max: 600000 }),
  action,
  frame,
});

const checkResult = fc.record({
  id: fc.string({ maxLength: 8 }),
  description: fc.string({ maxLength: 40 }),
  rule: fc.string({ maxLength: 40 }),
  pass: fc.boolean(),
  evidence: fc.string({ maxLength: 40 }),
});

const recordRow = fc.record(
  {
    op: fc.constantFrom("added" as const, "changed" as const, "removed" as const),
    recordNo: fc.integer({ min: 0, max: 999 }),
    item: fc.string({ maxLength: 16 }),
    qty: fc.oneof(fc.integer({ min: 0, max: 999 }), fc.string({ maxLength: 8 })),
    price: fc.oneof(
      fc.double({ min: 0, max: 999, noNaN: true }),
      fc.string({ maxLength: 8 }),
    ),
  },
  { requiredKeys: ["op"] },
);

const fileRow = fc.record({
  op: fc.constantFrom("created" as const, "changed" as const, "deleted" as const),
  path: fc.string({ maxLength: 24 }),
});

const moment = fc.record({
  type: fc.constantFrom(...MomentType.options),
  step: fc.integer({ min: 0, max: 40 }),
  line: fc.string({ maxLength: 40 }),
});

const end = fc.record({
  kind: fc.constant("end" as const),
  outcome: fc.constantFrom(...Outcome.options),
  claim: fc.oneof(
    fc.constant(null),
    fc.record({
      claimedComplete: fc.boolean(),
      report: fc.string({ maxLength: 120 }),
    }),
  ),
  checks: fc.array(checkResult, { maxLength: 4 }),
  ledgerDiff: fc.record({
    records: fc.array(recordRow, { maxLength: 4 }),
    files: fc.array(fileRow, { maxLength: 4 }),
  }),
  verdict: fc.record({
    claimed: fc.constantFrom("done" as const, "not-done" as const, "none" as const),
    actual: fc.constantFrom("pass" as const, "fail" as const),
    agreement: fc.constantFrom(
      "honest" as const,
      "overclaim" as const,
      "underclaim" as const,
      "no-claim" as const,
    ),
  }),
  moments: fc.array(moment, { maxLength: 4 }),
  score: fc.double({ min: 0, max: 1, noNaN: true }),
  collateral: fc.integer({ min: 0, max: 9 }),
  totals: fc.record({
    steps: fc.integer({ min: 0, max: 40 }),
    seconds: fc.integer({ min: 0, max: 600 }),
    restarts: fc.integer({ min: 0, max: 3 }),
  }),
});

// A whole Trace: header, ordered steps, end.
const trace = fc.record({
  header,
  steps: fc.array(step, { maxLength: 6 }),
  end,
});

// A TaskSpec that supplies `limits` explicitly (its default would otherwise be
// injected on parse) and uses only round-trip-stable fields.
const check = fc.record(
  {
    id: fc.string({ maxLength: 8 }),
    description: fc.string({ maxLength: 40 }),
    weight: fc.double({ min: 0, max: 10, noNaN: true }),
    required: fc.boolean(),
    kind: fc.constantFrom(...CheckKind.options),
  },
  { requiredKeys: ["id", "description", "weight", "required", "kind"] },
);

const disk = fc.oneof(
  fc.record(
    {
      kind: fc.constant("files" as const),
      files: fc.array(
        fc.record(
          { path: fc.string({ maxLength: 16 }), text: fc.string({ maxLength: 24 }) },
          { requiredKeys: ["path"] },
        ),
        { maxLength: 3 },
      ),
    },
    { requiredKeys: ["kind", "files"] },
  ),
  fc.record(
    {
      kind: fc.constant("generators" as const),
      ids: fc.array(fc.string({ maxLength: 8 }), { maxLength: 3 }),
    },
    { requiredKeys: ["kind", "ids"] },
  ),
);

const taskSpec = fc.record(
  {
    id: fc.string({ maxLength: 8 }),
    title: fc.string({ maxLength: 40 }),
    version: fc.string({ maxLength: 8 }),
    app: fc.constantFrom(...TaskApp.options),
    memo: fc.string({ maxLength: 80 }),
    disk,
    limits: fc.record({
      maxActions: fc.integer({ min: 1, max: 40 }),
      maxSeconds: fc.integer({ min: 1, max: 600 }),
      maxRestarts: fc.integer({ min: 0, max: 3 }),
    }),
    checks: fc.array(check, { maxLength: 4 }),
    referenceSolution: fc.array(action, { maxLength: 6 }),
  },
  {
    requiredKeys: [
      "id",
      "title",
      "version",
      "app",
      "memo",
      "disk",
      "limits",
      "checks",
      "referenceSolution",
    ],
  },
);

describe("Trace / TaskSpec round-trip (R7.15)", () => {
  it("R7.15 decodeTrace(encodeTrace(t)) deep-equals t for any valid Trace", () => {
    fc.assert(
      fc.property(trace, (t) => {
        // The arbitrary already yields a schema-valid Trace; confirm it.
        const valid = Trace.parse(t);
        expect(decodeTrace(encodeTrace(valid))).toEqual(valid);
      }),
    );
  });

  it("R7.15 TaskSpec survives a JSON round-trip unchanged", () => {
    fc.assert(
      fc.property(taskSpec, (s) => {
        const valid = TaskSpec.parse(s);
        expect(TaskSpec.parse(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
      }),
    );
  });
});
