// Codex (subscription) harness adapter: a pure launch-spec builder and a pure
// `exec --json` log parser. This module spawns nothing and does no I/O. The
// caller (the attempt runner) owns spawning, workspace setup, and file writes.
//
// The adapter implements the shared `Harness` interface (see ./types.ts): it
// turns an `AttemptContext` into a `LaunchSpec` and parses a Raw_Log into a
// `ParsedLog`. It redefines none of those types.
//
// Codex runs on the operator's own Codex subscription. Authentication stays in
// `$CODEX_HOME`; the adapter never reads, relocates, embeds, or copies a
// credential. `codex exec --ignore-user-config` skips the user `config.toml`
// but, per the CLI's own help, "auth still uses CODEX_HOME" — so the launch
// uses subscription auth without inheriting the user's project config, rules,
// or tool grants.
//
// What this adapter is NOT: proof that every built-in tool is gone. The runner
// declares a tool boundary with the strongest controls the CLI exposes and
// records a residual audit that the conductor must clear before a real run
// (see CODEX_RESIDUAL_TOOL_CHECKS). The server-qualified Tool_Audit over the
// recorded log is the final backstop (R7.1).
//
// The verified command line and the `-c`/`--disable` mechanisms below were
// checked against `codex 0.173.0` (`codex exec --help`, `codex features list`)
// on the build machine. Only `--help` and the feature list were read; no
// credential was inspected (R4.6).

import type {
  AttemptContext,
  Harness,
  LaunchSpec,
  ParsedLog,
} from "./types.js";
import type { ToolCallRecord } from "../receipt/toolAudit.js";
import type { ReceiptTokensT } from "../contracts.js";

/** The Codex harness name, as recorded in the Candidate identity. */
export const CODEX_HARNESS_NAME = "codex" as const;

/** The ghost-exam MCP server name every ghost-exam tool must resolve to. */
export const GHOST_EXAM_SERVER = "ghost_exam" as const;

/** Codex's flagship fixed reasoning effort for this exam (R4.2, by plan). */
export const CODEX_FLAGSHIP_REASONING_EFFORT = "medium" as const;

/**
 * Feature flags disabled on every Codex launch. Each is a real
 * `features.<name>` toggle verified against `codex features list` (all default
 * `true`/stable on the build machine). Disabling them with `-c
 * features.<name>=false` removes the matching built-in tool surface so the
 * examinee is driven through the ghost-exam MCP tools alone.
 *
 * `--sandbox read-only` already blocks the shell tool from mutating anything;
 * turning `shell_tool` and `unified_exec` off removes the tools themselves so
 * they never appear in the model's tool list.
 */
export const CODEX_DISABLED_FEATURES: readonly string[] = [
  "shell_tool",
  "unified_exec",
  "view_image",
  "computer_use",
  "apps",
  "plugins",
  "image_generation",
  "code_mode", // the built-in code/file tool surface
  "code_mode_host",
  "browser_use",
];

/**
 * Residual tool-isolation checks the adapter cannot *prove* from the command
 * line alone. The CLI exposes no single flag that enumerates the model's final
 * tool list, and some built-in file-reading affordances are governed by the
 * sandbox and server-side defaults rather than a named `features.*` toggle.
 *
 * Per the task's rule — "if a CLI tool cannot be removed, report the exact
 * outstanding check for the conductor rather than stating isolation is proven"
 * — these are surfaced here and on the launch spec so the conductor clears them
 * (for example with `codex debug prompt-input --json` against the built
 * config, outside any examinee run) before a real attempt. They do not replace
 * the server-qualified Tool_Audit, which is the authoritative backstop.
 */
export const CODEX_RESIDUAL_TOOL_CHECKS: readonly string[] = [
  "Confirm the model-visible tool list contains only ghost_exam/* tools: run " +
    "`codex debug prompt-input --json` with this exact built config (no examinee, " +
    "no credential inspection) and assert no built-in `shell`, `apply_patch`, " +
    "`read_file`, `view_image`, or `web_search` tool is listed.",
  "Confirm `--ignore-user-config` plus `--ephemeral` leaves no project-level or " +
    "`CODEX_HOME` tool grant active (enterprise/managed config can re-add tools): " +
    "diff the effective config layers and assert zero non-ghost_exam MCP servers.",
];

