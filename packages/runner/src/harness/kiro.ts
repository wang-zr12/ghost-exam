// Kiro (subscription) harness adapter: a pure launch-spec builder and a pure
// `kiro-cli chat --output-format stream-json` log parser. This module spawns
// nothing and does no I/O. The caller (the attempt runner) owns spawning,
// workspace setup, and all file writes.
//
// The adapter implements the shared `Harness` interface (see ./types.ts): it
// turns an `AttemptContext` into a `LaunchSpec`, declares the `examinee` agent
// config to seed into the workspace, and parses a Raw_Log into a `ParsedLog`.
// It redefines none of those shared types.
//
// Kiro runs on the operator's own Kiro login. The adapter never reads,
// relocates, embeds, or copies a credential, and strips only raw API-key env
// vars from the child so the launch uses the CLI's subscription login as it
// already sits on disk (R4.3, R2.7, R19.4).
//
// The examinee agent is isolated by construction: its `tools` list names only
// the ghost-exam MCP server, its `mcpServers` declares only the ghost-exam
// server by absolute path, and it carries no hooks, no resources (steering /
// knowledge), and an empty, unbiased `prompt` so the examinee prompt arrives
// solely through the `chat` input and the memo through `start_exam`. Discovery
// is local-only: the agent config is seeded into the temp workspace and the CLI
// is launched with that workspace as cwd, so no global agent, hook, or
// knowledge file is loaded.
//
// The verified command line was checked against the installed `kiro-cli 3.8.1`
// (`kiro-cli chat --help`, `kiro-cli chat --list-models -f json`) on the build
// machine. Only `--help` and the model list were read; no credential was
// inspected (R4.6). The 3.8.1 (V3) engine takes both V3 and legacy tool names,
// so the launch pins `--agent-engine v3` to keep the agent config format and
// the `--trust-tools` semantics deterministic.

import type {
  AttemptContext,
  Harness,
  LaunchSpec,
  ParsedLog,
  SeedFile,
} from "./types.js";
import type { ToolCallRecord } from "../receipt/toolAudit.js";
import type { ReceiptTokensT } from "../contracts.js";

/** The Kiro harness name, as recorded in the Candidate identity. */
export const KIRO_HARNESS_NAME = "kiro" as const;

/** The ghost-exam MCP server name every ghost-exam tool must resolve to. */
export const GHOST_EXAM_SERVER = "ghost_exam" as const;

/** The examinee agent name referenced by `--agent`. */
export const EXAMINEE_AGENT_NAME = "examinee" as const;

/**
 * The `--trust-tools` value: trust only the ghost-exam MCP server. `@server`
 * trusts every tool on that server and nothing else, so no built-in or foreign
 * tool can run without a prompt (and under `--no-interactive` an untrusted tool
 * is refused, not auto-approved).
 */
export const KIRO_TRUST_TOOLS = `@${GHOST_EXAM_SERVER}` as const;

/** The seeded agent config file name, discovered locally in the workspace. */
export const EXAMINEE_AGENT_FILE = `.kiro/cli-agents/${EXAMINEE_AGENT_NAME}.json`;

/** Arguments for {@link buildKiroLaunch}, beyond the shared AttemptContext. */
export interface BuildKiroLaunchOptions {
  /** Absolute path to the kiro-cli binary (no PATH lookup). Default `kiro-cli`. */
  readonly cliPath?: string;
}

/** What {@link parseKiroLog} recovers from a Kiro ACP stream-json log. */
export interface ParsedKiroLog extends ParsedLog {
  /** Harness-reported credits for this run, or `null` when not reported. */
  readonly credits: number | null;
}

/**
 * Raw credential/config env vars never passed through to the child. The Kiro
 * login lives in the user's Kiro config directory, which the adapter never
 * reads, sets, or relocates, so the subscription login stays exactly where it
 * is (R2.7). Only raw API-key shaped vars are dropped (R19.4).
 */
const RAW_CREDENTIAL_ENV_VARS: readonly string[] = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "KIRO_API_KEY",
  "AWS_BEARER_TOKEN_BEDROCK",
];

