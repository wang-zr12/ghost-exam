// `pilot` (R9): run a task with no Lock_File check, writing the Trace and
// Receipt under runs/pilot/ and labelling attempts pre-freeze. Otherwise it
// follows the same isolation, prompt, launch and receipt rules as `run` (R9.4).
// It never calls the freeze gate (R8.5).

import path from "node:path";
import { newRunId } from "../batch/runId.js";
import { runAttempt, type AttemptResult } from "../attempt/runAttempt.js";
import { createFakeHarness } from "../harness/fake.js";
import { createClaudeCodeHarness } from "../harness/claudeCodeHarness.js";
import { createCodexHarness } from "../harness/codex.js";
import { emptyPriceTable, loadPriceTable } from "../receipt/priceTable.js";
import type { Harness } from "../harness/types.js";
import type { CandidateIdentity } from "../attempt/serverConfig.js";
import { RunnerError } from "../util/errors.js";
import type { PriceTable } from "../contracts.js";

export interface PilotOptions {
  readonly harness: "claude-code" | "codex" | "kiro" | "api" | "fake";
  readonly model: string;
  readonly tasks: readonly string[];
  readonly runs: number;
  readonly concurrency: number;
  // The repo root, used to resolve exam/v1 and runs/.
  readonly repoRoot: string;
  // Optional price-table file; defaults to an empty table.
  readonly priceTablePath?: string;
  // Absolute path to the Claude Code CLI (required for --harness claude-code).
  readonly claudeCliPath?: string;
  readonly claudeVersion?: string;
  // Absolute path to the Codex CLI (optional for --harness codex; defaults to
  // "codex" on PATH). The driver spawns it; the runner never inspects its auth.
  readonly codexCliPath?: string;
  readonly codexVersion?: string;
}

export async function pilot(options: PilotOptions): Promise<AttemptResult[]> {
  const harness = resolveHarness(options);
  const priceTable: PriceTable = options.priceTablePath
    ? loadPriceTable(options.priceTablePath)
    : emptyPriceTable();

  const examDir = path.join(options.repoRoot, "exam", "v1");
  // Pilot attempts live under runs/pilot/ and never count in results (R9.1/R9.3).
  const runsRoot = path.join(options.repoRoot, "runs", "pilot");
  const rawRoot = path.join(options.repoRoot, "runs-raw", "pilot");

  const results: AttemptResult[] = [];
  for (const taskId of options.tasks) {
    for (let i = 0; i < options.runs; i += 1) {
      const runId = newRunId();
      const candidate = candidateFor(options.harness, options.model);
      const result = await runAttempt({
        harness,
        runId,
        taskId,
        requestedModel: options.model,
        candidate,
        examDir,
        runsRoot,
        rawRoot,
        priceTable,
        baseEnv: process.env,
      });
      results.push(result);
    }
  }
  return results;
}

function resolveHarness(options: PilotOptions): Harness {
  if (options.harness === "fake") {
    return createFakeHarness();
  }
  if (options.harness === "claude-code") {
    if (!options.claudeCliPath) {
      throw new RunnerError(
        "--harness claude-code needs the Claude Code CLI path; set it in the environment (the live pilot is conductor-run)",
      );
    }
    return createClaudeCodeHarness({
      cliPath: options.claudeCliPath,
      version: options.claudeVersion ?? "unknown",
    });
  }
  if (options.harness === "codex") {
    // The Codex driver spawns `codex app-server` through a bwrap mask and the
    // ghost MCP server; it needs no CLI path up front (defaults to PATH) and
    // never inspects the subscription auth. The live launch is conductor-run.
    return createCodexHarness(options.codexVersion ?? "unknown", {
      codexCliPath: options.codexCliPath,
    });
  }
  // kiro, api spawn adapters are added in §2/§3; the offline pilot slice
  // uses --harness fake.
  throw new RunnerError(
    `--harness ${options.harness} is not wired for pilot in this build; use --harness fake for the offline pilot or --harness claude-code for the conductor-run live pilot`,
  );
}

// The contracts Trace-header candidate for this harness + model. The Fake and
// api tiers map to `api-loop`; claude-code/codex/kiro keep their own names.
function candidateFor(
  harness: PilotOptions["harness"],
  model: string,
): CandidateIdentity {
  if (harness === "fake") {
    return {
      kind: "other",
      harness: "api-loop",
      harnessVersion: "fake-1",
      model,
      label: `fake/${model} (pilot)`,
    };
  }
  const harnessName =
    harness === "api" ? "api-loop" : (harness as CandidateIdentity["harness"]);
  return {
    kind: "agent",
    harness: harnessName,
    harnessVersion: "unknown",
    model,
    label: `${harness}/${model} (pilot)`,
  };
}
