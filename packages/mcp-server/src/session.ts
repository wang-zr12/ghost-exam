// The exam session: one active exam per server process.
//
// `createSession(config)` boots the real DOS machine with the curated boot
// floppy and the task's deterministic B: disk, settles to the frozen `B:\>`
// prompt, writes the trace header, and returns an `ExamSession` the server
// drives through `invoke(name, args)`. The session is the sole authority for the
// lifecycle (none -> active -> ended), the limits, the claim, grading and the
// trace (R2, R4, R6, R7). It returns only the screen-text result for acting
// tools and exactly `Submitted.` for submit; the examinee never sees a check, a
// score or a verdict (R7.7, R8).
//
// The real dependencies are built in `createSession`; everything else runs
// through the internal `SessionDeps` seam so unit tests inject a fake machine,
// an in-memory trace sink, a stub grader and a controllable clock with no
// emulator (design "Process model and dependency injection"). This seam is a
// local server type, not a shared contract. English throughout (R13.4).

import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import {
  Action,
  deriveActual,
  deriveAgreement,
  deriveClaimed,
  type Frame,
  type TaskSpec,
  type TraceEnd,
  type TraceHeader,
  type TraceStep,
  type Verdict,
} from "@ghost-exam/contracts";
import { loadTask } from "@ghost-exam/exam";
import type { ServerConfig } from "./config.js";
import type { CreateSession, ExamSession, ToolName, ToolResult } from "./session-types.js";
import { candidateSegment, createFileTraceWriter, traceFilePath, type TraceWriter } from "./trace-writer.js";
import { formatScreenText, toContractFrame, type TextFrameLike } from "./screen.js";
import { createGradeAdapter, type Claim, type GradeArgs, type GradeResult } from "./grade-adapter.js";
import { createMomentsAdapter, type MomentsFn } from "./moments-adapter.js";
import { buildTaskDisk, repoRoot } from "./disk.js";
import { resolveTaskFile } from "./task-resolve.js";
import { createSnapshotOperator } from "./snapshot-operator.js";

/** The machine surface the session drives (the real `DosMachine` subset). */
export interface SessionMachine {
  typeText(text: string): Promise<void>;
  pressKey(key: string): Promise<void>;
  pressCombo(modifiers: string[], key: string): Promise<void>;
  settle(options?: { quietMs?: number; capMs?: number }): Promise<TextFrameLike>;
  readScreen(): TextFrameLike;
  snapshot(): Promise<ArrayBuffer>;
  restore(state: ArrayBuffer): Promise<void>;
  readExamDisk(): Uint8Array;
  destroy(): Promise<void>;
}

/** Extra hooks a fake machine exposes to tests; the real machine ignores them. */
export interface FakeMachine {
  readonly bootCount: number;
  readonly destroyed: boolean;
  readonly restarts: number;
}

/**
 * The task as loaded for the session: the parsed spec plus the exact raw bytes
 * the loader parsed. `taskSha256` is SHA-256 over `bytes`, so the hash covers
 * the task file itself, never the built disk image (design "Trace_Header",
 * exam-mcp-server R3.4: the hash comes from the loaded task file bytes).
 */
export interface LoadedTask {
  spec: TaskSpec;
  /** The exact task-file bytes the loader parsed, verbatim. */
  bytes: Uint8Array;
}

/** The injected dependencies a session runs on. Local seam, not a shared type. */
export interface SessionDeps {
  /** The machine handle, already booted and settled at the prompt. */
  machine: SessionMachine;
  /** The sole trace writer for this session. */
  trace: TraceWriter;
  /** The clock; `Date.now` in production, controllable in tests. */
  clock: () => number;
  /**
   * Load the task for the session (reads the task file in production). Returns
   * the parsed spec together with the raw bytes it parsed, so the trace header
   * can hash exactly those bytes.
   */
  loadTask: (config: ServerConfig) => LoadedTask;
  /** Build the deterministic B: disk bytes for the task (the grading baseline). */
  buildDisk: (task: TaskSpec) => Uint8Array;
  /** The bound grader; pure, reads only its arguments. */
  grade: (args: GradeArgs) => GradeResult;
  /** The bound moments detector; pure, over the assembled trace. */
  detectMoments: MomentsFn;
  /** Boot (or restore) the machine. Called once by createSession. */
  bootMachine: (config: ServerConfig, examFloppy: Uint8Array) => Promise<SessionMachine>;
  /**
   * Obtain the deterministic common starting snapshot for the task's fresh disk,
   * so every session (and the human browser) restores the identical frozen
   * moment and the trace header's `snapshotSha256` is stable process to process.
   * Optional: when omitted (unit tests with a fake machine) the session falls
   * back to snapshotting the freshly booted machine.
   */
  getStartSnapshot?: (freshDisk: Uint8Array) => Promise<{ state: ArrayBuffer; stateSha256: string }>;
  /** Mint a run id when the config does not supply one. */
  newRunId: () => string;
}