/** Arguments for {@link buildCodexLaunch}, beyond the shared AttemptContext. */
export interface BuildCodexLaunchOptions {
  /** Absolute path to the Codex CLI binary (no PATH lookup). */
  readonly cliPath?: string;
  /**
   * Whether to pin `model_reasoning_effort=medium` (the flagship plan). Default
   * true. A non-flagship model that does not accept the key can pass `false`.
   */
  readonly fixFlagshipReasoningEffort?: boolean;
}

/** What {@link parseCodexLog} recovers from a `codex exec --json` log. */
export interface ParsedCodexLog extends ParsedLog {}

/**
 * Raw credential/config env vars never passed through to the child. `CODEX_HOME`
 * is intentionally *not* stripped: the subscription login lives there and the
 * CLI reads it for auth even with `--ignore-user-config`. The adapter never
 * sets or relocates it, so the user's login stays exactly where it is (R2.7).
 */
const RAW_CREDENTIAL_ENV_VARS: readonly string[] = [
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "CODEX_API_KEY",
  "ANTHROPIC_API_KEY",
];

/**
 * Build the verified headless `codex exec` launch spec from an AttemptContext.
 *
 * The emitted argv runs Codex non-interactively, JSON-streamed, in a read-only
 * ephemeral sandbox rooted at the temp workspace, with the user config, rules,
 * and git check all ignored, every listed built-in tool feature disabled, web
 * search disabled, and exactly one MCP server (ghost_exam) configured by
 * absolute path (R4.2, R4.5, R4.7, R2.7). The examinee prompt is the trailing
 * positional argument.
 *
 * Auth is left in `$CODEX_HOME`; the spec never sets, relocates, or embeds a
 * credential, and strips only raw API-key env vars from the child.
 */
export function buildCodexLaunch(
  ctx: AttemptContext,
  options: BuildCodexLaunchOptions = {},
): LaunchSpec {
  const {
    cliPath = "codex",
    fixFlagshipReasoningEffort = true,
  } = options;

  if (ctx.examineePrompt.length === 0) {
    throw new Error(
      "buildCodexLaunch requires the examinee prompt text; codex exec must not start with an empty prompt.",
    );
  }
  if (ctx.requestedModel.length === 0) {
    throw new Error(
      "buildCodexLaunch requires a model id; codex exec -m must not be empty.",
    );
  }

  const configOverrides: string[] = [];
  const pushConfig = (keyValue: string): void => {
    configOverrides.push("-c", keyValue);
  };

  // The sole MCP server, configured by absolute path. `-c` values parse as
  // TOML, so the args array is emitted as a TOML array literal of quoted
  // strings. Only this one server is declared, so the examinee is offered only
  // the ghost-exam tools from MCP (R4.5).
  pushConfig(`mcp_servers.ghost_exam.command=${tomlString(ctx.server.serverCommand)}`);
  pushConfig(`mcp_servers.ghost_exam.args=${tomlStringArray(ctx.server.serverArgs)}`);

  // Disable every built-in tool feature. Each key is a verified `features.*`
  // toggle; value `false` is valid TOML (R4.2).
  for (const feature of CODEX_DISABLED_FEATURES) {
    pushConfig(`features.${feature}=false`);
  }

  // Web search off, by both the string-enum tools key (schema-correct:
  // WebSearchMode is "disabled"|"auto"|"live") and the feature toggle, so the
  // tool is absent regardless of which layer wins.
  pushConfig(`tools.web_search=${tomlString("disabled")}`);
  pushConfig("features.web_search=false");

  // Flagship fixed reasoning effort (R4.2, by plan).
  if (fixFlagshipReasoningEffort) {
    pushConfig(
      `model_reasoning_effort=${tomlString(CODEX_FLAGSHIP_REASONING_EFFORT)}`,
    );
  }

  const args: string[] = [
    "exec",
    "--model",
    ctx.requestedModel,
    "--cd",
    ctx.workspaceDir,
    "--sandbox",
    "read-only",
    "--ephemeral",
    "--skip-git-repo-check",
    "--ignore-user-config",
    "--ignore-rules",
    "--json",
    ...configOverrides,
    // The examinee prompt is the trailing positional, never read from stdin.
    ctx.examineePrompt,
  ];

  return {
    command: cliPath,
    args,
    cwd: ctx.workspaceDir,
    env: stripRawCredentials(ctx.baseEnv),
    // The prompt is a positional argument; stdin is closed so exec never blocks
    // waiting for piped instructions.
    stdin: "ignore",
    // Codex uses `-c mcp_servers...` on the command line, so no config file is
    // seeded into the workspace. Keeping this empty also means no repo file and
    // no credential is written into the temp dir (R2.2, R2.7).
    seedFiles: [],
  };
}

