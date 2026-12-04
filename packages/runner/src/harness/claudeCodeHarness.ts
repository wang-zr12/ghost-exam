// Adapts the pure claude-code adapter (buildClaudeLaunch / parseClaudeLog) to
// the common Harness interface the attempt runner drives (R4.1, R6.6).
//
// This wrapper owns only the translation between the shared AttemptContext and
// the adapter's argument shape, and between the adapter's ParsedClaudeLog and
// the shared ParsedLog. It spawns nothing and does no I/O.

import {
  buildClaudeLaunch,
  parseClaudeLog,
  type ParsedClaudeLog,
} from "./claude-code.js";
import type {
  AttemptContext,
  Harness,
  LaunchSpec,
  ParsedLog,
} from "./types.js";

export interface ClaudeCodeHarnessOptions {
  // Absolute path to the Claude Code CLI binary (no PATH lookup).
  readonly cliPath: string;
  // The Claude Code CLI version string recorded in the receipt.
  readonly version: string;
}

export function createClaudeCodeHarness(
  options: ClaudeCodeHarnessOptions,
): Harness {
  return {
    name: "claude-code",
    version: options.version,

    buildLaunchSpec(ctx: AttemptContext): LaunchSpec {
      const spec = buildClaudeLaunch({
        cliPath: options.cliPath,
        model: ctx.requestedModel,
        examineePrompt: ctx.examineePrompt,
        workspaceDir: ctx.workspaceDir,
        // The server handshake: point the MCP config at the built ghost-exam
        // server by absolute path, and pass the per-attempt env through on the
        // server entry so the server writes the Trace for this run.
        mcpServerCommand: ctx.server.serverCommand,
        mcpServerArgs: [...ctx.server.serverArgs],
        baseEnv: ctx.baseEnv,
      });

      // The adapter builds the MCP config value and its path; the runner seeds
      // it as a workspace file. We inject the server env onto the ghost_exam
      // entry so each attempt is served with the right task/run id.
      const mcpConfigWithEnv = {
        mcpServers: {
          ghost_exam: {
            ...spec.mcpConfig.mcpServers.ghost_exam,
            env: serverEnv(ctx),
          },
        },
      };

      return {
        command: spec.command,
        args: spec.args,
        cwd: spec.cwd,
        env: spec.env,
        stdin: "ignore",
        seedFiles: [
          {
            relPath: relPathInWorkspace(ctx.workspaceDir, spec.mcpConfigPath),
            contents: JSON.stringify(mcpConfigWithEnv, null, 2),
          },
        ],
      };
    },

    parseLog(raw: string): ParsedLog {
      const parsed: ParsedClaudeLog = parseClaudeLog(raw);
      return {
        reportedModel: parsed.reportedModel,
        tokens: parsed.tokens,
        toolCalls: parsed.toolCalls,
        // The audit trusts a real tool-call record, not the mere presence of a
        // model or a token figure. A pre-action failure (an expired login)
        // reports a model and no tool call; treating it as parsed would let the
        // audit read a clean 0. So `parsed` tracks whether an actual tool call
        // was seen, and the audit fails closed otherwise (R7.4).
        parsed: parsed.sawToolCall,
        infrastructureError: parsed.infrastructureError,
        // The reconciled per-request breakdown, carried only for a better price
        // (R14). Structurally a RequestUsageAccount[], so it passes straight
        // through; null when the parser could not reconcile one.
        accounting: parsed.accounting,
      };
    },
  };
}

// The env injected onto the ghost_exam MCP server entry (the server handshake).
function serverEnv(ctx: AttemptContext): Record<string, string> {
  return { ...ctx.server.env };
}

import path from "node:path";

function relPathInWorkspace(workspaceDir: string, target: string): string {
  const rel = path.relative(workspaceDir, path.resolve(target));
  // The adapter builds a POSIX-style join; re-resolve against the workspace.
  return rel.length > 0 ? rel : path.basename(target);
}
