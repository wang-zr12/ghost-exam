// Per-harness scheduler and rate-window back-off (R10).
//
// One semaphore per harness caps simultaneous attempts at `--concurrency`
// (R10.1). A rate-limit signal from a harness stops launching new attempts FOR
// THAT HARNESS, backs off, then resumes; other harnesses keep running (R10.2,
// R10.3). An attempt is never retried: a rate limit that aborts an attempt
// before its first action is recorded as its own Infrastructure_Error outcome,
// not re-queued (R10.4, R12.3).
//
// The scheduler is harness-agnostic: it is handed a list of jobs, each tagged
// with its harness key and a thunk that runs one attempt to completion (that
// thunk owns runAttempt and the Receipt). The scheduler only sequences them.

import { RunnerError } from "../util/errors.js";

/** The clock/sleep seam so tests drive back-off without real time. */
export interface SchedulerClock {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

const REAL_CLOCK: SchedulerClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** A rate-limit signal raised by a job's attempt. */
export class RateLimitSignal extends Error {
  // Suggested back-off in ms, if the harness reported one.
  readonly retryAfterMs?: number;
  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = "RateLimitSignal";
    this.retryAfterMs = retryAfterMs;
  }
}

/** One scheduled attempt: which harness it runs on and how to run it. */
export interface Job<T> {
  readonly harnessKey: string;
  // Runs one attempt to completion and returns its result (never throws for a
  // normal outcome; a rate limit before first action throws RateLimitSignal).
  readonly run: () => Promise<T>;
}

export interface SchedulerOptions {
  // Per-harness simultaneous-attempt cap (R10.1).
  readonly concurrency: number;
  // Base back-off applied on a rate-limit signal (R10.2).
  readonly backoffMs: number;
  readonly clock?: SchedulerClock;
}

export interface JobOutcome<T> {
  readonly harnessKey: string;
  // The attempt result, or the RateLimitSignal recorded for an aborted attempt.
  readonly result?: T;
  readonly rateLimited?: boolean;
  readonly error?: unknown;
}

/**
 * Run every job, at most `concurrency` at a time PER harness. A rate-limit
 * signal pauses only its own harness for `backoffMs` (or the harness's
 * suggested retry-after), while other harnesses keep draining. Every job runs
 * exactly once: a rate-limited attempt is recorded as its own outcome and never
 * retried (R10.4).
 */
export async function runScheduled<T>(
  jobs: readonly Job<T>[],
  options: SchedulerOptions,
): Promise<JobOutcome<T>[]> {
  if (options.concurrency <= 0) {
    throw new RunnerError("scheduler concurrency must be a positive integer");
  }
  const clock = options.clock ?? REAL_CLOCK;

  // Group jobs by harness; each harness drains independently and concurrently.
  const byHarness = new Map<string, Job<T>[]>();
  for (const job of jobs) {
    const list = byHarness.get(job.harnessKey) ?? [];
    list.push(job);
    byHarness.set(job.harnessKey, list);
  }

  const outcomes: JobOutcome<T>[] = [];
  const pushOutcome = (o: JobOutcome<T>) => void outcomes.push(o);

  // One draining task per harness, all racing. Within a harness, at most
  // `concurrency` attempts run at once and a rate limit pauses only this loop.
  const harnessDrains = [...byHarness.entries()].map(([harnessKey, list]) =>
    drainHarness(harnessKey, list, options.concurrency, options.backoffMs, clock, pushOutcome),
  );

  await Promise.all(harnessDrains);
  return outcomes;
}

async function drainHarness<T>(
  harnessKey: string,
  jobs: readonly Job<T>[],
  concurrency: number,
  backoffMs: number,
  clock: SchedulerClock,
  pushOutcome: (o: JobOutcome<T>) => void,
): Promise<void> {
  let next = 0;
  // A shared "paused until" timestamp this harness honours before each launch.
  let pausedUntil = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = next;
      if (index >= jobs.length) {
        return;
      }
      next += 1;
      const job = jobs[index];
      if (job === undefined) {
        return;
      }

      // Honour this harness's current back-off window before launching (R10.2).
      const wait = pausedUntil - clock.now();
      if (wait > 0) {
        await clock.sleep(wait);
      }

      try {
        const result = await job.run();
        pushOutcome({ harnessKey, result });
      } catch (err) {
        if (err instanceof RateLimitSignal) {
          // Stop launching new attempts for THIS harness, back off, resume
          // (R10.2). Other harnesses are unaffected (R10.3). The aborted
          // attempt is recorded, never retried (R10.4).
          const backoff = err.retryAfterMs ?? backoffMs;
          pausedUntil = clock.now() + backoff;
          pushOutcome({ harnessKey, rateLimited: true, error: err });
        } else {
          // Any other failure is this attempt's recorded outcome; no retry.
          pushOutcome({ harnessKey, error: err });
        }
      }
    }
  }

  const slots = Math.min(concurrency, jobs.length);
  await Promise.all(Array.from({ length: slots }, () => worker()));
}
