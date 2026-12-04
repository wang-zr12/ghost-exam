// Codex (subscription) harness adapter — app-server transport.
//
// The conductor found that `codex exec` on 0.173.0 advertises extra built-in
// tools we cannot enumerate from the command line. The approved replacement
// runs the SAME subscription CLI through `codex app-server` (a stdin/stdout
// JSON-RPC transport) driven by a small isolated Node child, so the runner's
// walltimer and raw-log capture stay unchanged: the runner spawns exactly one
// child (the driver) under the usual process-group kill.
//
// This module is pure. `buildLaunchSpec` emits the LaunchSpec that spawns the
// driver child, seeding the driver config as a workspace file. `parseLog` reads
// the driver's structured JSONL stream (its stdout, captured as the Raw_Log)
// for the reported model, token usage, and the server-qualified tool calls the
// driver recorded for every invocation — expected, unexpected or built-in —
// counted once. It spawns nothing and does no I/O.
//
// Auth stays under the Codex CLI's HOME; the adapter never reads, relocates,
// embeds or copies a credential, and strips only raw API-key env vars.

import path from "node:path";
import { fileURLToPath } from "node:url";

import type {
  AttemptContext,
  Harness,
  LaunchSpec,
  ParsedLog,
} from "./types.js";
import type { ToolCallRecord } from "../receipt/toolAudit.js";
import type { ReceiptTokensT } from "../contracts.js";
import { defaultTsxLoaderPath } from "../attempt/serverConfig.js";
import {
  CODEX_HARNESS_NAME,
  buildCodexDriverConfig,
  stripCodexCredentials,
  type BuildCodexDriverConfigOptions,
} from "./codex-launch.js";

export { CODEX_HARNESS_NAME } from "./codex-launch.js";
export { GHOST_EXAM_SERVER } from "./codex-protocol.js";

/** The driver-config file name seeded into the workspace. */
export const CODEX_DRIVER_CONFIG_FILE = "codex-driver-config.json";

/** Options for {@link buildCodexLaunch} / {@link createCodexHarness}. */
export interface BuildCodexLaunchOptions extends BuildCodexDriverConfigOptions {
  /** Absolute path to the Codex driver child entry (defaults to the sibling .mjs). */
  readonly driverPath?: string;
  /** Absolute path to the node binary used to run the driver (defaults to process.execPath). */
  readonly nodeBin?: string;
  /**
   * Absolute path to the tsx loader used for source (TS) execution. Defaults to
   * the repo's installed tsx loader. Only consulted when the driver runs from a
   * source tree (see {@link isSourceDriverPath}); the compiled driver runs with
   * plain node and ignores it.
   */
  readonly tsxLoaderPath?: string;
}

/** What {@link parseCodexLog} recovers from the driver's structured stream. */
export interface ParsedCodexLog extends ParsedLog {}

/** The default absolute path to the committed Codex driver child.
 *
 * The driver is a `.mjs` that imports its sibling compiled helpers
 * (`./codex-protocol.js` …). Under the **built** runner it runs from
 * `dist/harness/` next to the compiled `.js` siblings (the runner build copies
 * `codex-driver.mjs` into dist), so plain `node codex-driver.mjs` resolves the
 * `./*.js` imports directly. Under **source** execution the driver sits in
 * `src/harness/` where only the `.ts` sources exist, so plain node would fail
 * with ERR_MODULE_NOT_FOUND for `codex-protocol.js`; {@link buildCodexLaunch}
 * runs it with `node --import <tsx loader>` so the `./*.js` imports resolve to
 * the `.ts` sources (the same loader the MCP server launch uses).
 */
export function defaultCodexDriverPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.join(here, "codex-driver.mjs");
}

/**
 * Whether a driver path points at the TypeScript source tree (so its `./*.js`
 * imports must be rewritten by the tsx loader) rather than the compiled `dist`.
 * The build copies the driver into `dist/harness/`; a path that is still under a
 * `src/` segment is a source-mode driver.
 */
export function isSourceDriverPath(driverPath: string): boolean {
  const segments = path.resolve(driverPath).split(path.sep);
  // A compiled driver lives under .../dist/harness/; a source driver under
  // .../src/harness/. Decide by the segment that precedes "harness".
  const harnessIdx = segments.lastIndexOf("harness");
  if (harnessIdx > 0) {
    return segments[harnessIdx - 1] === "src";
  }
  return segments.includes("src");
}

/**
 * Build the LaunchSpec that spawns the isolated Codex driver child for one
 * attempt. The driver reads its config from the seeded workspace file (so no
 * credential-shaped value rides on argv), runs the app-server JSON-RPC
 * conversation, and writes its structured JSONL stream to stdout, which the
 * runner captures as the Raw_Log. stdin is closed.
 *
 * The child env is the base env with raw API-key vars removed; the Codex login
 * HOME is never relocated and never inspected.
 */
