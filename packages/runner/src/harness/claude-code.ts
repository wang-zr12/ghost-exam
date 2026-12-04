// Claude Code harness adapter: a pure launch-spec builder and a pure
// stream-json log parser. This module spawns nothing and does no I/O. The
// caller (the attempt runner) owns spawning, workspace setup, and file writes.
//
// The design records the verified Claude Code command line (Requirement 4.6).
// This adapter emits that argv and the MCP config, and parses Claude's
// `--output-format stream-json` events for the reported model, token usage, and
// the server-qualified tool-call names that feed the Tool_Audit.
//
// Claude Code runs on the operator's own Claude subscription. The adapter never
// reads, embeds, or copies a credential, and it strips raw API-key environment
// variables from the child environment so the launch uses subscription auth
// only (R4.7, R19.4). No module-level value here is a live call.

/**
 * A single tool call recovered from a harness log, named by its full
 * server-qualified name (for example `ghost_exam/start_exam`). The audit
 * resolves ghost-exam membership by this qualified name, never by the bare leaf
 * name, so a foreign tool that happens to be called `type` is still counted as
 * non-ghost-exam (R7.1).
 */
export interface ToolCallRecord {
  /** Full server-qualified tool name as reported by the harness. */
  readonly qualifiedName: string;
  /** The MCP server qualifier, or `null` when the name carries none. */
  readonly server: string | null;
  /** The bare leaf tool name. */
  readonly leaf: string;
}

/** Token usage, each field a number or `null` for "not reported" (never `0`). */
export interface ParsedTokens {
  readonly inputTokens: number | null;
  readonly cachedInputTokens: number | null;
  readonly outputTokens: number | null;
  readonly reasoningTokens: number | null;
}

/**
 * A recorded pre-action infrastructure failure: an attempt that died before the
 * examinee's first tool call (an expired login, a rate limit, a crash). The
 * runner records it with outcome `error` and excludes it from rates (R12.2).
 * It is derived from the log alone, never guessed.
 */
export interface ClaudeInfrastructureError {
  /** `auth` for an authentication/login failure, else a generic pre-action error. */
  readonly kind: "auth" | "error";
  /** The harness's own error text, verbatim and credential-free. */
  readonly message: string;
}

/** What `parseClaudeLog` recovers from a Claude Code stream-json log. */
export interface ParsedClaudeLog {
  /**
   * The model as reported by the harness, kept distinct from the request. Taken
   * from the authoritative `system`/`init` event (the model Claude Code says it
   * will run), not from a synthetic error placeholder. Claude Code labels an
   * error/synthetic assistant message and the failing `result` with the model
   * id `<synthetic>`; that placeholder is never recorded as the reported model.
   */
  readonly reportedModel: string | null;
  readonly tokens: ParsedTokens;
  /** Every tool call seen, in order, by server-qualified name. */
  readonly toolCalls: readonly ToolCallRecord[];
  /**
   * Whether the log carried at least one real examinee tool-call record. This,
   * not the mere presence of a model or token figure, is the evidence the
   * Tool_Audit trusts: with no actual tool-call record the audit fails closed
   * (`audited: false`), so a pre-action failure is never read as a clean run
   * (R7.4).
   */
  readonly sawToolCall: boolean;
  /**
   * A pre-action infrastructure failure, when the run reported an error
   * (`result.is_error`) before any tool call. `null` when the run acted or
   * reported no pre-action error (R12.2).
   */
  readonly infrastructureError: ClaudeInfrastructureError | null;
}

/**
 * Claude Code's placeholder model id for a synthetic (error) message. It is not
 * a real model id and must never be recorded as the reported model: an auth
 * failure yields a synthetic assistant message and a failing `result`, both
 * tagged `<synthetic>`, while the authoritative id lives on the init event.
 */
export const SYNTHETIC_MODEL = "<synthetic>" as const;

/** The spawn plan returned by `buildClaudeLaunch`. The caller spawns it. */
export interface ClaudeLaunchSpec {
  /** Absolute path to the Claude Code CLI binary. */
  readonly command: string;
  /** Argv after `command`, in the exact order the design records. */
  readonly args: readonly string[];
  /** Working directory: the supplied temp workspace (R2.4, R4.*). */
  readonly cwd: string;
  /**
   * Environment to pass to the child. The supplied base env with raw API-key
   * variables removed so the launch uses the CLI's subscription login only.
   */
  readonly env: Readonly<Record<string, string>>;
  /** stdin is closed: headless `-p` must not read from a terminal. */
  readonly stdin: "ignore";
  /** The MCP config to write into the workspace before spawning. */
  readonly mcpConfig: ClaudeMcpConfig;
  /** Absolute path the MCP config must be written to (matches `--mcp-config`). */
  readonly mcpConfigPath: string;
}

