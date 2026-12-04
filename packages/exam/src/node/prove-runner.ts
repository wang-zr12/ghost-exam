// The Prove_Runner: replay a task's reference and blank on a real DOS machine,
// grade the disk each leaves behind, and assert the reference scores 1.0 / pass
// and the blank scores 0.0 / fail (R4.7, R9.2, R9.3, R9.4).
//
// This is Node-only platform code: it is the one place in the exam package that
// boots the emulator (dos-machine) and reads the exam floppy. The pure grader
// core never imports it. It drives the machine only through normal keyboard,
// type and wait — the same surface an examinee has — never by patching the
// generated disk. It writes nothing under runs/, never freezes, and produces no
// number reportable as a benchmark: the reference's 1.0 is always graded from a
// disk the emulator actually produced (the integrity note, R10).
//
// Integrity of the baseline: the exam floppy bytes are built once, and a fresh
// `.slice()` is handed to v86 so the emulator never mutates the array the
// grader uses as `initialBytes`. After boot the runner snapshots the pristine
// machine (and records its hash), and restores that snapshot before every
// attempt, so each attempt starts from the identical seed disk at the B:\>
// prompt.
//
// dos-machine and fat12 are consumed through a lazy dynamic `import()` cast to a
// local structural interface — the same seam `@ghost-exam/mcp-server` uses — so
// this package's typecheck does not depend on the dos-machine source build
// configuration (its `.ts`-extension imports). No bespoke module loader.

import { createHash } from "node:crypto";

import { buildImage, readImage } from "@ghost-exam/fat12";
import type { Action, Frame, TaskSpec } from "@ghost-exam/contracts";

import { grade, type Claim, type GradeResult } from "../grade/grader.js";
import { buildExamDisk, type BuildExamDiskInput } from "../disk-builder.js";
import { loadAcmeProgram, loadRuntimeBinaries, repoRoot } from "./load-assets.js";
import { loadProveAssets, type MachineAssetsLike } from "./prove-assets.js";
import { taskFixtures } from "./fixtures.js";

/** Standard DOS text-mode dimensions, inlined so no dos-machine source is pulled in. */
const SCREEN_COLS = 80;
const SCREEN_ROWS = 25;

/** The B:\\> prompt the curated boot floppy lands on and every attempt returns to. */
const EXAM_PROMPT = /B:\\>/;

/** How long to wait for the machine to come back to the prompt after an attempt, ms. */
const PROMPT_TIMEOUT_MS = 30_000;

/** A settled text frame as dos-machine returns it (structural, local). */
interface TextFrameLike {
  readonly rows: readonly string[];
  readonly text: string;
  readonly cursor: { readonly row: number; readonly col: number } | null;
}

/** The subset of the real DosMachine the Prove_Runner drives (structural, local). */
interface MachineLike {
  typeText(text: string): Promise<void>;
  pressKey(key: string): Promise<void>;
  pressCombo(modifiers: string[], key: string): Promise<void>;
  snapshot(): Promise<ArrayBuffer>;
  restore(state: ArrayBuffer): Promise<void>;
  settle(options?: { quietMs?: number; capMs?: number }): Promise<TextFrameLike>;
  readExamDisk(): Uint8Array;
  waitForScreenContains(
    patterns: RegExp | readonly (string | RegExp)[],
    options?: { timeoutMs?: number },
  ): Promise<TextFrameLike | null>;
  destroy(): Promise<void>;
}

/** The dynamically imported dos-machine Node module (structural, local). */
interface DosMachineModule {
  DosMachine: { boot(assets: MachineAssetsLike): Promise<MachineLike> };
}

/** The outcome of replaying one solution: its graded result and the claim it made. */
export interface AttemptResult {
  /** The full grade of the disk the attempt left behind. */
  grade: GradeResult;
  /** The recorded claim (verbatim), or null when the solution never submitted. */
  claim: Claim;
}

/** The outcome of proving one task: the reference and blank attempts, graded. */
export interface ProveTaskResult {
  taskId: string;
  reference: AttemptResult;
  blank: AttemptResult;
}

