// Server configuration read from the environment.
//
// This module owns only the shape of the configuration and the parsing of the
// process environment into it. The full validation of the candidate against the
// contract candidate shape, and the task/fixture directory checks, land with the
// configuration-by-environment task (WP2, task 2.1). This binding reads the
// variables the brief names and selects the mode, so `bin.ts` has a single,
// consistent entry point. English throughout (R13.4).

/** The exam mode, selected by the presence of `GHOST_EXAM_TASK`. */
export type ServerMode = "harness" | "operator";

/**
 * The configuration a server process runs with. `candidate` is left as the
 * parsed JSON value here; the contract candidate schema validates it in the
 * session/config task so this binding never duplicates that shared schema.
 */
export interface ServerConfig {
  /** `harness` when `GHOST_EXAM_TASK` is set, else `operator` (R9.1, R9.5, R11.4). */
  readonly mode: ServerMode;
  /** The locked task id in harness mode; `null` in operator mode. */
  readonly taskId: string | null;
  /** Absolute trace output root, from `GHOST_EXAM_RUNS_DIR` (R11.1). */
  readonly runsDir: string;
  /** The candidate, parsed from the `GHOST_EXAM_CANDIDATE` JSON (R11.2). */
  readonly candidate: unknown;
  /** Task + fixture directory, from `GHOST_EXAM_EXAM_DIR` (R11.3). */
  readonly examDir: string;
  /** Optional caller-chosen run id, from `GHOST_EXAM_RUN_ID`. */
  readonly runId: string | null;
  /**
   * Private local directory for the deterministic starting-snapshot cache, from
   * `GHOST_EXAM_SNAPSHOT_DIR`. Defaults to a gitignored path under the repo's
   * `node_modules/.cache` when unset. Never published or committed.
   */
  readonly snapshotDir: string | null;
  /** True when `DEBUG=1`, so errors may append a stack trace (R13.1). */
  readonly debug: boolean;
}

/** Thrown when a required environment variable is missing or malformed. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function requireEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (value === undefined || value.trim() === "") {
    throw new ConfigError(
      `${name} is required but was not set. Set it before starting the server.`,
    );
  }
  return value;
}

/**
 * Read and shape the server configuration from a process environment.
 *
 * Fails fast with an actionable error that names the offending variable when a
 * required one is missing or malformed for the active mode (R11.5). Reads no API
 * key and copies none into the configuration (R11.6).
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const runsDir = requireEnv(env, "GHOST_EXAM_RUNS_DIR");
  const examDir = requireEnv(env, "GHOST_EXAM_EXAM_DIR");

  const candidateRaw = requireEnv(env, "GHOST_EXAM_CANDIDATE");
  let candidate: unknown;
  try {
    candidate = JSON.parse(candidateRaw);
  } catch {
    throw new ConfigError(
      "GHOST_EXAM_CANDIDATE must be valid JSON describing the candidate.",
    );
  }

  const task = env.GHOST_EXAM_TASK?.trim();
  const mode: ServerMode = task ? "harness" : "operator";
  const runId = env.GHOST_EXAM_RUN_ID?.trim();
  const snapshotDir = env.GHOST_EXAM_SNAPSHOT_DIR?.trim();

  return {
    mode,
    taskId: task && task.length > 0 ? task : null,
    runsDir,
    candidate,
    examDir,
    runId: runId && runId.length > 0 ? runId : null,
    snapshotDir: snapshotDir && snapshotDir.length > 0 ? snapshotDir : null,
    debug: env.DEBUG === "1",
  };
}