/**
 * The strict MCP config written into the workspace. It declares exactly one
 * server, the ghost-exam server, so with `--strict-mcp-config` the examinee is
 * offered only the ghost-exam tools (R4.1, R4.5).
 */
export interface ClaudeMcpConfig {
  readonly mcpServers: {
    readonly ghost_exam: {
      readonly command: string;
      readonly args: readonly string[];
    };
  };
}

/** The ghost-exam MCP server name. The qualifier every tool must resolve to. */
export const GHOST_EXAM_SERVER = "ghost_exam" as const;

/**
 * The ghost-exam tools, qualified to the server, listed for `--allowedTools`.
 * Claude Code names MCP tools `mcp__<server>__<tool>`. Restricting
 * `--allowedTools` to exactly these forbids every other tool, in addition to
 * `--tools ""` disabling all built-ins (R4.1, R4.5).
 */
export const GHOST_EXAM_TOOL_LEAVES = [
  "start_exam",
  "list_tasks",
  "look",
  "type",
  "press",
  "wait",
  "restart",
  "submit",
] as const;

/** Claude Code's MCP tool-name prefix, `mcp__<server>__`. */
const CLAUDE_MCP_PREFIX = `mcp__${GHOST_EXAM_SERVER}__`;

/** The `mcp__ghost_exam__<leaf>` names passed to `--allowedTools`. */
const GHOST_EXAM_ALLOWED_TOOLS: readonly string[] = GHOST_EXAM_TOOL_LEAVES.map(
  (leaf) => `${CLAUDE_MCP_PREFIX}${leaf}`,
);

/**
 * Raw API-key environment variables stripped from the child. Claude Code must
 * use the subscription login, not a raw key, and no key may leak into a launch
 * or a log (R4.7, R19.4). Credential files are never read or copied.
 */
const RAW_CREDENTIAL_ENV_VARS: readonly string[] = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_API_KEY",
  "AWS_BEARER_TOKEN_BEDROCK",
];

/** Arguments for {@link buildClaudeLaunch}. All paths must be absolute. */
export interface BuildClaudeLaunchArgs {
  /** Absolute path to the Claude Code CLI binary (no PATH lookup, R4.*). */
  readonly cliPath: string;
  /** The model id requested on the command line (`--model`). */
  readonly model: string;
  /** The examinee prompt text, passed as the print argument to `-p`. */
  readonly examineePrompt: string;
  /** The supplied temp workspace; used as cwd and as the MCP config root. */
  readonly workspaceDir: string;
  /** Absolute path to the built ghost-exam MCP server entry. */
  readonly mcpServerCommand: string;
  /** Argv for the ghost-exam MCP server command. */
  readonly mcpServerArgs?: readonly string[];
  /** The base environment to derive the child env from (defaults to empty). */
  readonly baseEnv?: Readonly<Record<string, string | undefined>>;
  /** The MCP config file name inside the workspace (defaults to `mcp.json`). */
  readonly mcpConfigFileName?: string;
}

/**
 * Build the verified headless Claude Code launch spec.
 *
 * The emitted argv runs Claude Code with `-p <examineePrompt>` (the print flag
 * carries the actual examinee prompt as input, so it never starts print with no
 * input), `--verbose --output-format stream-json`, a strict single-server MCP
 * config, `--restricted`, `--strict-mcp-config`, `--tools ""` to disable all
 * built-ins, `--allowedTools` restricted to the ghost-exam MCP tools,
 * `--permission-mode dontAsk`, `--no-session-persistence`, and `--model`
 * (R4.1, R4.5, R4.7). There is no model fallback and no extra tool.
 *
 * The child cwd is the supplied temp workspace, and the child env is the base
 * env with raw API-key variables removed so the CLI's subscription auth is
 * used and no raw key reaches the child or a log. stdin is closed.
 */