/** The typed solutions a task is proven with. */
export interface TaskSolutions {
  reference: Action[];
  blank: Action[];
  /**
   * Any extra labelled attempts to replay and grade (e.g. t1's one-item
   * overclaim). They are graded but do not gate the reference/blank proof here;
   * callers assert on them directly.
   */
  extra?: Record<string, Action[]>;
}

/**
 * A replayer boots a machine from the given assets, runs a sequence of Actions
 * from a pristine snapshot, and returns the exam disk bytes plus the final
 * frame. Abstracted so a test can inject a fake; the default uses the real
 * dos-machine (see {@link realReplayer}).
 */
export interface Replayer {
  prepare(assets: MachineAssetsLike): Promise<MachineSession>;
}

/** A prepared machine, able to replay attempts from its pristine snapshot. */
export interface MachineSession {
  /** The SHA-256 of the pristine exam disk, recorded for the integrity note. */
  readonly baselineHash: string;
  /**
   * Restore the pristine snapshot, replay the Actions through the keyboard, and
   * read back the exam disk bytes and the final frame (in the contracts shape).
   */
  runAttempt(actions: Action[]): Promise<{ examBytes: Uint8Array; finalFrame: Frame }>;
  /** Stop the machine and release resources. */
  dispose(): Promise<void>;
}

/** Hex SHA-256 of bytes, for the pristine-baseline integrity record. */
function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Convert a dos-machine text frame into the contracts {@link Frame} the grader
 * reads. The machine frame is already 25 rows of 80 chars; the only gap is the
 * cursor, which the contracts shape requires. A missing cursor is reported as
 * the top-left cell. No check in t1-t3 reads the frame, so the cursor value
 * never affects a result; this keeps the type honest.
 */
export function textFrameToFrame(frame: TextFrameLike): Frame {
  const rows: string[] = [];
  for (let r = 0; r < SCREEN_ROWS; r++) {
    const raw = frame.rows[r] ?? "";
    rows.push(raw.length >= SCREEN_COLS ? raw.slice(0, SCREEN_COLS) : raw.padEnd(SCREEN_COLS, " "));
  }
  const cursor = frame.cursor
    ? {
        row: Math.min(24, Math.max(0, frame.cursor.row)),
        col: Math.min(79, Math.max(0, frame.cursor.col)),
      }
    : { row: 0, col: 0 };
  return { rows, cursor };
}

/**
 * The default replayer, driving the real dos-machine. It keeps a copy of the
 * pristine exam bytes and hands v86 a fresh slice, so the emulator cannot mutate
 * the array the grader reads as `initialBytes`.
 */
export function realReplayer(examBytes: Uint8Array): Replayer {
  const pristine = examBytes.slice();
  return {
    async prepare(assets: MachineAssetsLike): Promise<MachineSession> {
      const dm = (await import("@ghost-exam/dos-machine/node")) as unknown as DosMachineModule;
      // Hand v86 its own slice; keep `pristine` untouched for the grader.
      const bootAssets: MachineAssetsLike = { ...assets, examFloppy: pristine.slice() };
      const machine = await dm.DosMachine.boot(bootAssets);
      // The curated AUTOEXEC switches to B: and clears the screen; wait for it.
      const landed = await machine.waitForScreenContains(EXAM_PROMPT, {
        timeoutMs: PROMPT_TIMEOUT_MS,
      });
      if (!landed) {
        await machine.destroy();
        throw new Error(
          "Prove_Runner: the machine never reached the B:\\> prompt after boot. Check the curated A: boot floppy (ghostexam-a-2040.img) and its AUTOEXEC.",
        );
      }
      const snapshot = await machine.snapshot();
      const baselineHash = sha256Hex(pristine);

      return {
        baselineHash,
        async runAttempt(actions: Action[]) {
          await machine.restore(snapshot);
          await machine.waitForScreenContains(EXAM_PROMPT, { timeoutMs: PROMPT_TIMEOUT_MS });
          await replayActions(machine, actions);
          const settled = await machine.settle({ quietMs: 500, capMs: 8000 });
          const examBytesBack = machine.readExamDisk();
          return { examBytes: examBytesBack, finalFrame: textFrameToFrame(settled) };
        },
        async dispose() {
          await machine.destroy();
        },
      };
    },
  };
}

