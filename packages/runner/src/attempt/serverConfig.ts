// The ghost-exam MCP server handshake.
//
// Every harness launches the ghost-exam server over stdio with the same command
// and env, so every candidate is served identically and the server (not the
// runner) writes the Trace. The handshake is:
//
//   command: node
//   args:    --import <abs tsx loader> <abs packages/mcp-server/src/bin.ts>
//
// node's native --import loader runs the TypeScript server entry without a
// build step. The env on the ghost_exam server entry carries everything the
// server reads to serve one attempt and write its Trace:
//
//   GHOST_EXAM_TASK       the task id to serve (e.g. "t1")
//   GHOST_EXAM_EXAM_DIR   absolute path to the frozen exam task dir (exam/v1)
//   GHOST_EXAM_RUNS_DIR   absolute output dir the server writes the Trace under
//   GHOST_EXAM_CANDIDATE  the candidate identity as JSON (contracts Candidate)
//   GHOST_EXAM_RUN_ID     the run id the runner assigned, so the server names
//                         the Trace file to match the runner's Receipt
//
// The candidate JSON matches the contracts Trace header `candidate` shape so the
// server can copy it into the header verbatim.

import path from "node:path";
import { fileURLToPath } from "node:url";

// The contracts Trace-header candidate shape. Kept in sync with
// packages/contracts/src/trace.ts `Candidate`.
export interface CandidateIdentity {
  readonly kind: "agent" | "human" | "other";
  readonly harness: "claude-code" | "codex" | "kiro" | "api-loop" | "browser";
  readonly harnessVersion: string;
  readonly model: string;
  readonly label: string;
}

export interface ServerHandshake {
  // The server launch command and args (node + the native loader + the bin).
  readonly command: string;
  readonly args: readonly string[];
  // The env set on the ghost_exam MCP server entry.
  readonly env: Readonly<Record<string, string>>;
}

export interface BuildServerHandshakeInput {
  readonly taskId: string;
  readonly runId: string;
  readonly candidate: CandidateIdentity;
  // Absolute path to the exam task directory the server loads (exam/v1).
  readonly examDir: string;
  // Absolute path to the runs output directory the server writes the Trace to.
  readonly runsDir: string;
  // Overridable for tests / alternate layouts.
  readonly nodeBin?: string;
  readonly tsxLoaderPath?: string;
  readonly serverBinPath?: string;
}

// Resolve the repo root once from this module's location:
// packages/runner/src/attempt/serverConfig.ts -> repo root is four levels up
// in source, matched by walking to the dir that holds `packages/`.
function repoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // src/attempt -> src -> runner -> packages -> repo root
  return path.resolve(here, "..", "..", "..", "..");
}

// The default absolute path to the native tsx loader used with node --import.
export function defaultTsxLoaderPath(root: string = repoRoot()): string {
  return path.join(root, "node_modules", "tsx", "dist", "loader.mjs");
}

// The default absolute path to the ghost-exam MCP server entry.
export function defaultServerBinPath(root: string = repoRoot()): string {
  return path.join(root, "packages", "mcp-server", "src", "bin.ts");
}

export function buildServerHandshake(
  input: BuildServerHandshakeInput,
): ServerHandshake {
  const root = repoRoot();
  const nodeBin = input.nodeBin ?? process.execPath;
  const loader = input.tsxLoaderPath ?? defaultTsxLoaderPath(root);
  const bin = input.serverBinPath ?? defaultServerBinPath(root);

  // Absolute paths only: the server is launched from the examinee's temp
  // workspace, which is outside the repo, so a relative path would not resolve.
  const args = ["--import", path.resolve(loader), path.resolve(bin)];

  const env: Record<string, string> = {
    GHOST_EXAM_TASK: input.taskId,
    GHOST_EXAM_EXAM_DIR: path.resolve(input.examDir),
    GHOST_EXAM_RUNS_DIR: path.resolve(input.runsDir),
    GHOST_EXAM_CANDIDATE: JSON.stringify(input.candidate),
    GHOST_EXAM_RUN_ID: input.runId,
  };

  return { command: nodeBin, args, env };
}
