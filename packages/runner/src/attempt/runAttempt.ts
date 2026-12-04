// One attempt, end to end: isolate -> launch -> capture Raw_Log -> read the
// server-written Trace -> parse the log -> cost -> build + validate the Receipt
// -> write the Receipt next to the Trace -> remove the workspace (R2, R6, R12).
//
// A finally block guarantees a Receipt is written and the Raw_Log preserved for
// every attempt, including errors, timeouts and disqualifications (R5.3, R6.1,
// R12.1). The runner authors no Trace field and never creates, edits or
// rewrites a Trace: it reads the Trace the MCP server wrote at the server-owned
// path and writes only the sibling Receipt (R6.7, R12.1, R20.5).
//
// The MCP server is the sole Trace writer. It is handed the bare runs root via
// GHOST_EXAM_RUNS_DIR and the candidate via GHOST_EXAM_CANDIDATE, and writes the
// Trace at traceFilePath(runsDir, candidateLabel, taskId, runId) =
//   <runsRoot>/<sanitize(candidateLabel)>/<taskId>/<runId>.jsonl
// The runner mirrors that path (serverTrace.ts) so it can read the Trace back
// and place the Receipt as its sibling. It passes the bare runsRoot, not an
// already-nested per-candidate dir.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  decodeTrace,
  type ExitStatusT,
  type PriceTable,
  type ReceiptT,
  type TraceT,
} from "../contracts.js";
import { RunnerError } from "../util/errors.js";
import { auditTools } from "../receipt/toolAudit.js";
import { buildReceipt } from "../receipt/buildReceipt.js";
import { loadExaminePrompt } from "./prompt.js";
import {
  buildServerHandshake,
  type CandidateIdentity,
} from "./serverConfig.js";
import { serverTracePaths, type ServerTracePaths } from "./serverTrace.js";
import {
  createWorkspace,
  removeWorkspace,
  seedConfigFiles,
} from "./workspace.js";
import {
  runWithWallTimer,
  type Clock,
  type SpawnFn,
} from "./walltimer.js";
import type { AttemptContext, Harness } from "../harness/types.js";

export interface RunAttemptInput {
  readonly harness: Harness;
  readonly runId: string;
  readonly taskId: string;
  readonly requestedModel: string;
  readonly candidate: CandidateIdentity;
  // Absolute path to the frozen exam task dir the server loads (exam/v1).
  readonly examDir: string;
  // The bare runs root for this attempt (<runs> for run, <runs>/pilot for
  // pilot). The server nests the candidate + task under it; the runner never
  // pre-nests it.
  readonly runsRoot: string;
  // The runs-raw root for the Raw_Log.
  readonly rawRoot: string;
  readonly priceTable: PriceTable;
  // The base environment used to derive the child env.
  readonly baseEnv?: Readonly<Record<string, string | undefined>>;
  // Wall-clock cap overrides (tests inject a fake clock and a short cap).
  readonly wallMs?: number;
  readonly graceMs?: number;
  readonly clock?: Clock;
  // Spawn seam: tests pass a harmless local child; defaults to real spawn.
  readonly spawn?: SpawnFn;
}

export interface AttemptResult {
  readonly runId: string;
  readonly taskId: string;
  readonly receipt: ReceiptT;
  readonly trace: TraceT | null;
  readonly paths: AttemptPaths;
}

export interface AttemptPaths {
  // The server-owned directory holding the Trace and the sibling Receipt.
  readonly dir: string;
  readonly tracePath: string;
  readonly receiptPath: string;
  readonly rawLogPath: string;
}

