// Wall-clock hard kill (R5.1).
//
// Every real harness attempt is spawned as its own process group and armed with
// a wall-clock timer. On expiry the runner sends SIGTERM to the whole group,
// then SIGKILL after a short grace if the group has not exited. The `timeout`
// outcome itself is authored by the MCP server when its stdio connection drops,
// never by the runner (R5.2); the runner only kills the process and records the
// exit status word `timeout`/`killed`. runAttempt's finally block still flushes
// the Raw_Log and writes the Receipt even when the child was killed (R5.3).
//
// This module owns the spawn + kill + output-capture mechanics so runAttempt
// stays a straight-line pipeline. The clock and the spawn function are
// injectable so tests drive the timer with a fake clock and a harmless local
// child, never a real harness CLI.

import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import type { ExitStatusT } from "../contracts.js";
import type { LaunchSpec } from "../harness/types.js";

// The default wall-clock cap: 11 minutes (R5.1).
export const DEFAULT_WALL_MS = 11 * 60 * 1000;

// The grace between SIGTERM and SIGKILL. Short, so a stuck group is reaped
// promptly without blocking the batch.
export const DEFAULT_GRACE_MS = 5 * 1000;

// A minimal clock so tests can drive the timer deterministically. setTimer
// returns a token clearTimer cancels; now() is used only for wall-time
// measurement.
export interface Clock {
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(token: unknown): void;
  now(): number;
}

export const realClock: Clock = {
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (token) => clearTimeout(token as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

// The spawn seam. Defaults to node:child_process spawn; tests pass a stub that
// launches a harmless local child or simulates one.
export type SpawnFn = (
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env: Readonly<Record<string, string>>;
    readonly detached: boolean;
    readonly stdinText?: string;
  },
) => ChildProcess;

const defaultSpawn: SpawnFn = (command, args, options) => {
  const child = nodeSpawn(command, [...args], {
    cwd: options.cwd,
    env: { ...options.env },
    // A new process group (detached) so a kill reaches the whole harness tree,
    // including the MCP server child and any sub-processes it started.
    detached: options.detached,
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (options.stdinText !== undefined && child.stdin) {
    child.stdin.write(options.stdinText);
  }
  if (child.stdin) {
    child.stdin.end();
  }
  return child;
};

export interface RunWithWallTimerInput {
  readonly launch: LaunchSpec;
  readonly wallMs?: number;
  readonly graceMs?: number;
  readonly clock?: Clock;
  readonly spawn?: SpawnFn;
}

export interface RunWithWallTimerResult {
  // Combined stdout+stderr captured as the Raw_Log, in arrival order per stream.
  readonly stdout: string;
  readonly stderr: string;
  // The exit status word: "ok" for code 0, the numeric code otherwise, or
  // "timeout"/"killed" when the wall timer fired. The server authors the Trace
  // outcome separately (R5.2).
  readonly exitStatus: ExitStatusT;
  // Whether the wall timer fired for this attempt.
  readonly timedOut: boolean;
  // Wall time measured by the clock, in milliseconds.
  readonly wallMs: number;
}

// Spawn the launch spec, capture its output, and enforce the wall-clock cap.
// Resolves when the child exits (or is reaped after the kill). Never rejects
// for a child failure: the status is reported so the finally path in runAttempt
// still writes the Receipt (R5.3).
export function runWithWallTimer(
  input: RunWithWallTimerInput,
): Promise<RunWithWallTimerResult> {
  const clock = input.clock ?? realClock;
  const spawnFn = input.spawn ?? defaultSpawn;
  const wallMs = input.wallMs ?? DEFAULT_WALL_MS;
  const graceMs = input.graceMs ?? DEFAULT_GRACE_MS;

  return new Promise<RunWithWallTimerResult>((resolve) => {
    const started = clock.now();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const child = spawnFn(input.launch.command, input.launch.args, {
      cwd: input.launch.cwd,
      env: input.launch.env,
      detached: true,
      stdinText:
        input.launch.stdin === "prompt" ? input.launch.stdinText : undefined,
    });

    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    let killTimer: unknown = null;

    const wallTimer = clock.setTimer(() => {
      timedOut = true;
      // SIGTERM to the whole group, then SIGKILL after the grace.
      killGroup(child, "SIGTERM");
      killTimer = clock.setTimer(() => {
        killGroup(child, "SIGKILL");
      }, graceMs);
    }, wallMs);

    const finish = (status: ExitStatusT): void => {
      if (settled) return;
      settled = true;
      clock.clearTimer(wallTimer);
      if (killTimer !== null) clock.clearTimer(killTimer);
      resolve({
        stdout,
        stderr,
        exitStatus: status,
        timedOut,
        wallMs: clock.now() - started,
      });
    };

    child.on("error", () => {
      // Spawn failed (e.g. command not found). Report an error status; the
      // runner's finally still records the attempt.
      finish("error");
    });

    child.on("exit", (code: number | null, signal: string | null) => {
      if (timedOut) {
        finish(signal === "SIGKILL" ? "killed" : "timeout");
        return;
      }
      if (signal !== null) {
        finish("killed");
        return;
      }
      finish(code === 0 ? "ok" : (code ?? 1));
    });
  });
}

// Send a signal to the child's process group when it was spawned detached, else
// to the child directly. A negative pid targets the group on POSIX; the guard
// swallows ESRCH when the group is already gone.
function killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  const pid = child.pid;
  if (pid === undefined) return;
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Already exited; nothing to kill.
    }
  }
}