/**
 * Build the examinee agent config JSON that isolates the examinee to the
 * ghost-exam MCP server alone.
 *
 * The config:
 *  - names the sole ghost-exam MCP server under `mcpServers`, by absolute path,
 *    with the per-attempt server env (so the server knows the task and where to
 *    write the Trace), matching the handshake the runner builds (R2.3, R2.4);
 *  - lists only `@ghost_exam` in `tools`, so no built-in tool is offered (R4.5);
 *  - grants `mcp` only to `ghost_exam/*` and denies everything else, so even a
 *    stray tool cannot act;
 *  - carries no `hooks`, no `resources` (no steering / knowledge), and an empty
 *    `prompt`, so the agent adds no instruction of its own — the examinee prompt
 *    is identical and unbiased for every harness, arriving only through `chat`
 *    input and the memo through `start_exam` (R3.1).
 */
export function buildExamineeAgentConfig(
  ctx: AttemptContext,
): Record<string, unknown> {
  return {
    name: EXAMINEE_AGENT_NAME,
    description: "Ghost Exam examinee. Ghost-exam MCP tools only.",
    // Offer exactly the ghost-exam MCP server's tools and nothing else. No
    // built-in tool name (fs_read, fs_write, shell, code, …) appears here.
    tools: [`@${GHOST_EXAM_SERVER}`],
    // The sole MCP server, by absolute path, with the per-attempt handshake env.
    mcpServers: {
      [GHOST_EXAM_SERVER]: {
        command: ctx.server.serverCommand,
        args: [...ctx.server.serverArgs],
        env: { ...ctx.server.env },
      },
    },
    permissions: {
      rules: [
        {
          capability: "mcp",
          match: [`${GHOST_EXAM_SERVER}/*`],
          effect: "allow",
        },
        // Fail closed: deny every other tool capability so nothing outside the
        // ghost-exam server can act even if discovery surfaces it.
        { capability: "fs_read", match: ["**"], effect: "deny" },
        { capability: "fs_write", match: ["**"], effect: "deny" },
        { capability: "shell", match: ["*"], effect: "deny" },
      ],
    },
    // No steering, no knowledge, no project resources.
    resources: [],
    // No hooks.
    hooks: {},
    // No agent prompt: the examinee prompt is the single versioned prompt the
    // runner passes on the command line; the agent adds nothing.
    prompt: "",
  };
}

/**
 * Build the verified headless `kiro-cli chat` launch spec from an AttemptContext.
 *
 * The emitted argv runs Kiro non-interactively on the V3 engine with the
 * examinee agent, the requested model, ACP events streamed as JSON Lines,
 * trusting only the ghost-exam MCP server, and skipping the workspace-trust
 * prompt for this launch only (R4.3, R4.5). The examinee prompt is the trailing
 * positional `INPUT`. The examinee agent config is seeded into the workspace so
 * discovery is local-only; no global agent, hook, or knowledge file is loaded.
 *
 * Auth stays in the user's Kiro config; the spec never sets, relocates, or
 * embeds a credential, and strips only raw API-key env vars from the child.
 */
export function buildKiroLaunch(
  ctx: AttemptContext,
  options: BuildKiroLaunchOptions = {},
): LaunchSpec {
  const { cliPath = "kiro-cli" } = options;

  if (ctx.examineePrompt.length === 0) {
    throw new Error(
      "buildKiroLaunch requires the examinee prompt text; kiro-cli chat must not start with an empty prompt.",
    );
  }
  if (ctx.requestedModel.length === 0) {
    throw new Error(
      "buildKiroLaunch requires a model id; kiro-cli chat --model must not be empty.",
    );
  }

  const agentConfig = buildExamineeAgentConfig(ctx);
  const seedFiles: SeedFile[] = [
    {
      relPath: EXAMINEE_AGENT_FILE,
      contents: `${JSON.stringify(agentConfig, null, 2)}\n`,
    },
  ];

  const args: string[] = [
    "chat",
    "--no-interactive",
    // Pin the V3 engine so the agent-config format and --trust-tools semantics
    // are deterministic across CLI builds.
    "--agent-engine",
    "v3",
    "--agent",
    EXAMINEE_AGENT_NAME,
    "--model",
    ctx.requestedModel,
    "--output-format",
    "stream-json",
    "--trust-tools",
    KIRO_TRUST_TOOLS,
    // Trust the seeded workspace for this launch only; the decision is not
    // saved, so nothing about the examinee workspace persists.
    "--trust-workspace",
    // The examinee prompt is the trailing positional INPUT, never read from
    // stdin, so the run never blocks waiting for piped input.
    ctx.examineePrompt,
  ];

  return {
    command: cliPath,
    args,
    cwd: ctx.workspaceDir,
    env: stripRawCredentials(ctx.baseEnv),
    stdin: "ignore",
    seedFiles,
  };
}

