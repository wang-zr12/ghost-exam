// Task 3.2: per-harness scheduler and rate-window back-off (R10).

import { describe, expect, it } from "vitest";
import {
  runScheduled,
  RateLimitSignal,
  type Job,
  type SchedulerClock,
} from "../src/batch/scheduler.js";

// A virtual clock: sleep resolves immediately but advances a logical time, so
// back-off ordering is deterministic without wall time.
function virtualClock(): SchedulerClock {
  let t = 0;
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
    },
  };
}

// A controllable gate to count concurrent in-flight runs.
function concurrencyProbe() {
  let inFlight = 0;
  let peak = 0;
  return {
    enter() {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
    },
    leave() {
      inFlight -= 1;
    },
    get peak() {
      return peak;
    },
  };
}

describe("per-harness scheduler (task 3.2)", () => {
  it("R10.1 never exceeds K concurrent attempts per harness", async () => {
    const probe = concurrencyProbe();
    const jobs: Job<number>[] = Array.from({ length: 10 }, (_, i) => ({
      harnessKey: "A",
      run: async () => {
        probe.enter();
        await new Promise((r) => setTimeout(r, 5));
        probe.leave();
        return i;
      },
    }));
    const outcomes = await runScheduled(jobs, { concurrency: 3, backoffMs: 10 });
    expect(outcomes).toHaveLength(10);
    expect(probe.peak).toBeLessThanOrEqual(3);
  });

  it("R10.1 caps concurrency independently per harness", async () => {
    const probes: Record<string, ReturnType<typeof concurrencyProbe>> = {
      A: concurrencyProbe(),
      B: concurrencyProbe(),
    };
    const jobs: Job<string>[] = [];
    for (const key of ["A", "B"]) {
      for (let i = 0; i < 6; i++) {
        jobs.push({
          harnessKey: key,
          run: async () => {
            probes[key].enter();
            await new Promise((r) => setTimeout(r, 4));
            probes[key].leave();
            return `${key}${i}`;
          },
        });
      }
    }
    await runScheduled(jobs, { concurrency: 2, backoffMs: 10 });
    expect(probes.A.peak).toBeLessThanOrEqual(2);
    expect(probes.B.peak).toBeLessThanOrEqual(2);
  });

  it("R10.2/R10.3 a rate limit on A pauses A but not B; A resumes after back-off", async () => {
    const clock = virtualClock();
    const events: string[] = [];
    let aCount = 0;

    const jobs: Job<string>[] = [
      // A's first job rate-limits; its later jobs must wait out the back-off.
      {
        harnessKey: "A",
        run: async () => {
          aCount += 1;
          if (aCount === 1) {
            events.push(`A-ratelimit@${clock.now()}`);
            throw new RateLimitSignal("429 from A", 1000);
          }
          events.push(`A-run@${clock.now()}`);
          return "A";
        },
      },
      { harnessKey: "A", run: async () => { events.push(`A-run@${clock.now()}`); return "A2"; } },
      // B keeps running regardless of A's rate limit.
      { harnessKey: "B", run: async () => { events.push(`B-run@${clock.now()}`); return "B1"; } },
      { harnessKey: "B", run: async () => { events.push(`B-run@${clock.now()}`); return "B2"; } },
    ];

    const outcomes = await runScheduled(jobs, { concurrency: 1, backoffMs: 500, clock });

    // B ran at time 0 (never paused by A's limit).
    expect(events).toContain("B-run@0");
    // A's second job ran only after the 1000ms back-off window.
    const aRun = events.find((e) => e.startsWith("A-run@"));
    expect(aRun).toBe("A-run@1000");
    // Exactly one rate-limited outcome recorded for A; B unaffected.
    const rateLimited = outcomes.filter((o) => o.rateLimited);
    expect(rateLimited).toHaveLength(1);
    expect(rateLimited[0].harnessKey).toBe("A");
  });

  it("R10.4 a rate-limited attempt is recorded once and never retried", async () => {
    let runs = 0;
    const jobs: Job<string>[] = [
      {
        harnessKey: "A",
        run: async () => {
          runs += 1;
          throw new RateLimitSignal("429");
        },
      },
    ];
    const outcomes = await runScheduled(jobs, { concurrency: 2, backoffMs: 1 });
    // The job ran exactly once (no retry) and produced one rate-limited outcome.
    expect(runs).toBe(1);
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].rateLimited).toBe(true);
  });
});