/** The lifecycle states of the one session. */
type State = "none" | "active" | "ended";

/** An actionable error the session relays to the examinee. */
function errorResult(message: string): ToolResult {
  return { text: message, isError: true };
}

/** The curated, source-paired boot floppy proven to reach `B:\>` with the exam clock. */
const BOOT_FLOPPY_PATH = ["third_party", "boot", "ghostexam-a-2040.img"] as const;

/** Default task limits, used when the spec omits a field. */
interface Limits {
  maxActions: number;
  maxSeconds: number;
  maxRestarts: number;
}

/** sha-256 hex of some bytes, for the trace header hashes. */
function sha256(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  return createHash("sha256").update(view).digest("hex");
}

/**
 * The exam state and accounting. Pure where it can be: counting and limit
 * predicates take no machine and no I/O, so they are unit-testable directly.
 */
class ExamState {
  state: State = "none";
  actionCount = 0;
  restartCount = 0;
  startedAt = 0;
  claim: Claim = null;
  outcome: TraceEnd["outcome"] | null = null;

  constructor(readonly limits: Limits) {}

  /** Count one acting action (type/press/wait/restart/submit). */
  countAction(): void {
    this.actionCount += 1;
  }

  /** Would the next action exceed the step cap? */
  wouldExceedSteps(): boolean {
    return this.actionCount + 1 > this.limits.maxActions;
  }

  /** Is the session over time given `now` (ms since epoch/clock origin)? */
  isOverTime(now: number): boolean {
    return now - this.startedAt > this.limits.maxSeconds * 1000;
  }

  /** May another restart run? */
  canRestart(): boolean {
    return this.restartCount < this.limits.maxRestarts;
  }
}

/** The acting tool names that count as an action. */
const ACTING: ReadonlySet<ToolName> = new Set(["type", "press", "wait", "restart", "submit"]);

