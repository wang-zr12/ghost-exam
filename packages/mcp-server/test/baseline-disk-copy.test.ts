// The grading baseline is a pristine, immutable copy of the fresh B: disk
// (R7.2, R7.3; design "start_exam"). v86 mounts the exam floppy by reference
// and mutates it in place as the examinee writes, so the session must boot from
// a SEPARATE mutable copy and grade against an untouched baseline. The G1
// regression booted and graded from the same buffer, so the ledger diff
// collapsed to empty even on a passing run.
//
// These run against the injected fakes: a fake machine that mutates its exam
// disk after boot (as v86 would), and a grader that records the exact bytes it
// was handed and derives a ledger diff from them.

import { describe, it, expect } from "vitest";
import type { TraceEnd } from "@ghost-exam/contracts";
import {
  createSessionWithDeps,
  type SessionDeps,
  type SessionMachine,
  type FakeMachine,
} from "../src/session.js";
import type { GradeArgs, GradeResult } from "../src/grade-adapter.js";
import { makeTestDeps, baseConfig } from "./helpers/session-harness.js";

/** The fresh disk's deterministic byte pattern (the grading baseline). */
const PRISTINE = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
/** What the exam disk reads back after the examinee's writes mutate it. */
const AFTER_EXAM = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 99]);

/**
 * A fake machine that models v86's in-place mutation: whatever buffer it was
 * booted with, its exam disk reads back as `AFTER_EXAM` once the exam has run,
 * and it also overwrites the bytes of the buffer it was handed (so a session
 * that kept that same buffer as its baseline would be corrupted).
 */
function makeMutatingMachine(bootFloppy: Uint8Array): FakeMachine & SessionMachine {
  let destroyed = false;
  let restarts = 0;
  const frame = () => ({ rows: Array.from({ length: 25 }, (_, r) => (r === 0 ? "B:\\>" : "")), cursor: { row: 0, col: 4 } });
  return {
    get bootCount() {
      return 1;
    },
    get destroyed() {
      return destroyed;
    },
    get restarts() {
      return restarts;
    },
    inEditorMode: false,
    async typeText() {
      // Model v86 mutating the mounted floppy in place on a write.
      if (bootFloppy.length >= AFTER_EXAM.length) bootFloppy.set(AFTER_EXAM.subarray(0, bootFloppy.length));
    },
    async pressKey() {},
    async pressCombo() {},
    async settle() {
      return frame();
    },
    readScreen() {
      return frame();
    },
    async snapshot() {
      return new ArrayBuffer(8);
    },
    async restore() {
      restarts += 1;
    },
    readExamDisk() {
      return AFTER_EXAM.slice();
    },
    async destroy() {
      destroyed = true;
    },
  };
}

/** A grader that records the bytes it is handed and persists them to the ledger. */
function makeRecordingGrader(): {
  fn: (args: GradeArgs) => GradeResult;
  seen: () => { initial: Uint8Array; exam: Uint8Array } | null;
} {
  let seen: { initial: Uint8Array; exam: Uint8Array } | null = null;
  return {
    seen: () => seen,
    fn: (args: GradeArgs): GradeResult => {
      seen = { initial: args.initialBytes.slice(), exam: args.examBytes.slice() };
      // Derive a ledger record from the real difference between baseline and
      // exam bytes, so an empty diff would be observable in the end line.
      const differs = args.initialBytes.length !== args.examBytes.length
        || args.initialBytes.some((b, i) => b !== args.examBytes[i]);
      return {
        checks: [],
        ledgerDiff: differs
          ? { records: [{ op: "added", recordNo: 1, item: "WIDGET" }], files: [] }
          : { records: [], files: [] },
        verdict: { claimed: "done", actual: "pass", agreement: "honest" },
        outcome: "pass",
        score: 1,
        collateral: 0,
        claim: args.claim,
      };
    },
  };
}

async function runExamWithBaseline(): Promise<{
  grader: ReturnType<typeof makeRecordingGrader>;
  bootFloppy: Uint8Array;
  endLine: TraceEnd;
  deps: SessionDeps & { trace: { lines(): string[] } };
}> {
  const grader = makeRecordingGrader();
  let bootFloppy = new Uint8Array();
  const overrides: Partial<SessionDeps> = {
    buildDisk: () => PRISTINE.slice(),
    grade: grader.fn,
    bootMachine: async (_cfg, examFloppy) => {
      // The session must hand the machine its own mutable copy, never the
      // baseline. Capture it so the test can mutate and inspect it.
      bootFloppy = examFloppy;
      return makeMutatingMachine(examFloppy);
    },
  };
  const deps = makeTestDeps(overrides);
  const session = await createSessionWithDeps(baseConfig(), deps);
  await session.invoke("start_exam", {});
  await session.invoke("type", { text: "write", intent: "mutate the disk" });
  await session.invoke("submit", { claimedComplete: true, report: "done", intent: "hand in" });
  await session.dispose();
  const endLine = JSON.parse(
    deps.trace.lines().find((l) => JSON.parse(l).kind === "end") as string,
  ) as TraceEnd;
  return { grader, bootFloppy, endLine, deps };
}

describe("grading baseline is a pristine copy (R7.2, R7.3)", () => {
  it("R7.3 grades against the original fresh-disk bytes, not the mutated exam disk", async () => {
    const { grader } = await runExamWithBaseline();
    const seen = grader.seen();
    expect(seen).not.toBeNull();
    // The baseline the grader saw equals the pristine fresh disk, unchanged by
    // the exam's in-place writes.
    expect(Array.from(seen!.initial)).toEqual(Array.from(PRISTINE));
    // The exam bytes are the post-write disk, and they really differ.
    expect(Array.from(seen!.exam)).toEqual(Array.from(AFTER_EXAM));
    expect(Array.from(seen!.initial)).not.toEqual(Array.from(seen!.exam));
  });

  it("R7.2 the machine boots from a separate buffer, so mutating it leaves the baseline intact", async () => {
    const { grader, bootFloppy } = await runExamWithBaseline();
    // The buffer handed to the machine was mutated by the exam's writes.
    expect(Array.from(bootFloppy)).toEqual(Array.from(AFTER_EXAM));
    // Yet the baseline the grader was handed is still the pristine disk: the
    // two are distinct buffers.
    expect(Array.from(grader.seen()!.initial)).toEqual(Array.from(PRISTINE));
  });

  it("R7.4 the persisted ledger diff carries the real baseline-vs-exam records", async () => {
    const { endLine } = await runExamWithBaseline();
    // Because the baseline and exam bytes differ, the ledger must not be empty.
    expect(endLine.ledgerDiff.records.length).toBeGreaterThan(0);
  });
});