/**
 * Parse a `codex exec --json` log into the reported model, token usage, and the
 * server-qualified tool calls (R6.3, R6.4, R6.6, R7.1).
 *
 * The log is newline-delimited JSON. Codex emits a session/thread event with
 * the resolved model, `item.completed` events whose `mcp_tool_call` items carry
 * the server and tool names, and a `turn.completed`/`token_count` event whose
 * `usage` block carries the token counts. A field the harness does not report
 * stays `null`, never `0`. Unparseable lines are skipped so a partial log still
 * yields what it can.
 *
 * Fails closed: `parsed` is true only when at least one structured event was
 * recovered. An empty or wholly unparseable log yields `parsed: false`, which
 * drives the Tool_Audit to `unknown` and disqualifies the attempt (R7.4).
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
  let sawStructuredEvent = false;

  for (const line of rawLog.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    let event: unknown;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue; // Skip a malformed line; recover what the rest of the log holds.
    }
    if (!isRecord(event)) {
      continue;
    }
    sawStructuredEvent = true;

    const type = typeof event.type === "string" ? event.type : null;

    // The resolved model appears on the thread/session start event and may be
    // repeated on the turn; keep the last non-null.
    const m = extractModel(event);
    if (m !== null) {
      reportedModel = m;
    }

    // Tool calls arrive as `item.completed` (or `item.started`) carrying an
    // `mcp_tool_call` item. Some Codex builds nest the item under `item`,
    // others inline it; handle both.
    if (type === "item.completed" || type === "item.started") {
      const record = toToolCallRecord(itemOf(event));
      if (record !== null) {
        toolCalls.push(record);
      }
    }

    // Usage arrives on `turn.completed` (nested `usage`) or a `token_count`
    // event (inline or nested `info`/`usage`). Later counts overwrite earlier
    // ones so the final totals win.
    const usage = extractUsage(event);
    if (usage !== null) {
      readUsage(usage, tokens);
    }
  }

  return {
    reportedModel,
    tokens,
    toolCalls,
    parsed: sawStructuredEvent,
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

/** The `item` payload of an item.* event, whether nested or inlined. */
function itemOf(event: Record<string, unknown>): Record<string, unknown> {
  const nested = event.item;
  return isRecord(nested) ? nested : event;
}

/**
 * Read the reported model from the event, checking the common nesting points
 * Codex uses across builds: top-level `model`, `thread.model`, `turn.model`,
 * and `session.model`.
 */
function extractModel(event: Record<string, unknown>): string | null {
  if (typeof event.model === "string") {
    return event.model;
  }
  for (const key of ["thread", "turn", "session"] as const) {
    const nested = event[key];
    if (isRecord(nested) && typeof nested.model === "string") {
      return nested.model;
    }
  }
  return null;
}

