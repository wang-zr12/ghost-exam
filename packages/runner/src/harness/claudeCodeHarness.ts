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
        // The log parsed if any recoverable record was found: a reported model,
        // any usage figure, or at least one tool call. An empty/garbage log
        // yields none of these, so the audit fails closed.
        parsed:
          parsed.reportedModel !== null ||
          parsed.toolCalls.length > 0 ||
          hasAnyToken(parsed),
      };
    },
  };
}

function hasAnyToken(parsed: ParsedClaudeLog): boolean {
  const t = parsed.tokens;
  return (
    t.inputTokens !== null ||
    t.cachedInputTokens !== null ||
    t.outputTokens !== null ||
    t.reasoningTokens !== null
  );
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