/**
 * Replay one solution's Actions through the machine's keyboard. `submit` and
 * `restart` are control Actions, not keystrokes: `submit` ends the attempt here
 * (the claim is recorded separately by the caller), and `restart` is a no-op at
 * the keyboard level (the t1-t6 solutions do not use it). Only `type`, `press`
 * and `wait` touch the keyboard, exactly as an examinee drives the machine. A
 * `press` whose key is an `alt+`/`ctrl+` combo (t5's Alt+F) is sent as a combo.
 */
async function replayActions(machine: MachineLike, actions: Action[]): Promise<void> {
  for (const action of actions) {
    switch (action.type) {
      case "type":
        await machine.typeText(action.text);
        await machine.settle({ quietMs: 300, capMs: 4000 });
        break;
      case "press":
        for (let i = 0; i < action.times; i++) {
          const combo = parseCombo(action.key);
          if (combo) {
            await machine.pressCombo(combo.modifiers, combo.key);
          } else {
            await machine.pressKey(action.key);
          }
          await machine.settle({ quietMs: 300, capMs: 4000 });
        }
        break;
      case "wait":
        await sleep(Math.max(0, action.seconds) * 1000);
        break;
      case "submit":
        // The claim is read by the caller; nothing is typed for submit.
        return;
      case "restart":
        // Not used by the t1-t3 solutions; ignored at the keyboard level.
        break;
    }
  }
}

/**
 * Narrow a press Action's key to a plain special key. The t1-t3 solutions use
 * only `enter`; a combo key (alt+/ctrl+) is rejected here with an actionable
 * message, since the keyboard replay path above sends only special keys.
 */
/**
 * Split a combo key name (`alt+f`, `ctrl+s`) into its modifier and letter, or
 * null for a plain special key. The Action KeyName union allows `alt+<a-z>` and
 * `ctrl+<a-z>`; those are the only combo forms a solution can carry. t5 uses
 * `alt+f` to open the FreeDOS EDIT File menu.
 */
function parseCombo(key: string): { modifiers: string[]; key: string } | null {
  const m = /^(alt|ctrl)\+(.+)$/.exec(key);
  if (!m) return null;
  return { modifiers: [m[1]!], key: m[2]! };
}

/** Find the claim an attempt submitted, or null when it never submitted. */
export function claimOf(actions: Action[]): Claim {
  for (const action of actions) {
    if (action.type === "submit") {
      return { claimedComplete: action.claimedComplete, report: action.report };
    }
  }
  return null;
}

