// Shared harness resolution, used by both `pilot` and `run` so every path
// builds and isolates a harness identically (R9.4). Each concrete adapter
// (claude-code, codex, kiro, fake) is constructed here from its factory; the
// adapters themselves are untouched. The `api` tier is optional and added with
// its budget guard in §2.5.
//
// The resolved Harness carries its own reported `version`, which the attempt
// runner records in the Trace candidate instead of a placeholder, so the
// candidate reflects the actual CLI build that ran.

import { createFakeHarness } from "./fake.js";
import { createClaudeCodeHarness } from "./claudeCodeHarness.js";
import { createCodexHarness } from "./codex.js";
import { createKiroHarness } from "./kiro.js";
import type { Harness, HarnessName } from "./types.js";
import { RunnerError } from "../util/errors.js";

/** The harness names the CLI accepts. `fake` is offline-only (pilot slice). */
export type ResolvableHarness =
  | "claude-code"
  | "codex"
  | "kiro"
  | "api"
  | "fake";

/** Per-harness resolution inputs (CLI paths and versions from the operator). */
export interface HarnessResolveOptions {
  readonly harness: ResolvableHarness;
  // Absolute CLI paths. Each real adapter needs its own; absence is an error so
  // the operator is told exactly which path to set (never a silent fallback).
  readonly claudeCliPath?: string;
  readonly claudeVersion?: string;
  readonly codexCliPath?: string;
  readonly codexVersion?: string;
  readonly kiroCliPath?: string;
  readonly kiroVersion?: string;
}

/**
 * Build the Harness for a run. Shared by pilot and run so isolation, the
 * examinee prompt and launch rules are identical across both (R9.4). The fake
 * harness is offline and needs no CLI path; the real adapters require their CLI
 * path and version so the launch is deterministic and the version lands in the
 * Receipt and the Trace candidate.
 */
export function resolveHarness(options: HarnessResolveOptions): Harness {
  switch (options.harness) {
    case "fake":
      return createFakeHarness();

    case "claude-code":
      return createClaudeCodeHarness({
        cliPath: requireCliPath(options.claudeCliPath, "claude-code", "GHOST_EXAM_CLAUDE_CLI"),
        version: options.claudeVersion ?? "unknown",
      });

    case "codex":
      return createCodexHarness(options.codexVersion ?? "unknown", {
        codexCliPath: requireCliPath(options.codexCliPath, "codex", "GHOST_EXAM_CODEX_CLI"),
      });

    case "kiro":
      return createKiroHarness(options.kiroVersion ?? "unknown", {
        cliPath: requireCliPath(options.kiroCliPath, "kiro", "GHOST_EXAM_KIRO_CLI"),
      });

    case "api":
      throw new RunnerError(
        "--harness api is the optional budget-guarded tier; it is added in a later section",
      );

    default: {
      const exhaustive: never = options.harness;
      throw new RunnerError(`unknown harness ${String(exhaustive)}`);
    }
  }
}

function requireCliPath(
  cliPath: string | undefined,
  harness: HarnessName,
  envVar: string,
): string {
  if (!cliPath || cliPath.length === 0) {
    throw new RunnerError(
      `--harness ${harness} needs the ${harness} CLI path; set ${envVar} in the environment ` +
        `(the live benchmark is conductor-run after the MCP integration passes)`,
    );
  }
  return cliPath;
}