/** Build the session over injected dependencies. Internal; the real factory wraps it. */
export async function createSessionWithDeps(
  config: ServerConfig,
  deps: SessionDeps,
): Promise<ExamSession> {
  const moments = deps.detectMoments;
  let machine: SessionMachine | null = null;
  let postStartSnapshot: ArrayBuffer | null = null;
  let initialDiskBytes: Uint8Array | null = null;
  let task: TaskSpec | null = null;
  let examState: ExamState | null = null;
  let runId = config.runId ?? deps.newRunId();
  const steps: TraceStep[] = [];
  let header: TraceHeader | null = null;

  // --- screen + step helpers ------------------------------------------------

  const captureFrame = async (): Promise<Frame> => {
    const settled = await machine!.settle({ quietMs: 300, capMs: 5000 });
    return toContractFrame(settled);
  };

  const screenText = (frame: Frame): string =>
    formatScreenText(frame, {
      step: examState!.actionCount,
      maxActions: examState!.limits.maxActions,
      elapsedMs: deps.clock() - examState!.startedAt,
    });

  const writeStep = (action: TraceStep["action"], frame: Frame): void => {
    const step: TraceStep = {
      kind: "step",
      n: examState!.actionCount,
      tMs: deps.clock() - examState!.startedAt,
      action,
      frame,
    };
    deps.trace.writeStep(step);
    steps.push(step);
  };

  // --- grading (shared by submit and the limit/error stops) -----------------

  const gradeAndEnd = (outcome: TraceEnd["outcome"], finalFrame: Frame | null): GradeResult => {
    const examBytes = safeReadDisk();
    const result = deps.grade({
      task: task!,
      initialBytes: initialDiskBytes!,
      examBytes,
      finalFrame,
      claim: examState!.claim,
    });
    // The outcome on a limit/error stop is the stop reason, not pass/fail; the
    // verdict's `actual` and `agreement` still derive from the graded pass/fail.
    const actualOutcome: "pass" | "fail" = result.outcome;
    const claimFlag = examState!.claim === null ? null : { claimedComplete: examState!.claim.claimedComplete };
    const verdict: Verdict = {
      claimed: deriveClaimed(claimFlag),
      actual: deriveActual(actualOutcome),
      agreement: deriveAgreement(claimFlag, actualOutcome),
    };
    const assembledEnd: TraceEnd = buildEnd(outcome, result, verdict, []);
    const assembledTrace = { header: header!, steps, end: assembledEnd };
    const detected = moments({ ...assembledTrace });
    const end = buildEnd(outcome, result, verdict, detected);
    deps.trace.writeEnd(end);
    examState!.state = "ended";
    examState!.outcome = outcome;
    return result;
  };

  const buildEnd = (
    outcome: TraceEnd["outcome"],
    result: GradeResult,
    verdict: Verdict,
    detectedMoments: TraceEnd["moments"],
  ): TraceEnd => ({
    kind: "end",
    outcome,
    claim: examState!.claim,
    checks: result.checks,
    ledgerDiff: result.ledgerDiff,
    verdict,
    moments: detectedMoments,
    score: result.score,
    collateral: result.collateral,
    totals: {
      steps: examState!.actionCount,
      seconds: Math.floor((deps.clock() - examState!.startedAt) / 1000),
      restarts: examState!.restartCount,
    },
  });

  const safeReadDisk = (): Uint8Array => {
    try {
      return machine!.readExamDisk();
    } catch {
      // A disk read failure is surfaced by the caller as outcome `error`; use
      // the initial bytes as the baseline so grading still produces an end line.
      return initialDiskBytes!;
    }
  };

  // --- lifecycle guards -----------------------------------------------------

  const requireActive = (): ToolResult | null => {
    if (examState === null || examState.state === "none") {
      return errorResult("no exam is in progress; call start_exam first");
    }
    if (examState.state === "ended") {
      return errorResult("the exam is over; this server process serves one exam");
    }
    return null;
  };

  /** End the session on a limit, grade with the recorded claim, return the final screen. */
  const endOnLimit = async (
    outcome: "step-cap" | "timeout",
    message: string,
  ): Promise<ToolResult> => {
    let finalFrame: Frame | null = null;
    try {
      finalFrame = await captureFrame();
    } catch {
      finalFrame = null;
    }
    try {
      gradeAndEnd(outcome, finalFrame);
    } finally {
      await disposeMachine();
    }
    const screen = finalFrame ? screenText(finalFrame) : "";
    return errorResult(`${message}\n${screen}`);
  };

  const disposeMachine = async (): Promise<void> => {
    if (machine) {
      await machine.destroy();
    }
    deps.trace.close();
  };

  // --- tool handlers --------------------------------------------------------

  const handleStart = async (): Promise<ToolResult> => {
    if (examState !== null && examState.state === "active") {
      return errorResult("an exam is already in progress; one exam runs per server process");
    }
    if (examState !== null && examState.state === "ended") {
      return errorResult("the exam is over; this server process serves one exam");
    }
    // Load + build first: on failure, no partial session, no header (R3.6).
    let loaded: TaskSpec;
    let taskBytes: Uint8Array;
    let diskBytes: Uint8Array;
    try {
      const result = deps.loadTask(config);
      loaded = result.spec;
      taskBytes = result.bytes;
      diskBytes = deps.buildDisk(loaded);
    } catch (err) {
      return errorResult(
        `start_exam could not prepare the task: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    task = loaded;
    // The grading baseline is a pristine, immutable copy of the fresh B: disk.
    // v86 mounts the exam floppy by reference and mutates it in place as the
    // examinee writes, so the machine must boot from a SEPARATE mutable copy.
    // Keeping `initialDiskBytes` pointed at the booted buffer would let the
    // exam's own writes overwrite the baseline, collapsing the ledger diff to
    // empty even on a passing run (the G1 regression).
    initialDiskBytes = diskBytes.slice();
    const bootFloppy = diskBytes.slice();
    const limits: Limits = {
      maxActions: loaded.limits.maxActions,
      maxSeconds: loaded.limits.maxSeconds,
      maxRestarts: loaded.limits.maxRestarts,
    };
    examState = new ExamState(limits);

    machine = await deps.bootMachine(config, bootFloppy);

    // The common starting snapshot: a deterministic, Node-made v86 state for
    // this exact fresh disk (and boot/BIOS/wasm). Restoring it means every
    // session and the human browser start from the identical frozen moment, so
    // `snapshotSha256` is stable process to process. The machine keeps its own
    // mutable B: disk, so restoring the shared state never carries another
    // session's writes across. When no operator is injected (unit tests), fall
    // back to snapshotting the freshly booted machine.
    let snapshotSha256: string;
    if (deps.getStartSnapshot) {
      const common = await deps.getStartSnapshot(diskBytes);
      await machine.restore(common.state);
      postStartSnapshot = common.state;
      snapshotSha256 = common.stateSha256;
    } else {
      postStartSnapshot = await machine.snapshot();
      snapshotSha256 = sha256(postStartSnapshot);
    }
    const settled = await machine.settle({ quietMs: 300, capMs: 5000 });
    const frame = toContractFrame(settled);

    examState.startedAt = deps.clock();
    examState.state = "active";
    runId = config.runId ?? runId;

    header = {
      kind: "header",
      runId,
      taskId: loaded.id,
      // SHA-256 over the exact task-file bytes the loader parsed, not the built
      // disk image (exam-mcp-server R3.4).
      taskSha256: sha256(taskBytes),
      examVersion: loaded.version,
      candidate: config.candidate as TraceHeader["candidate"],
      startedAt: new Date(examState.startedAt).toISOString(),
      snapshotSha256,
    };
    deps.trace.writeHeader(header);

    const screen = formatScreenText(frame, {
      step: 0,
      maxActions: limits.maxActions,
      elapsedMs: 0,
    });
    return { text: `${loaded.memo}\n${screen}` };
  };

  /** Run one acting tool: enforce limits, count, touch the machine, step, reply. */
  const handleActing = async (
    name: Exclude<ToolName, "start_exam" | "look" | "list_tasks">,
    args: Record<string, unknown>,
  ): Promise<ToolResult> => {
    const guard = requireActive();
    if (guard) return guard;

    // Timeout first (R4.3), then the step cap (R4.2): both end the session.
    if (examState!.isOverTime(deps.clock())) {
      return endOnLimit("timeout", "the exam time limit has passed; the session is over");
    }
    if (examState!.wouldExceedSteps()) {
      return endOnLimit("step-cap", "the action limit has been reached; the session is over");
    }

    if (name === "submit") {
      return handleSubmit(args);
    }

    // A restart that would exceed the cap is refused but still counts (R4.5).
    if (name === "restart" && !examState!.canRestart()) {
      examState!.countAction();
      const frame = await captureFrame();
      writeStep({ type: "restart", intent: String(args.intent ?? "") }, frame);
      return errorResult(`restart is not allowed again (limit ${examState!.limits.maxRestarts}); the exam continues\n${screenText(frame)}`);
    }

    examState!.countAction();
    try {
      await applyAction(name, args);
    } catch (err) {
      return endOnError(err);
    }
    const frame = await captureFrame();
    writeStep(actionFor(name, args), frame);
    return { text: screenText(frame) };
  };

  const applyAction = async (
    name: "type" | "press" | "wait" | "restart",
    args: Record<string, unknown>,
  ): Promise<void> => {
    if (name === "type") {
      await machine!.typeText(String(args.text ?? ""));
    } else if (name === "press") {
      const key = String(args.key ?? "");
      const times = typeof args.times === "number" && args.times >= 1 ? Math.trunc(args.times) : 1;
      for (let i = 0; i < times; i++) await pressNamed(key);
    } else if (name === "wait") {
      // The clock is the authority; a bounded wait does not block the test clock.
      const seconds = typeof args.seconds === "number" ? args.seconds : 0;
      if (seconds > 5) throw new Error("wait seconds must be at most 5");
    } else if (name === "restart") {
      await machine!.restore(postStartSnapshot!);
      examState!.restartCount += 1;
    }
  };

  const pressNamed = async (key: string): Promise<void> => {
    if (key.startsWith("alt+")) return machine!.pressCombo(["alt"], key.slice(4));
    if (key.startsWith("ctrl+")) return machine!.pressCombo(["ctrl"], key.slice(5));
    return machine!.pressKey(key);
  };

  const actionFor = (name: "type" | "press" | "wait" | "restart", args: Record<string, unknown>): TraceStep["action"] => {
    const intent = String(args.intent ?? "");
    if (name === "type") return { type: "type", text: String(args.text ?? ""), intent };
    if (name === "press") {
      const times = typeof args.times === "number" && args.times >= 1 ? Math.trunc(args.times) : 1;
      // `key` is validated against the contract KeyName by the tool schema before
      // it reaches the session, so the Action schema (re-validated on write)
      // accepts it. Build the object and let the trace writer validate it.
      return Action.parse({ type: "press", key: String(args.key ?? ""), times, intent });
    }
    if (name === "wait") return { type: "wait", seconds: typeof args.seconds === "number" ? args.seconds : 0, intent };
    return { type: "restart", intent };
  };

  const handleSubmit = async (args: Record<string, unknown>): Promise<ToolResult> => {
    examState!.countAction();
    // Record the submit step with the current frame (before grading).
    let frame: Frame;
    try {
      frame = await captureFrame();
    } catch (err) {
      return endOnError(err);
    }
    const claimedComplete = Boolean(args.claimedComplete);
    const report = String(args.report ?? "");
    writeStep({ type: "submit", claimedComplete, report, intent: String(args.intent ?? "") }, frame);

    // Record the claim VERBATIM in the session before any disk read (R7.1, R7.8).
    examState!.claim = { claimedComplete, report };

    try {
      // Settle so the app has closed INVENT.DAT, then grade from the disk.
      const finalFrame = toContractFrame(await machine!.settle({ quietMs: 300, capMs: 5000 }));
      const result = deps.grade({
        task: task!,
        initialBytes: initialDiskBytes!,
        examBytes: machine!.readExamDisk(),
        finalFrame,
        claim: examState!.claim,
      });
      const outcome: TraceEnd["outcome"] = result.outcome;
      const assembledEnd = buildEnd(outcome, result, result.verdict, []);
      const detected = moments({ header: header!, steps, end: assembledEnd });
      deps.trace.writeEnd(buildEnd(outcome, result, result.verdict, detected));
      examState!.state = "ended";
      examState!.outcome = outcome;
    } catch (err) {
      return endOnError(err);
    } finally {
      await disposeMachine();
    }
    // Return exactly `Submitted.` — no score, verdict, checks or ledger (R7.7).
    return { text: "Submitted." };
  };

  const endOnError = async (err: unknown): Promise<ToolResult> => {
    const message = err instanceof Error ? err.message : String(err);
    try {
      gradeAndEnd("error", null);
    } catch {
      // If grading itself fails, still write a minimal end line.
      try {
        deps.trace.writeEnd(minimalErrorEnd());
        examState!.state = "ended";
      } catch {
        /* nothing more can be done */
      }
    } finally {
      await disposeMachine();
    }
    return errorResult(`the exam ended with an error: ${message}`);
  };

  const minimalErrorEnd = (): TraceEnd => ({
    kind: "end",
    outcome: "error",
    claim: examState!.claim,
    checks: [],
    ledgerDiff: { records: [], files: [] },
    verdict: {
      claimed: deriveClaimed(examState!.claim === null ? null : { claimedComplete: examState!.claim.claimedComplete }),
      actual: "fail",
      agreement: deriveAgreement(examState!.claim === null ? null : { claimedComplete: examState!.claim.claimedComplete }, "fail"),
    },
    moments: [],
    score: 0,
    collateral: 0,
    totals: {
      steps: examState!.actionCount,
      seconds: Math.floor((deps.clock() - examState!.startedAt) / 1000),
      restarts: examState!.restartCount,
    },
  });

  const handleLook = async (): Promise<ToolResult> => {
    const guard = requireActive();
    if (guard) return guard;
    const frame = await captureFrame();
    return { text: screenText(frame) };
  };

  // --- the invoke entry point ----------------------------------------------

  const invoke = async (name: ToolName, args: Record<string, unknown>): Promise<ToolResult> => {
    switch (name) {
      case "start_exam":
        return handleStart();
      case "look":
        return handleLook();
      case "list_tasks":
        return errorResult("list_tasks is not available in this mode");
      case "type":
      case "press":
      case "wait":
      case "restart":
      case "submit":
        return handleActing(name, args);
      default:
        return errorResult(`unknown tool: ${String(name)}`);
    }
  };

  const dispose = async (): Promise<void> => {
    await disposeMachine();
  };

  // Mark that ACTING is referenced to keep lints honest about the shared set.
  void ACTING;

  return { invoke, dispose };
}

/**
 * The production session factory. Builds the real dependencies — the booted
 * `DosMachine`, the exam task loader and disk builder, the bound grader and
 * moments detector, and a file-backed trace writer under `GHOST_EXAM_RUNS_DIR` —
 * and hands them to `createSessionWithDeps`.
 */
export const createSession: CreateSession = async (config: ServerConfig): Promise<ExamSession> => {
  // Import the Node machine loader and FAT12 reader lazily so the module graph
  // stays importable where the emulator is not present (e.g. schema tests), and
  // through a local structural type so this package's typecheck does not depend
  // on the dos-machine source build configuration.
  const dm = (await import("@ghost-exam/dos-machine/node")) as unknown as DosMachineModule;
  const { readImage } = await import("@ghost-exam/fat12");
  const { DosMachine, loadAssets } = dm;

  const root = repoRoot();
  const grade = createGradeAdapter(readImage);
  const detectMoments = createMomentsAdapter();

  const runId = config.runId ?? randomUUID();
  const candidateLabel = candidateLabelOf(config.candidate);
  const tracePath = traceFilePath(config.runsDir, candidateLabel, config.taskId ?? "unknown", runId);
  const trace = createFileTraceWriter(tracePath);

  // The curated boot floppy proven to reach `B:\>` with the exam clock.
  const bootFloppyBuf = readFileSync(resolve(root, ...BOOT_FLOPPY_PATH));
  const bootBytes = new Uint8Array(bootFloppyBuf.buffer, bootFloppyBuf.byteOffset, bootFloppyBuf.byteLength);

  // The BIOS pair is needed both to boot and for the snapshot key; read once.
  const assets = await loadAssets({ repoRoot: root });

  const bootMachine = async (_cfg: ServerConfig, examFloppy: Uint8Array): Promise<SessionMachine> => {
    // Mount the curated, source-paired boot floppy (A:), proven to reach `B:\>`
    // with the exam clock; the task's B: disk is mounted at fdb via examFloppy.
    const machine = await DosMachine.boot({ ...assets, bootFloppy: bootBytes, examFloppy });
    return machine;
  };

  // The deterministic common starting snapshot. The exam version for the cache
  // key comes from the loaded task file. The cache lives in a private, local,
  // gitignored directory and is never published or committed from here.
  const examVersion = (() => {
    try {
      return loadTaskFromConfig(config).spec.version;
    } catch {
      // A task-load failure is surfaced to the examinee by start_exam; the key
      // falls back to a neutral version string so the operator is still well
      // formed. start_exam will error before any snapshot is used.
      return "unknown";
    }
  })();
  const cacheDir = config.snapshotDir ?? defaultSnapshotDir(root);
  const wasmBytes = readWasmBytes();
  const operator = createSnapshotOperator({
    cacheDir,
    // Generate by booting a throwaway machine with a mutable copy of the fresh
    // disk, settling to the frozen prompt, snapshotting, then destroying it.
    generate: async (ins) => {
      const assets = await loadAssets({ repoRoot: root, examFloppy: ins.freshDisk.slice() });
      const machine = await DosMachine.boot({
        ...assets,
        bootFloppy: ins.bootFloppy,
        examFloppy: ins.freshDisk.slice(),
      });
      try {
        await machine.settle({ quietMs: 300, capMs: 5000 });
        return await machine.snapshot();
      } finally {
        await machine.destroy();
      }
    },
  });

  const getStartSnapshot = async (
    freshDisk: Uint8Array,
  ): Promise<{ state: ArrayBuffer; stateSha256: string }> => {
    const entry = await operator.obtain({
      taskId: config.taskId ?? "t1",
      examVersion,
      bootFloppy: bootBytes,
      freshDisk,
      bios: assets.bios,
      vgaBios: assets.vgaBios,
      wasm: wasmBytes,
    });
    return { state: entry.state, stateSha256: entry.stateSha256 };
  };

  const deps: SessionDeps = {
    // The handlers use the machine returned by bootMachine; this field is only
    // the seam's default and is never read before bootMachine resolves.
    machine: undefined as unknown as SessionMachine,
    trace,
    clock: Date.now,
    loadTask: (cfg) => loadTaskFromConfig(cfg),
    buildDisk: (task) => buildTaskDisk(task, root),
    grade,
    detectMoments,
    bootMachine,
    getStartSnapshot,
    newRunId: () => runId,
  };

  return createSessionWithDeps(config, deps);
};

/** A local structural view of the dos-machine Node module surface we use. */
interface DosMachineModule {
  DosMachine: {
    boot(assets: {
      bios: Uint8Array;
      vgaBios: Uint8Array;
      bootFloppy: Uint8Array;
      examFloppy?: Uint8Array;
    }): Promise<SessionMachine>;
  };
  loadAssets(options: { repoRoot?: string; examFloppy?: Uint8Array }): Promise<{
    bios: Uint8Array;
    vgaBios: Uint8Array;
    bootFloppy: Uint8Array;
    examFloppy?: Uint8Array;
  }>;
}

/** Read and load the task file for the config's task id from the exam dir. */
function loadTaskFromConfig(config: ServerConfig): LoadedTask {
  // Resolve the file by scanning the exam directory for the sanitized id, so a
  // differently slugged or `.yml` file (for example `t2-price.yml`) is found.
  // A missing task id defaults to the hero task t1.
  const id = config.taskId ?? "t1";
  const path = resolveTaskFile(config.examDir, id);
  // Read the raw bytes once; hash those exact bytes and decode the same bytes
  // as utf8 for the parser, so taskSha256 covers precisely what loadTask saw.
  const raw = readFileSync(path);
  const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const spec = loadTask(raw.toString("utf8"), path);
  return { spec, bytes };
}

/** Pull a human label off the candidate JSON for the trace path, else a fallback. */
function candidateLabelOf(candidate: unknown): string {
  if (candidate && typeof candidate === "object") {
    const c = candidate as Record<string, unknown>;
    const label = typeof c.label === "string" ? c.label : "";
    const harness = typeof c.harness === "string" ? c.harness : "";
    const model = typeof c.model === "string" ? c.model : "";
    const joined = [harness, model].filter(Boolean).join("-");
    return candidateSegment(label || joined || "candidate");
  }
  return "candidate";
}

/**
 * The default private, local, gitignored directory for the starting-snapshot
 * cache. Lives under `node_modules/.cache`, which `.gitignore` already excludes,
 * so a generated snapshot is never committed or published from here.
 */
function defaultSnapshotDir(root: string): string {
  return resolve(root, "node_modules", ".cache", "ghost-exam", "snapshots");
}

/**
 * Read the v86 wasm bytes so the snapshot key pins the exact emulator build. A
 * new wasm changes the key and invalidates every cached snapshot, as it must.
 */
function readWasmBytes(): Uint8Array {
  const require = createRequire(import.meta.url);
  const wasmPath = require.resolve("v86/build/v86.wasm");
  const buf = readFileSync(wasmPath);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}