/** Find a usage object on a token/turn event, across the known nestings. */
function extractUsage(event: Record<string, unknown>): Record<string, unknown> | null {
  if (isRecord(event.usage)) {
    return event.usage;
  }
  // `token_count` events nest under `info` in some builds.
  const info = event.info;
  if (isRecord(info)) {
    if (isRecord(info.usage)) {
      return info.usage;
    }
    if (isRecord(info.total_token_usage)) {
      return info.total_token_usage;
    }
    if (hasAnyTokenField(info)) {
      return info;
    }
  }
  const type = typeof event.type === "string" ? event.type : null;
  if (type === "token_count" && hasAnyTokenField(event)) {
    return event;
  }
  return null;
}

function hasAnyTokenField(obj: Record<string, unknown>): boolean {
  return (
    "input_tokens" in obj ||
    "output_tokens" in obj ||
    "cached_input_tokens" in obj ||
    "reasoning_output_tokens" in obj
  );
}

/**
 * Convert a Codex thread item into a qualified tool-call record, or null when
 * the item is not an MCP tool call. Codex names the server and tool separately
 * (`server`/`tool`, or `server_name`/`tool_name` on some builds). A built-in
 * tool item (command_execution, file_change, web_search, …) carries no server
 * qualifier and is recorded with `server: null`, so the audit treats it as
 * non-ghost-exam (R7.1). An MCP call to another server resolves to that server.
 */
function toToolCallRecord(item: Record<string, unknown>): ToolCallRecord | null {
  const itemType = typeof item.item_type === "string"
    ? item.item_type
    : typeof item.type === "string"
      ? item.type
      : null;

  if (itemType === "mcp_tool_call") {
    const server = firstString(item.server, item.server_name);
    const leaf = firstString(item.tool, item.tool_name, item.name);
    if (leaf === null) {
      return null;
    }
    if (server === null) {
      // An MCP call with no server qualifier cannot be resolved to ghost_exam.
      return { qualifiedName: leaf, server: null, leaf };
    }
    return { qualifiedName: `${server}/${leaf}`, server, leaf };
  }

  // A built-in tool surface (shell, file edit, web search, image view, …)
  // counts as a non-ghost-exam call: no server qualifier.
  const builtinLeaf = builtinToolLeaf(itemType);
  if (builtinLeaf !== null) {
    return { qualifiedName: builtinLeaf, server: null, leaf: builtinLeaf };
  }

  return null;
}

/**
 * Map a Codex built-in tool item type to a leaf name, or null when the item is
 * not a tool invocation (agent_message, reasoning, error, todo_list, …).
 */
function builtinToolLeaf(itemType: string | null): string | null {
  switch (itemType) {
    case "command_execution":
    case "file_change":
    case "web_search":
    case "image_generation":
    case "view_image":
      return itemType;
    default:
      return null;
  }
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return null;
}

/** Read Codex's usage block into the token fields, leaving absent ones null. */
function readUsage(usage: Record<string, unknown>, tokens: Mutable<ReceiptTokensT>): void {
  const input = numberOrNull(usage.input_tokens);
  if (input !== null) {
    tokens.inputTokens = input;
  }
  const cached = numberOrNull(usage.cached_input_tokens);
  if (cached !== null) {
    tokens.cachedInputTokens = cached;
  }
  const output = numberOrNull(usage.output_tokens);
  if (output !== null) {
    tokens.outputTokens = output;
  }
  const reasoning = numberOrNull(usage.reasoning_output_tokens);
  if (reasoning !== null) {
    tokens.reasoningTokens = reasoning;
  }
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Derive the child env from a base env with raw credential vars removed. */
function stripRawCredentials(
  baseEnv: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const drop = new Set<string>(RAW_CREDENTIAL_ENV_VARS);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value === undefined || drop.has(key)) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

/** Quote a string as a TOML basic string for a `-c key=value` override. */
function tomlString(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/** Render an array of strings as a TOML array literal of basic strings. */
function tomlStringArray(values: readonly string[]): string {
  return `[${values.map(tomlString).join(",")}]`;
}