export function buildClaudeLaunch(args: BuildClaudeLaunchArgs): ClaudeLaunchSpec {
  const {
    cliPath,
    model,
    examineePrompt,
    workspaceDir,
    mcpServerCommand,
    mcpServerArgs = [],
    baseEnv = {},
    mcpConfigFileName = "mcp.json",
  } = args;

  if (examineePrompt.length === 0) {
    throw new Error(
      "buildClaudeLaunch requires the examinee prompt text; headless -p must not start with empty input.",
    );
  }

  const mcpConfig: ClaudeMcpConfig = {
    mcpServers: {
      ghost_exam: {
        command: mcpServerCommand,
        args: [...mcpServerArgs],
      },
    },
  };

  // `path` is intentionally not imported here to keep the module free of
  // node:* built-ins; the caller resolves and writes the config file. The spec
  // reports a POSIX-style join that the caller may re-resolve with `path`.
  const mcpConfigPath = joinWorkspace(workspaceDir, mcpConfigFileName);

  const args_: string[] = [
    "-p",
    examineePrompt,
    "--model",
    model,
    "--verbose",
    "--output-format",
    "stream-json",
    "--mcp-config",
    mcpConfigPath,
    "--strict-mcp-config",
    "--tools",
    "",
    "--restricted",
    "--allowedTools",
    GHOST_EXAM_ALLOWED_TOOLS.join(","),
    "--permission-mode",
    "dontAsk",
    "--no-session-persistence",
  ];

  return {
    command: cliPath,
    args: args_,
    cwd: workspaceDir,
    env: stripRawCredentials(baseEnv),
    stdin: "ignore",
    mcpConfig,
    mcpConfigPath,
  };
}

/**
 * Parse a Claude Code `stream-json` log into the reported model, token usage,
 * the server-qualified tool calls, and any pre-action infrastructure failure
 * (R6.3, R6.4, R6.6, R7.1, R12.2).
 *
 * The log is newline-delimited JSON. The `system`/`init` event carries the
 * authoritative model id Claude Code will run and the offered tools; the final
 * `result` event carries the `usage` block and, on success, a confirming model
 * id. `tool_use` content blocks in `assistant` messages carry the tool names
 * (`mcp__<server>__<leaf>`).
 *
 * The reported model is taken from the init event and never overwritten by the
 * synthetic placeholder (`<synthetic>`) that Claude Code stamps on an error
 * assistant message and on a failing `result`. A field the harness does not
 * report stays `null`, never `0`. Unparseable lines are skipped so a partial
 * log still yields what it can.
 *
 * When the `result` event reports an error (`is_error: true`) and no real
 * tool call was seen first, the run died before the examinee's first action:
 * `infrastructureError` records it (classified `auth` when the message names an
 * authentication/login failure, else `error`) and `sawToolCall` stays false, so
 * the caller's audit fails closed. A log with no tool-call record yields an
 * empty `toolCalls` and `sawToolCall: false`.
 *
 * @param rawLog the full stdout of a Claude Code headless run.
 */
export function parseClaudeLog(rawLog: string): ParsedClaudeLog {
  let reportedModel: string | null = null;
  const tokens: {
    inputTokens: number | null;
    cachedInputTokens: number | null;
    outputTokens: number | null;
    reasoningTokens: number | null;
  } = {
    inputTokens: null,
    cachedInputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
  };
  const toolCalls: ToolCallRecord[] = [];
  let infrastructureError: ClaudeInfrastructureError | null = null;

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

    const type = typeof event.type === "string" ? event.type : null;

    if (type === "system") {
      // The init event is authoritative for the model Claude Code will run.
      const m = realModel(event.model);
      if (m !== null) {
        reportedModel = m;
      }
    }

    if (type === "assistant") {
      collectToolCalls(event, toolCalls);
      // An assistant message also carries the model, but a synthetic error
      // placeholder (`<synthetic>`) must never override the real init id. Keep
      // the first real, non-synthetic id only if the init event gave none.
      const m = realModel(assistantModel(event));
      if (m !== null && reportedModel === null) {
        reportedModel = m;
      }
    }

    if (type === "result") {
      // The failing result is tagged `<synthetic>`; only a real id is kept, and
      // only when the init/assistant events gave none.
      const m = realModel(event.model);
      if (m !== null && reportedModel === null) {
        reportedModel = m;
      }
      readUsage(event.usage, tokens);
      // A result error before any tool call is a pre-action infrastructure
      // failure. Classify it from the message; never guess beyond the log.
      if (event.is_error === true && toolCalls.length === 0) {
        infrastructureError = classifyResultError(event.result);
      }
    }
  }

  return {
    reportedModel,
    tokens,
    toolCalls,
    sawToolCall: toolCalls.length > 0,
    infrastructureError,
  };
}