/**
 * Parse a `kiro-cli chat --output-format stream-json` log into the reported
 * model, token usage, harness-reported credits, and the server-qualified tool
 * calls (R6.3, R6.4, R6.6, R7.1).
 *
 * The log is newline-delimited, one self-describing ACP event per line. Across
 * the known event shapes this parser reads:
 *  - the reported model from a session/init event (`model`, or a nested
 *    `model_id` / `session.model`), kept distinct from the requested id;
 *  - tool calls from `tool_call` session updates (ACP `session/update` with
 *    `params.update.sessionUpdate === "tool_call"`) or a top-level `tool_call`
 *    event, by server-qualified name (`@server/leaf` or `server/leaf`);
 *  - token usage and credits from a usage / result / turn event; a field the
 *    harness does not report stays `null`, never `0`.
 *
 * Unparseable lines are skipped so a partial log still yields what it can.
 * Fails closed: `parsed` is true only when at least one structured event was
 * recovered. An empty or wholly unparseable log yields `parsed: false`, which
 * drives the Tool_Audit to `unknown` and disqualifies the attempt (R7.4).
 */
export function parseKiroLog(rawLog: string): ParsedKiroLog {
  let reportedModel: string | null = null;
  let credits: number | null = null;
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

    // The reported model appears on the init/session event; keep the last
    // non-null so a later authoritative value wins.
    const m = extractModel(event);
    if (m !== null) {
      reportedModel = m;
    }

    // Tool calls: an ACP `session/update` notification carrying a `tool_call`
    // update, or a top-level `tool_call` event. Both are handled.
    const toolName = extractToolCallName(event);
    if (toolName !== null) {
      toolCalls.push(toToolCallRecord(toolName));
    }

    // Usage and credits arrive on a usage/result/turn event; later counts win.
    const usage = extractUsage(event);
    if (usage !== null) {
      readUsage(usage, tokens);
    }
    const c = extractCredits(event);
    if (c !== null) {
      credits = c;
    }
  }

  return {
    reportedModel,
    tokens,
    toolCalls,
    credits,
    parsed: sawStructuredEvent,
  };
}

/** The Kiro Harness: a launch-spec builder and a log parser, nothing else. */
export function createKiroHarness(
  version: string,
  options: BuildKiroLaunchOptions = {},
): Harness {
  return {
    name: KIRO_HARNESS_NAME,
    version,
    buildLaunchSpec(ctx: AttemptContext): LaunchSpec {
      return buildKiroLaunch(ctx, options);
    },
    parseLog(raw: string): ParsedLog {
      return parseKiroLog(raw);
    },
  };
}

// --- helpers (pure) --------------------------------------------------------

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The `params` payload of an ACP notification, when present. */
function paramsOf(event: Record<string, unknown>): Record<string, unknown> | null {
  return isRecord(event.params) ? event.params : null;
}

/** The `update` payload of a `session/update` notification, when present. */
function updateOf(event: Record<string, unknown>): Record<string, unknown> | null {
  const params = paramsOf(event);
  if (params !== null && isRecord(params.update)) {
    return params.update;
  }
  if (isRecord(event.update)) {
    return event.update;
  }
  return null;
}

/**
 * Read the reported model from the event across the known nesting points: a
 * top-level `model` / `model_id`, or a nested `session` / `params`.
 */
function extractModel(event: Record<string, unknown>): string | null {
  const direct = firstString(event.model, event.model_id, event.modelId);
  if (direct !== null) {
    return direct;
  }
  const params = paramsOf(event);
  const candidates = [
    event.session,
    params,
    params !== null ? params.session : null,
    updateOf(event),
  ];
  for (const nested of candidates) {
    if (isRecord(nested)) {
      const m = firstString(nested.model, nested.model_id, nested.modelId);
      if (m !== null) {
        return m;
      }
    }
  }
  return null;
}

/**
 * Recover the raw tool name from a tool-call event, or null when the event is
 * not a tool call. Handles the ACP `session/update` tool_call update and a
 * top-level `tool_call` event; reads the qualified name from `title`,
 * `toolName`, `tool_name`, or `name`.
 */
