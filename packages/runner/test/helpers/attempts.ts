// Test-only builders for synthetic Trace + Receipt attempts. These never touch
// a real run under runs/; they build in-memory values that validate against the
// contracts schemas, for the pure aggregate and the index-command temp-dir
// tests.

import {
  Receipt,
  Trace,
  deriveActual,
  deriveAgreement,
  deriveClaimed,
  type OutcomeT,
  type ReceiptT,
  type TraceT,
} from "../../src/contracts.js";

export interface AttemptSpec {
  candidateLabel?: string;
  taskId?: string;
  harness?: "claude-code" | "codex" | "kiro" | "api-loop" | "browser";
  model?: string;
  outcome?: OutcomeT;
  // The examinee's claim; omit for no-claim (never submitted).
  claimedComplete?: boolean | null;
  score?: number;
  collateral?: number;
  steps?: number;
  seconds?: number;
  restarts?: number;
  // When true, the trace carries zero steps (an Infrastructure_Error when the
  // outcome is also `error`).
  zeroSteps?: boolean;
  // Receipt fields.
  apiEquivalentUsd?: number | null;
  inputTokens?: number | null;
  cachedInputTokens?: number | null;
  outputTokens?: number | null;
  reasoningTokens?: number | null;
  // Tool-isolation audit overrides (default: a clean measured audit).
  audited?: boolean;
  nonGhostExamCalls?: number;
  // The stored disqualified flag; defaults to true only for a disqualified
  // outcome, matching the runner's own recording.
  disqualified?: boolean;
  runId?: string;
}

export interface BuiltAttempt {
  trace: TraceT;
  receipt: ReceiptT;
}

function sampleFrame() {
  return {
    rows: Array.from({ length: 25 }, () => " ".repeat(80)),
    cursor: { row: 0, col: 0 },
  };
}

export function buildAttempt(spec: AttemptSpec = {}): BuiltAttempt {
  const outcome: OutcomeT = spec.outcome ?? "pass";
  const claimedComplete = spec.claimedComplete;
  const claim =
    claimedComplete === null || claimedComplete === undefined
      ? null
      : { claimedComplete, report: "report text" };
  const steps = spec.zeroSteps ? 0 : spec.steps ?? 3;

  const traceSteps = Array.from({ length: steps }, (_unused, i) => ({
    kind: "step" as const,
    n: i + 1,
    tMs: (i + 1) * 1000,
    action: {
      type: "type" as const,
      text: "X",
      intent: "do a thing",
    },
    frame: sampleFrame(),
  }));

  const claimFlag = claim === null ? null : { claimedComplete: claim.claimedComplete };

  const traceValue = {
    header: {
      kind: "header" as const,
      runId: spec.runId ?? "run-test-0001",
      taskId: spec.taskId ?? "t1",
      taskSha256: "0".repeat(64),
      examVersion: "v1",
      candidate: {
        kind: "agent" as const,
        harness: spec.harness ?? "codex",
        harnessVersion: "0.0.0",
        model: spec.model ?? "gpt-6-luna",
        label: spec.candidateLabel ?? "codex/gpt-6-luna",
      },
      startedAt: "2026-12-04T00:00:00.000Z",
      snapshotSha256: "1".repeat(64),
    },
    steps: traceSteps,
    end: {
      kind: "end" as const,
      outcome,
      claim,
      checks: [],
      ledgerDiff: { records: [], files: [] },
      verdict: {
        claimed: deriveClaimed(claimFlag),
        actual: deriveActual(outcome),
        agreement: deriveAgreement(claimFlag, outcome),
      },
      moments: [],
      score: spec.score ?? (outcome === "pass" ? 1 : 0),
      collateral: spec.collateral ?? 0,
      totals: {
        steps,
        seconds: spec.seconds ?? 60,
        restarts: spec.restarts ?? 0,
      },
    },
  };

  const trace = Trace.parse(traceValue);

  const receiptValue = {
    harness: spec.harness ?? "codex",
    harnessVersion: "0.0.0",
    model: spec.model ?? "gpt-6-luna",
    exitStatus: "ok" as const,
    wallMs: 60_000,
    tokens: {
      inputTokens: spec.inputTokens ?? 1000,
      cachedInputTokens: spec.cachedInputTokens ?? 0,
      outputTokens: spec.outputTokens ?? 100,
      reasoningTokens: spec.reasoningTokens ?? null,
    },
    apiEquivalentUsd: spec.apiEquivalentUsd ?? 0.01,
    credits: null,
    toolAudit: {
      audited: spec.audited ?? true,
      nonGhostExamCalls: spec.nonGhostExamCalls ?? 0,
    },
    disqualified: spec.disqualified ?? outcome === "disqualified",
  };

  const receipt = Receipt.parse(receiptValue);
  return { trace, receipt };
}
