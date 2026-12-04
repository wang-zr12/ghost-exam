// The common Harness interface the attempt runner drives. Each real adapter
// (claude-code, codex, kiro, api) and the Fake_Harness implement it. The
// adapters are pure: they build a launch spec and parse a log; the runner owns
// spawning, workspace setup, and all file I/O.

import type { ToolCallRecord } from "../receipt/toolAudit.js";
import type { ReceiptTokensT } from "../contracts.js";

export type HarnessName = "claude-code" | "codex" | "kiro" | "api" | "fake";

// The server config handshake. The runner points each harness's MCP config at
// the built ghost-exam MCP server by absolute path, and passes the per-attempt
// env on the server entry so the server knows which task to serve and where to
// write the Trace (R2.3, R2.4). The env is built by attempt/serverConfig.ts and
// carries GHOST_EXAM_TASK, GHOST_EXAM_EXAM_DIR, GHOST_EXAM_RUNS_DIR,
// GHOST_EXAM_CANDIDATE (contracts Candidate JSON) and GHOST_EXAM_RUN_ID.
export interface GhostExamServerConfig {
  // The server launch command (node) and its args (native loader + bin).
  readonly serverCommand: string;
  readonly serverArgs: readonly string[];
  // The env set on the ghost_exam MCP server entry.
  readonly env: Readonly<Record<string, string>>;
}

// Everything an adapter needs to build its launch spec for one attempt.
export interface AttemptContext {
  readonly runId: string;
  readonly taskId: string;
  readonly requestedModel: string;
  readonly examineePrompt: string;
  // The isolated temp workspace used as the child cwd and config root.
  readonly workspaceDir: string;
  // The ghost-exam server handshake (see above).
  readonly server: GhostExamServerConfig;
  // The base environment to derive the child env from. The adapter strips any
  // credential-shaped variable it must not pass through.
  readonly baseEnv: Readonly<Record<string, string | undefined>>;
}

// A file the runner must seed into the workspace before spawning (an MCP config
// or an agent config). The runner writes these; the adapter only declares them.
export interface SeedFile {
  readonly relPath: string;
  readonly contents: string;
}

// The spawn plan an adapter returns. The runner spawns it.
export interface LaunchSpec {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  // stdin handling: "ignore" closes stdin (headless), "prompt" writes the
  // prompt text to the child's stdin.
  readonly stdin: "ignore" | "prompt";
  readonly stdinText?: string;
  // Files to seed into the workspace before spawning.
  readonly seedFiles: readonly SeedFile[];
}

// What a harness log parser recovers.
export interface ParsedLog {
  readonly reportedModel: string | null;
  readonly tokens: ReceiptTokensT;
  // Every tool call seen, by server-qualified name.
  readonly toolCalls: readonly ToolCallRecord[];
  // Whether the log parsed at all (carried a recoverable record). When false
  // the Tool_Audit fails closed (R7.4).
  readonly parsed: boolean;
  // Harness-reported credits, when present.
  readonly credits?: number | null;
  // Optional per-request token accounting recovered from the harness stream,
  // carried SOLELY for a better price than the merged `tokens` can give (R14).
  // It never changes the receipt's recorded `tokens`. Each entry is one
  // request's input-side usage, split so cache reads and the 5m/1h write TTLs
  // bill at their separate rates and a per-request tier threshold can apply.
  // Absent/null when the parser could not form or reconcile a breakdown.
  readonly accounting?: readonly RequestUsageAccount[] | null;
  // A pre-action infrastructure failure recovered from the log (an expired
  // login, a rate limit, a crash before the examinee's first tool call). When
  // present the attempt is an Infrastructure_Error recorded with outcome
  // `error` and excluded from rates (R12.2). Absent/null on a run that acted.
  readonly infrastructureError?: InfrastructureError | null;
}

// A pre-action infrastructure failure, surfaced by a harness parser from its
// log alone and never guessed.
export interface InfrastructureError {
  readonly kind: "auth" | "error";
  readonly message: string;
}

// One request's input-side token usage, split by cache role so the cost
// function can bill reads and the 5m/1h cache-write TTLs at their separate
// rates (R14). `inputTokens` excludes cache; `outputTokens` is inclusive of
// reasoning. A null field is "not reported" (never 0). Structurally identical
// to the cost module's AnthropicRequestUsage so it passes straight through.
export interface RequestUsageAccount {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly cacheReadTokens: number | null;
  readonly cache5mWriteTokens: number | null;
  readonly cache1hWriteTokens: number | null;
}

export interface Harness {
  readonly name: HarnessName;
  readonly version: string;
  buildLaunchSpec(ctx: AttemptContext): LaunchSpec;
  parseLog(raw: string): ParsedLog;
  // For the Fake_Harness only: drive the attempt in-process (offline) and
  // return the Raw_Log plus the server-written Trace text. Real harnesses leave
  // this undefined; the runner spawns them instead.
  runOffline?: (ctx: AttemptContext) => Promise<OfflineResult>;
}

// What the Fake_Harness produces offline: the Raw_Log it emitted and the Trace
// the (in-process) server wrote. The runner reads both exactly as it would from
// a spawned harness plus the server-written file.
export interface OfflineResult {
  readonly rawLog: string;
  readonly traceText: string;
  readonly exitStatus: number;
  readonly wallMs: number;
}