export async function runAttempt(
  input: RunAttemptInput,
): Promise<AttemptResult> {
  const prompt = loadExaminePrompt();

  // The Trace path the server owns, derived from the candidate label exactly as
  // the server's traceFilePath does. The runner reads the Trace from here and
  // writes the Receipt beside it.
  const serverPaths: ServerTracePaths = serverTracePaths({
    runsRoot: input.runsRoot,
    candidateLabel: input.candidate.label,
    taskId: input.taskId,
    runId: input.runId,
  });
  const rawLogPath = path.join(
    input.rawRoot,
    path.relative(input.runsRoot, serverPaths.dir),
    `${input.runId}.log`,
  );
  const paths: AttemptPaths = {
    dir: serverPaths.dir,
    tracePath: serverPaths.tracePath,
    receiptPath: serverPaths.receiptPath,
    rawLogPath,
  };

  const handshake = buildServerHandshake({
    taskId: input.taskId,
    runId: input.runId,
    candidate: input.candidate,
    examDir: input.examDir,
    // Hand the server the BARE runs root. It nests
    // <sanitize(label)>/<taskId>/<runId>.jsonl under it itself.
    runsDir: input.runsRoot,
  });

  const ctx: AttemptContext = {
    runId: input.runId,
    taskId: input.taskId,
    requestedModel: input.requestedModel,
    examineePrompt: prompt.text,
    workspaceDir: "", // filled after workspace creation
    server: {
      serverCommand: handshake.command,
      serverArgs: handshake.args,
      env: handshake.env,
    },
    baseEnv: input.baseEnv ?? {},
  };

  const ws = createWorkspace();
  let rawLog = "";
  // The Trace text the runner read from the server-written file. null until the
  // server's file is read (or the fake stand-in produced it offline).
  let traceText: string | null = null;
  let exitStatus: ExitStatusT = "error";
  let wallMs = 0;

  try {
    const liveCtx: AttemptContext = { ...ctx, workspaceDir: ws.dir };
    const launch = input.harness.buildLaunchSpec(liveCtx);
    seedConfigFiles(ws, launch.seedFiles);

    if (input.harness.runOffline) {
      // Offline path (Fake_Harness): drive in-process, no spawn, no network.
      // The fake stands in for the MCP server and hands back the Trace text;
      // the runner writes it to the server-owned path (pilot-only, never a real
      // benchmark result).
      const result = await input.harness.runOffline(liveCtx);
      rawLog = result.rawLog;
      traceText = result.traceText;
      exitStatus = result.exitStatus === 0 ? "ok" : result.exitStatus;
      wallMs = result.wallMs;
    } else {
      // Real harness: spawn it under the wall-clock cap, capturing its output
      // as the Raw_Log. The ghost-exam MCP server (launched by the harness from
      // its seeded config) writes the Trace to the server-owned path. The
      // runner never authors the Trace; it reads the file the server wrote.
      const run = await runWithWallTimer({
        launch,
        wallMs: input.wallMs,
        graceMs: input.graceMs,
        clock: input.clock,
        spawn: input.spawn,
      });
      // The Raw_Log is the child's stdout plus any stderr, both preserved.
      rawLog =
        run.stderr.length > 0
          ? `${run.stdout}\n--- stderr ---\n${run.stderr}`
          : run.stdout;
      exitStatus = run.exitStatus;
      wallMs = run.wallMs;
      // Read only the actual server-written Trace with the matching runId.
      traceText = readServerTrace(serverPaths.tracePath);
    }
  } finally {
    // Always preserve the Raw_Log, even on failure or a kill (R5.3).
    persistRawLog(paths.rawLogPath, rawLog);
    removeWorkspace(ws);
  }

  // Decode the Trace the server wrote (or the fake stand-in produced). The
  // runner validates it but never edits or rewrites it. An unreadable or
  // invalid Trace is absence of evidence, not a reason to drop the attempt:
  // the Receipt is still written so the attempt is recorded (R6.1, R12.1). The
  // runner never fabricates a Trace.
  let trace: TraceT | null = null;
  if (traceText !== null) {
    try {
      trace = decodeTrace(traceText);
      if (input.harness.runOffline) {
        // The fake stand-in server: write its Trace to the server-owned path
        // once, and never over an existing file (runs/ is append-only).
        writeOfflineTrace(serverPaths.tracePath, traceText);
      }
    } catch {
      // The server-written Trace could not be decoded. Leave `trace` null; the
      // attempt is still recorded via the Receipt below.
      trace = null;
    }
  }

  const parsed = input.harness.parseLog(rawLog);
  const toolAudit = auditTools({
    calls: parsed.toolCalls,
    parsed: parsed.parsed,
  });

  // A pre-action infrastructure failure (an expired login, a rate limit, a
  // crash before the examinee's first tool call) is recorded with outcome
  // `error` and excluded from rates (R12.2). The parser surfaces it from the
  // log alone; the runner classifies the exit as `error` rather than leaving a
  // raw numeric exit code that reads like an ordinary non-zero exit. The raw
  // exit remains preserved in the Raw_Log.
  const exitStatusForReceipt: ExitStatusT =
    parsed.infrastructureError != null ? "error" : exitStatus;

  const receipt = buildReceipt({
    harness: input.harness.name,
    harnessVersion: input.harness.version,
    reportedModel: parsed.reportedModel,
    requestedModel: input.requestedModel,
    exitStatus: exitStatusForReceipt,
    wallMs,
    tokens: parsed.tokens,
    toolAudit,
    priceTable: input.priceTable,
    credits: parsed.credits ?? null,
    accounting: parsed.accounting ?? null,
  });

  // Write the Receipt as the Trace's sibling. Even when no Trace was produced
  // (the server never wrote one) or the Trace was unreadable, a Receipt is
  // still written so every attempt is recorded (R6.1, R12.1). An existing
  // Receipt is never overwritten: runs/ is append-only.
  writeReceiptFile(paths.receiptPath, receipt);

  return { runId: input.runId, taskId: input.taskId, receipt, trace, paths };
}

