// @ghost-exam/runner public surface. Named exports only, no default export
// (R20.2). The CLI entry is src/cli.ts (the `ghost-exam` bin).

export const runnerPackageName = "@ghost-exam/runner" as const;

export { RunnerError, isRunnerError } from "./util/errors.js";
export { sha256 } from "./util/sha256.js";

export { loadExaminePrompt, type ExamineePrompt } from "./attempt/prompt.js";
export { auditTools, type AuditInput, type ToolCallRecord } from "./receipt/toolAudit.js";
export { apiEquivalentUsd } from "./receipt/cost.js";
export { buildReceipt, type BuildReceiptInput } from "./receipt/buildReceipt.js";
export { emptyPriceTable, defaultPriceTable, loadPriceTable } from "./receipt/priceTable.js";
export {
  standardPriceTable,
  STANDARD_PRICE_TABLE_VERSION,
} from "./receipt/standardPriceTable.js";
export type { CostConvention, AnthropicAccounting, AnthropicRequestUsage } from "./receipt/cost.js";

export {
  aggregate,
  median,
  isInfrastructureError,
  type AggregateInput,
} from "./index/aggregate.js";
export {
  loadAttempts,
  gitCommittedReader,
  PILOT_DIR,
  RUNS_DIR,
  type LoadAttemptsOptions,
  type LoadResult,
  type CommittedReader,
} from "./index/load.js";
export type {
  AttemptRecord,
  ReceiptOnlyInfra,
  RolledUpMetrics,
  CandidateTaskStats,
  CandidateOverallStats,
  SkippedAttempt,
  IndexFile,
  TokenTotals,
} from "./index/types.js";
export {
  runIndex,
  type RunIndexOptions,
  type RunIndexReport,
} from "./commands/index.js";

export {
  buildServerHandshake,
  defaultTsxLoaderPath,
  defaultServerBinPath,
  type CandidateIdentity,
  type ServerHandshake,
  type BuildServerHandshakeInput,
} from "./attempt/serverConfig.js";
export {
  createWorkspace,
  seedConfigFiles,
  removeWorkspace,
  type Workspace,
} from "./attempt/workspace.js";
export {
  runAttempt,
  type RunAttemptInput,
  type AttemptResult,
  type AttemptPaths,
} from "./attempt/runAttempt.js";
export {
  sanitizeCandidateLabel,
  serverCandidateDir,
  serverTracePaths,
  type ServerTracePaths,
} from "./attempt/serverTrace.js";
export {
  runWithWallTimer,
  realClock,
  DEFAULT_WALL_MS,
  DEFAULT_GRACE_MS,
  type Clock,
  type SpawnFn,
  type RunWithWallTimerInput,
  type RunWithWallTimerResult,
} from "./attempt/walltimer.js";

export {
  newRunId,
  candidateDirName,
  candidatePaths,
  type CandidatePaths,
} from "./batch/runId.js";

export type {
  Harness,
  HarnessName,
  AttemptContext,
  LaunchSpec,
  ParsedLog,
  SeedFile,
  GhostExamServerConfig,
  OfflineResult,
} from "./harness/types.js";
export { createFakeHarness, type FakeHarnessOptions } from "./harness/fake.js";
export {
  createClaudeCodeHarness,
  type ClaudeCodeHarnessOptions,
} from "./harness/claudeCodeHarness.js";

export { pilot, type PilotOptions } from "./commands/pilot.js";
export { replay, frameDelayMs, type ReplayOptions, type Sleep } from "./commands/replay.js";

export { main } from "./cli.js";
export { parseArgs, type ParsedArgs } from "./argv.js";
