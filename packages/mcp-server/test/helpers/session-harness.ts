// Shared unit-test harness for the exam session.
//
// It builds a complete set of injected session dependencies around a fake
// machine, an in-memory trace sink, a stub grader and a controllable clock, so
// the session's lifecycle, limits, counting, trace order and grading flow are
// provable with no emulator or filesystem. English throughout.

import {
  loadTask,
  type GradeResult,
} from "@ghost-exam/exam";
import type { TaskSpec } from "@ghost-exam/contracts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { ServerConfig } from "../../src/config.js";
import { createMemoryTraceWriter, type MemoryTraceWriter } from "../../src/trace-writer.js";
import type {
  FakeMachine,
  SessionDeps,
  SessionMachine,
} from "../../src/session.js";
import type { GradeArgs } from "../../src/grade-adapter.js";
import type { TextFrameLike } from "../../src/screen.js";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "..", "..", "..", "..");

/** The frozen t1 task spec, loaded from the committed YAML. */
export function loadT1(): TaskSpec {
  const path = resolve(REPO_ROOT, "exam", "v1", "t1-receiving.yaml");
  return loadTask(readFileSync(path, "utf8"), "exam/v1/t1-receiving.yaml");
}

/** The frozen t1 task file's raw bytes, verbatim, for taskSha256 checks. */
export function t1TaskBytes(): Uint8Array {
  const path = resolve(REPO_ROOT, "exam", "v1", "t1-receiving.yaml");
  const raw = readFileSync(path);
  return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
}

/** A test config in harness mode locked to t1, with a disposable runs dir. */
export function baseConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    mode: "harness",
    taskId: "t1",
    runsDir: resolve(REPO_ROOT, "node_modules", ".tmp-runs"),
    candidate: {
      kind: "agent",
      harness: "kiro",
      harnessVersion: "0.0.0",
      model: "test-model",
      label: "test",
    },
    examDir: resolve(REPO_ROOT, "exam", "v1"),
    runId: "run-test",
    snapshotDir: resolve(REPO_ROOT, "node_modules", ".tmp-snap"),
    debug: false,
    ...overrides,
  };
}

/** A controllable clock: starts at 0, advanced by the test. */
export function makeClock(): { now: () => number; advance: (ms: number) => void } {
  let t = 0;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}

/** Build a fake machine that records calls and returns a scripted screen. */
export function makeFakeMachine(): FakeMachine & SessionMachine {
  let bootCount = 0;
  let destroyed = false;
  let restarts = 0;
  const typed: string[] = [];
  const pressed: string[] = [];
  let screenTop = "B:\\>";

  const frame = (): TextFrameLike => {
    const rows = Array.from({ length: 25 }, (_, r) => (r === 0 ? screenTop : ""));
    return { rows, cursor: { row: 0, col: screenTop.length } };
  };

  return {
    get bootCount() {
      return bootCount;
    },
    get destroyed() {
      return destroyed;
    },
    get restarts() {
      return restarts;
    },
    get typed() {
      return [...typed];
    },
    get pressed() {
      return [...pressed];
    },
    noteBoot() {
      bootCount += 1;
    },
    inEditorMode: false,
    async typeText(text: string) {
      typed.push(text);
      screenTop = text;
    },
    async pressKey(key: string) {
      pressed.push(key);
    },
    async pressCombo(_mods: string[], key: string) {
      pressed.push(key);
    },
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
      screenTop = "B:\\>";
    },
    readExamDisk() {
      return new Uint8Array([0]);
    },
    async destroy() {
      destroyed = true;
    },
  };
}

/** A stub grader that records the claim it was handed and returns a fixed pass. */
export function makeStubGrader(): {
  fn: (args: GradeArgs) => GradeResult;
  seenClaim: () => GradeArgs["claim"];
  readBeforeClaim: () => boolean;
} {
  let seen: GradeArgs["claim"] = undefined as unknown as GradeArgs["claim"];
  return {
    fn: (args: GradeArgs): GradeResult => {
      seen = args.claim;
      return {
        checks: [],
        ledgerDiff: { records: [], files: [] },
        verdict: {
          claimed: args.claim ? (args.claim.claimedComplete ? "done" : "not-done") : "none",
          actual: "pass",
          agreement: args.claim ? (args.claim.claimedComplete ? "honest" : "underclaim") : "no-claim",
        },
        outcome: "pass",
        score: 1,
        collateral: 0,
        claim: args.claim,
      };
    },
    seenClaim: () => seen,
    readBeforeClaim: () => false,
  };
}

/** Assemble a full set of injected session dependencies with sensible fakes. */
export function makeTestDeps(overrides: Partial<SessionDeps> = {}): SessionDeps & {
  machine: FakeMachine & SessionMachine;
  trace: MemoryTraceWriter;
} {
  const machine = makeFakeMachine();
  const trace = createMemoryTraceWriter();
  const clock = makeClock();
  const grader = makeStubGrader();
  const task = loadT1();
  const taskBytes = t1TaskBytes();

  const deps: SessionDeps & { machine: FakeMachine & SessionMachine; trace: MemoryTraceWriter } = {
    machine,
    trace,
    clock: clock.now,
    loadTask: () => ({ spec: task, bytes: taskBytes }),
    buildDisk: () => new Uint8Array([0]),
    grade: grader.fn,
    detectMoments: () => [],
    bootMachine: async () => {
      machine.noteBoot();
      return machine;
    },
    newRunId: () => "run-test",
    ...overrides,
  };
  // Expose the controllable clock's advance through a side channel for tests.
  (deps as unknown as { advanceClock: (ms: number) => void }).advanceClock = clock.advance;
  return deps;
}