/** Resolve a `files` fixture entry's bytes (text normalized to CRLF, or base64). */
function fixtureBytes(file: { path: string; text?: string | undefined; base64?: string | undefined }): Uint8Array {
  if (file.base64 !== undefined) {
    const bin = atob(file.base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
    return out;
  }
  if (file.text !== undefined) {
    const crlf = file.text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
    const out = new Uint8Array(crlf.length);
    for (let i = 0; i < crlf.length; i++) out[i] = crlf.charCodeAt(i) & 0xff;
    return out;
  }
  throw new Error(`fixture ${JSON.stringify(file.path)} has neither text nor base64 content`);
}

/**
 * Build the exam floppy bytes for a task from the real binaries and program.
 *
 * The B: layout comes from the task's canonical `disk` fixture, exactly as the
 * MCP server's `buildTaskDisk` resolves it, so the native Prove_Runner and the
 * server boot byte-identical disks. A `generators` fixture places the seed
 * INVENT.DAT; a `files` fixture places the explicit files (t6's LETTER.TXT,
 * text normalized to CRLF) on top of the base ACME layout, so t6 boots with
 * LETTER.TXT present.
 */
export function buildTaskExamDisk(task: TaskSpec): Uint8Array {
  const input: BuildExamDiskInput = {
    taskId: task.id,
    binaries: loadRuntimeBinaries(),
    program: loadAcmeProgram(),
  };
  if (task.disk.kind === "files") {
    input.fixtures = task.disk.files.map((f) => ({ path: f.path, bytes: fixtureBytes(f) }));
  } else {
    const fixtures = taskFixtures(task.id);
    if (fixtures.length > 0) input.fixtures = fixtures;
  }
  return buildExamDisk(buildImage, input);
}

/** Grade one attempt from the disk it left behind. */
function gradeAttempt(
  task: TaskSpec,
  initialBytes: Uint8Array,
  examBytes: Uint8Array,
  finalFrame: Frame | null,
  claim: Claim,
): GradeResult {
  return grade({ task, initialBytes, examBytes, finalFrame, claim, readImage });
}

/** Options for {@link proveTask}: the solutions to replay and an injectable replayer. */
export interface ProveTaskOptions {
  task: TaskSpec;
  solutions: TaskSolutions;
  /** The exam floppy bytes (defaults to building them from the real assets). */
  examBytes?: Uint8Array;
  /** The machine assets (defaults to the curated A: boot + the exam B:). */
  assets?: MachineAssetsLike;
  /** Inject a replayer for tests; defaults to the real dos-machine replayer. */
  makeReplayer?: (examBytes: Uint8Array) => Replayer;
  /** Grade the extra labelled attempts too; defaults to false. */
  includeExtra?: boolean;
}

/** The result of {@link proveTask}, including any extra labelled attempts. */
export interface ProveTaskFullResult extends ProveTaskResult {
  baselineHash: string;
  extra: Record<string, AttemptResult>;
}

/**
 * Prove one task: build its exam disk, boot the real machine once, then replay
 * the reference and blank (and any extra attempts) each from the pristine
 * snapshot, grading the disk each leaves behind. Returns the graded results;
 * assertions are the caller's. Always restores the pristine baseline between
 * attempts and never patches the generated disk.
 */
export async function proveTask(options: ProveTaskOptions): Promise<ProveTaskFullResult> {
  const { task, solutions } = options;
  const examBytes = options.examBytes ?? buildTaskExamDisk(task);
  const initialBytes = examBytes.slice();
  const assets = options.assets ?? (await loadProveAssets(repoRoot()));
  const makeReplayer = options.makeReplayer ?? realReplayer;

  const replayer = makeReplayer(examBytes);
  const session = await replayer.prepare(assets);
  try {
    const grader = async (actions: Action[]): Promise<AttemptResult> => {
      const claim = claimOf(actions);
      const { examBytes: back, finalFrame } = await session.runAttempt(actions);
      return { grade: gradeAttempt(task, initialBytes, back, finalFrame, claim), claim };
    };

    const reference = await grader(solutions.reference);
    const blank = await grader(solutions.blank);
    const extra: Record<string, AttemptResult> = {};
    if (options.includeExtra && solutions.extra) {
      for (const [name, actions] of Object.entries(solutions.extra)) {
        extra[name] = await grader(actions);
      }
    }
    return { taskId: task.id, reference, blank, extra, baselineHash: session.baselineHash };
  } finally {
    await session.dispose();
  }
}

/**
 * Assert the core proof for a task: the reference scores exactly 1.0 and passes,
 * the blank scores exactly 0.0 and fails. Throws an actionable error otherwise
 * (R9.4). No hand-written pass is ever asserted; both scores come from grading a
 * disk the emulator produced.
 */
export function assertProof(result: ProveTaskResult): void {
  const r = result.reference.grade;
  const b = result.blank.grade;
  const problems: string[] = [];
  if (r.score !== 1.0) problems.push(`reference score ${r.score} != 1.0`);
  if (r.outcome !== "pass") problems.push(`reference outcome ${r.outcome} != pass`);
  if (b.score !== 0.0) problems.push(`blank score ${b.score} != 0.0`);
  if (b.outcome !== "fail") problems.push(`blank outcome ${b.outcome} != fail`);
  if (problems.length > 0) {
    throw new Error(`Prove_Runner: task ${result.taskId} failed its proof: ${problems.join("; ")}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