// --- helpers (pure) --------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Return a real model id, or null for an absent, empty, or synthetic
 * placeholder value. Claude Code tags error/synthetic messages and the failing
 * `result` with `<synthetic>`, which is not a model id and must never be
 * recorded as the reported model (R6.3).
 */
function realModel(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }
  return value === SYNTHETIC_MODEL ? null : value;
}

/**
 * Classify a failing `result.result` message as an authentication failure or a
 * generic pre-action error. The match is on the message text alone, verbatim;
 * no credential is ever read, and the message is assumed credential-free as
 * Claude Code emits it.
 */
function classifyResultError(result: unknown): ClaudeInfrastructureError {
  const message = typeof result === "string" ? result : "";
  const kind = /\b(auth|authenticat|oauth|login|session expired|credential|token)\b/i.test(
    message,
  )
    ? "auth"
    : "error";
  return { kind, message };
}

/** Read the reported model from an assistant event's nested message. */
function assistantModel(event: Record<string, unknown>): string | null {
  const message = event.message;
  if (isRecord(message) && typeof message.model === "string") {
    return message.model;
  }
  return null;
}

/** Append every `tool_use` block in an assistant message as a ToolCallRecord. */
function collectToolCalls(
  event: Record<string, unknown>,
  out: ToolCallRecord[],
): void {
  const message = event.message;
  if (!isRecord(message)) {
    return;
  }
  const content = message.content;
  if (!Array.isArray(content)) {
    return;
  }
  for (const block of content) {
    if (
      isRecord(block) &&
      block.type === "tool_use" &&
      typeof block.name === "string"
    ) {
      out.push(toToolCallRecord(block.name));
    }
  }
}

/**
 * Convert a Claude tool name into a qualified record. Claude names MCP tools
 * `mcp__<server>__<leaf>`; a built-in tool has no server qualifier. The audit
 * resolves ghost-exam membership by `server`, so a foreign MCP tool on another
 * server and a built-in both read as non-ghost-exam.
 */
function toToolCallRecord(name: string): ToolCallRecord {
  if (name.startsWith("mcp__")) {
    const rest = name.slice("mcp__".length);
    const sep = rest.indexOf("__");
    if (sep > 0) {
      const server = rest.slice(0, sep);
      const leaf = rest.slice(sep + 2);
      return { qualifiedName: `${server}/${leaf}`, server, leaf };
    }
  }
  // A built-in or otherwise unqualified tool: no server, leaf is the whole name.
  return { qualifiedName: name, server: null, leaf: name };
}

/** Read Claude's usage block into the token fields, leaving absent ones null. */
function readUsage(
  usage: unknown,
  tokens: {
    inputTokens: number | null;
    cachedInputTokens: number | null;
    outputTokens: number | null;
    reasoningTokens: number | null;
  },
): void {
  if (!isRecord(usage)) {
    return;
  }
  tokens.inputTokens = numberOrNull(usage.input_tokens);
  // Claude reports a cache read; cache-creation is a separate field we fold in.
  const cacheRead = numberOrNull(usage.cache_read_input_tokens);
  const cacheCreate = numberOrNull(usage.cache_creation_input_tokens);
  tokens.cachedInputTokens = sumOrNull(cacheRead, cacheCreate);
  tokens.outputTokens = numberOrNull(usage.output_tokens);
  // Claude headless does not report a separate reasoning-token count; leave it
  // null (never 0) unless a future field appears.
  tokens.reasoningTokens = numberOrNull(
    (usage as Record<string, unknown>).reasoning_tokens,
  );
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Sum two optional counts; null only when both are absent. */
function sumOrNull(a: number | null, b: number | null): number | null {
  if (a === null && b === null) {
    return null;
  }
  return (a ?? 0) + (b ?? 0);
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

/**
 * Join a workspace directory and a file name with a single forward slash,
 * trimming a trailing separator. Pure and platform-neutral so this module
 * imports no node:* built-in; the caller may re-resolve with `path`.
 */
function joinWorkspace(dir: string, fileName: string): string {
  const base = dir.replace(/[\\/]+$/, "");
  return `${base}/${fileName}`;
}