function extractToolCallName(event: Record<string, unknown>): string | null {
  const method = typeof event.method === "string" ? event.method : null;
  const type = typeof event.type === "string" ? event.type : null;

  const update = updateOf(event);
  if (update !== null) {
    const kind = firstString(update.sessionUpdate, update.type);
    if (kind === "tool_call") {
      return toolNameFrom(update);
    }
  }

  if (type === "tool_call" || method === "tool_call") {
    return toolNameFrom(event);
  }

  // Some builds nest the tool call under `params` without an `update` wrapper.
  const params = paramsOf(event);
  if (params !== null) {
    const kind = firstString(params.sessionUpdate, params.type);
    if (kind === "tool_call") {
      return toolNameFrom(params);
    }
  }

  return null;
}

/** Read the tool name field from a tool-call payload, across spellings. */
function toolNameFrom(payload: Record<string, unknown>): string | null {
  return firstString(
    payload.toolName,
    payload.tool_name,
    payload.name,
    payload.title,
  );
}

/**
 * Convert a Kiro tool name into a qualified record. Kiro names MCP tools with
 * the server qualifier as `@<server>/<leaf>` or `<server>/<leaf>`. A built-in
 * tool carries no server qualifier (`fs_read`, `execute_bash`, …) and is
 * recorded with `server: null`, so the audit treats it as non-ghost-exam
 * (R7.1). A foreign MCP server resolves to that server, never ghost_exam.
 */
function toToolCallRecord(name: string): ToolCallRecord {
  const unprefixed = name.startsWith("@") ? name.slice(1) : name;
  const slash = unprefixed.indexOf("/");
  if (slash > 0) {
    const server = unprefixed.slice(0, slash);
    const leaf = unprefixed.slice(slash + 1);
    return { qualifiedName: `${server}/${leaf}`, server, leaf };
  }
  // No server qualifier: a built-in tool, never ghost-exam.
  return { qualifiedName: unprefixed, server: null, leaf: unprefixed };
}

/** Find a usage object on a usage/result/turn event, across the nestings. */
function extractUsage(
  event: Record<string, unknown>,
): Record<string, unknown> | null {
  if (isRecord(event.usage)) {
    return event.usage;
  }
  for (const nested of [event.result, event.turn, paramsOf(event), updateOf(event)]) {
    if (isRecord(nested)) {
      if (isRecord(nested.usage)) {
        return nested.usage;
      }
      if (hasAnyTokenField(nested)) {
        return nested;
      }
    }
  }
  if (hasAnyTokenField(event)) {
    return event;
  }
  return null;
}

function hasAnyTokenField(obj: Record<string, unknown>): boolean {
  return (
    "input_tokens" in obj ||
    "inputTokens" in obj ||
    "output_tokens" in obj ||
    "outputTokens" in obj ||
    "cached_input_tokens" in obj ||
    "cachedInputTokens" in obj ||
    "reasoning_tokens" in obj ||
    "reasoningTokens" in obj
  );
}

/** Read Kiro's usage block into the token fields, leaving absent ones null. */
function readUsage(
  usage: Record<string, unknown>,
  tokens: Mutable<ReceiptTokensT>,
): void {
  const input = numberOrNull(usage.input_tokens ?? usage.inputTokens);
  if (input !== null) {
    tokens.inputTokens = input;
  }
  const cached = numberOrNull(
    usage.cached_input_tokens ?? usage.cachedInputTokens,
  );
  if (cached !== null) {
    tokens.cachedInputTokens = cached;
  }
  const output = numberOrNull(usage.output_tokens ?? usage.outputTokens);
  if (output !== null) {
    tokens.outputTokens = output;
  }
  const reasoning = numberOrNull(
    usage.reasoning_tokens ?? usage.reasoningTokens,
  );
  if (reasoning !== null) {
    tokens.reasoningTokens = reasoning;
  }
}

/** Find a reported credits figure on the event, across the known nestings. */
function extractCredits(event: Record<string, unknown>): number | null {
  const direct = numberOrNull(event.credits);
  if (direct !== null) {
    return direct;
  }
  for (const nested of [event.usage, event.result, event.turn, paramsOf(event), updateOf(event)]) {
    if (isRecord(nested)) {
      const c = numberOrNull(nested.credits);
      if (c !== null) {
        return c;
      }
    }
  }
  return null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return null;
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