export function buildCodexLaunch(
  ctx: AttemptContext,
  options: BuildCodexLaunchOptions = {},
): LaunchSpec {
  const driverConfig = buildCodexDriverConfig(ctx, options);
  const driverPath = options.driverPath ?? defaultCodexDriverPath();
  const nodeBin = options.nodeBin ?? process.execPath;
  const configPath = path.join(ctx.workspaceDir, CODEX_DRIVER_CONFIG_FILE);

  // Source-mode drivers (still under src/) need the tsx loader so the driver's
  // `./codex-protocol.js` etc. resolve to their `.ts` sources (point 1). The
  // compiled driver copied into dist/ runs with plain node. This mirrors the
  // MCP server launch in serverConfig.ts exactly.
  const args: string[] = [];
  if (isSourceDriverPath(driverPath)) {
    const loader = options.tsxLoaderPath ?? defaultTsxLoaderPath();
    args.push("--import", path.resolve(loader));
  }
  args.push(driverPath, "--config", configPath);

  return {
    command: nodeBin,
    args,
    cwd: ctx.workspaceDir,
    env: stripCodexCredentials(ctx.baseEnv),
    stdin: "ignore",
    seedFiles: [
      {
        relPath: CODEX_DRIVER_CONFIG_FILE,
        contents: JSON.stringify(driverConfig, null, 2) + "\n",
      },
    ],
  };
}

/**
 * Parse the Codex driver's structured JSONL stream.
 *
 * The driver emits one JSON object per line. The relevant records:
 *   {"kind":"model","model":"<reported model from thread/start result>"}
 *   {"kind":"usage","inputTokens":n,"cachedInputTokens":n,"outputTokens":n,
 *      "reasoningTokens":n}        (from thread/tokenUsage/updated; last wins)
 *   {"kind":"tool_call","namespace":"ghost_exam"|null,"name":"look",
 *      "forwarded":true|false}     (every invocation the driver saw, recorded
 *                                   once; forwarded false = rejected/foreign)
 *
 * A field the harness does not report stays null, never 0. Unparseable lines
 * are skipped. Fails closed: `parsed` is true only when at least one structured
 * record was recovered; an empty or wholly unparseable stream yields false,
 * which drives the Tool_Audit to `unknown` and disqualifies the attempt (R7.4).
 */
export function parseCodexLog(rawLog: string): ParsedCodexLog {
  let reportedModel: string | null = null;
  const tokens: Mutable<ReceiptTokensT> = {
    inputTokens: null,
    cachedInputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
  };
  const toolCalls: ToolCallRecord[] = [];
  let sawStructuredRecord = false;

  for (const line of rawLog.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    let event: unknown;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!isRecord(event)) {
      continue;
    }
    const kind = typeof event.kind === "string" ? event.kind : null;
    if (kind === null) {
      continue;
    }
    sawStructuredRecord = true;

    if (kind === "model" && typeof event.model === "string") {
      reportedModel = event.model;
    } else if (kind === "usage") {
      readUsage(event, tokens);
    } else if (kind === "tool_call") {
      const record = toToolCallRecord(event);
      if (record !== null) {
        toolCalls.push(record);
      }
    }
  }

  return {
    reportedModel,
    tokens,
    toolCalls,
    parsed: sawStructuredRecord,
  };
}

/** The Codex Harness: a launch-spec builder and a log parser, nothing else. */
export function createCodexHarness(
  version: string,
  options: BuildCodexLaunchOptions = {},
): Harness {
  return {
    name: CODEX_HARNESS_NAME,
    version,
    buildLaunchSpec(ctx: AttemptContext): LaunchSpec {
      return buildCodexLaunch(ctx, options);
    },
    parseLog(raw: string): ParsedLog {
      return parseCodexLog(raw);
    },
  };
}

// --- helpers (pure) --------------------------------------------------------

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Turn a driver `tool_call` record into a qualified ToolCallRecord. A call with
 * namespace `ghost_exam` resolves to the ghost-exam server; a null/foreign
 * namespace resolves to that namespace (or none), so the audit counts it as
 * non-ghost-exam (R7.1). The driver already recorded forwarded vs rejected; the
 * audit only needs the qualifier.
 */
function toToolCallRecord(event: Record<string, unknown>): ToolCallRecord | null {
  const leaf = typeof event.name === "string" ? event.name : null;
  if (leaf === null) {
    return null;
  }
  const namespace =
    typeof event.namespace === "string" ? event.namespace : null;
  if (namespace === null) {
    return { qualifiedName: leaf, server: null, leaf };
  }
  return { qualifiedName: `${namespace}/${leaf}`, server: namespace, leaf };
}

function readUsage(
  event: Record<string, unknown>,
  tokens: Mutable<ReceiptTokensT>,
): void {
  const input = numberOrNull(event.inputTokens);
  if (input !== null) tokens.inputTokens = input;
  const cached = numberOrNull(event.cachedInputTokens);
  if (cached !== null) tokens.cachedInputTokens = cached;
  const output = numberOrNull(event.outputTokens);
  if (output !== null) tokens.outputTokens = output;
  const reasoning = numberOrNull(event.reasoningTokens);
  if (reasoning !== null) tokens.reasoningTokens = reasoning;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