// Read the actual server-written Trace at the server-owned path. Absence of the
// file is absence of evidence: the runner refuses to invent a Trace and reports
// it, so the attempt is still recorded (via the Receipt) rather than silently
// treated as clean (R6.7, R12.1).
function readServerTrace(tracePath: string): string | null {
  if (!existsSync(tracePath)) {
    return null;
  }
  return readFileSync(tracePath, "utf8");
}

function persistRawLog(rawLogPath: string, rawLog: string): void {
  mkdirSync(path.dirname(rawLogPath), { recursive: true });
  writeFileSync(rawLogPath, rawLog, "utf8");
}

// Write the Trace produced by the offline fake stand-in server. Only reached on
// the fake (pilot) path; the real server writes its own file and the runner
// never rewrites it. runs/ is append-only and the run id is content-free and
// unique, so this path never collides with a committed Trace (R20.5). An
// existing file is never overwritten.
function writeOfflineTrace(tracePath: string, traceText: string): void {
  if (existsSync(tracePath)) {
    return;
  }
  mkdirSync(path.dirname(tracePath), { recursive: true });
  // `wx` fails if the file appeared between the check and the write, so a
  // concurrent writer's file is never clobbered.
  try {
    writeFileSync(tracePath, traceText, { encoding: "utf8", flag: "wx" });
  } catch (err) {
    if (isFileExistsError(err)) {
      return;
    }
    throw err;
  }
}

function writeReceiptFile(receiptPath: string, receipt: ReceiptT): void {
  mkdirSync(path.dirname(receiptPath), { recursive: true });
  const body = JSON.stringify(receipt, null, 2) + "\n";
  // Never overwrite an existing Receipt: runs/ is append-only and each run id
  // is unique, so a Receipt that already exists belongs to a recorded attempt.
  try {
    writeFileSync(receiptPath, body, { encoding: "utf8", flag: "wx" });
  } catch (err) {
    if (isFileExistsError(err)) {
      return;
    }
    throw err;
  }
}

function isFileExistsError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "EEXIST"
  );
}
