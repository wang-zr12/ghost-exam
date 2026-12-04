// Codex app-server JSON-RPC protocol helpers (pure).
//
// The Codex driver child speaks JSON-RPC over the CLI's stdin/stdout
// (`codex app-server`). This module holds the pure pieces of that conversation
// so they can be unit-tested with local mocks, never a hosted model:
//
//   - the exact initialize / thread.start / turn.start request params;
//   - the dynamic-tools namespace built from the ghost MCP server's own
//     listTools result (so descriptions/inputSchemas match the server exactly);
//   - the guard that decides whether an incoming `item/tool/call` request is an
//     allowed ghost-exam tool, mapping its arguments to the real MCP
//     `callTool`, and failing closed (recorded for disqualification) otherwise;
//   - the structured audit record for every tool invocation Codex reports,
//     expected or not, counted once.
//
// It spawns nothing, imports no node:* built-in, and does no I/O.

import type { ToolCallRecord } from "../receipt/toolAudit.js";

/** The ghost-exam MCP server name every ghost-exam tool must resolve to. */
export const GHOST_EXAM_SERVER = "ghost_exam" as const;

/** The dynamic-tools namespace name offered to Codex. */
export const CODEX_TOOL_NAMESPACE = "ghost_exam" as const;

/**
 * The exact seven acting tools an examinee may call. `list_tasks` is an
 * operator tool and is deliberately excluded: the examinee sees only the memo
 * and the screen (exam integrity R1), so the examinee namespace carries the
 * acting tools alone. The guard resolves membership by this set together with
 * the namespace, never by a bare leaf name (R7.1).
 */
export const EXAMINEE_TOOL_NAMES = [
  "start_exam",
  "look",
  "type",
  "press",
  "wait",
  "restart",
  "submit",
] as const;

export type ExamineeToolName = (typeof EXAMINEE_TOOL_NAMES)[number];

const EXAMINEE_TOOL_SET: ReadonlySet<string> = new Set(EXAMINEE_TOOL_NAMES);

/** JSON-RPC protocol version string sent on initialize (app-server handshake). */
export const CODEX_INITIALIZE_PARAMS = {
  clientInfo: { name: "ghost-exam", version: "codex-driver-1" },
  capabilities: { experimentalApi: true },
} as const;

/** One tool as the ghost MCP server's `listTools` returns it. */
export interface McpToolDescriptor {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema: unknown;
}

/** A dynamic-tool entry inside the Codex namespace. */
export interface CodexDynamicTool {
  readonly type: "function";
  readonly name: string;
  readonly description: string;
  readonly inputSchema: unknown;
  readonly deferLoading: false;
}

/** The `dynamicTools` namespace array passed to `thread/start`. */
export interface CodexDynamicNamespace {
  readonly type: "namespace";
  readonly name: string;
  readonly description: string;
  readonly tools: readonly CodexDynamicTool[];
}

/**
 * Assert the ghost MCP server advertises exactly the seven examinee tools, then
 * build the dynamic-tools namespace from the server's own descriptors so the
 * descriptions and inputSchemas handed to Codex match the server verbatim.
 *
 * Fails closed: if `listTools` returns anything other than exactly the seven
 * names (a missing tool, an extra tool, a duplicate, or `list_tasks` leaking
 * into the examinee set), this throws rather than offering a mismatched tool
 * surface. The driver turns that into a recorded infrastructure failure.
 */
export function buildDynamicToolNamespace(
  tools: readonly McpToolDescriptor[],
): CodexDynamicNamespace {
  const names = tools.map((t) => t.name);
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) {
      throw new Error(
        `ghost_exam MCP server listed the tool "${name}" twice; the examinee tool set must be exactly seven distinct tools.`,
      );
    }
    seen.add(name);
  }
  const expected = new Set<string>(EXAMINEE_TOOL_NAMES);
  const missing = [...expected].filter((n) => !seen.has(n));
  const extra = [...seen].filter((n) => !expected.has(n));
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      "ghost_exam MCP server listTools mismatch: expected exactly " +
        `[${EXAMINEE_TOOL_NAMES.join(", ")}]. ` +
        (missing.length > 0 ? `missing [${missing.join(", ")}]. ` : "") +
        (extra.length > 0 ? `unexpected [${extra.join(", ")}]. ` : "") +
        "Refusing to offer a mismatched examinee tool surface.",
    );
  }

  const dynamicTools: CodexDynamicTool[] = tools.map((t) => ({
    type: "function",
    name: t.name,
    description: t.description ?? "",
    inputSchema: t.inputSchema,
    deferLoading: false,
  }));

  return {
    type: "namespace",
    name: CODEX_TOOL_NAMESPACE,
    description: "DOS exam controls",
    tools: dynamicTools,
  };
}

/** Parameters for a `thread/start` JSON-RPC request. */
export interface ThreadStartParams {
  readonly model: string;
  readonly cwd: string;
  readonly ephemeral: true;
  readonly sandbox: "read-only";
  readonly approvalPolicy: "never";
  readonly dynamicTools: readonly CodexDynamicNamespace[];
}

/** Build the exact `thread/start` params the driver sends. */
export function buildThreadStartParams(
  model: string,
  cwd: string,
  namespace: CodexDynamicNamespace,
): ThreadStartParams {
  if (model.length === 0) {
    throw new Error("thread/start requires a model id.");
  }
  if (cwd.length === 0) {
    throw new Error("thread/start requires the temp workspace cwd.");
  }
  return {
    model,
    cwd,
    ephemeral: true,
    sandbox: "read-only",
    approvalPolicy: "never",
    dynamicTools: [namespace],
  };
}

/** Build the `turn/start` input items carrying the examinee prompt verbatim. */
export function buildTurnStartItems(
  examineePrompt: string,
): ReadonlyArray<{ type: "text"; text: string; text_elements: readonly never[] }> {
  if (examineePrompt.length === 0) {
    throw new Error(
      "turn/start requires the examinee prompt; the identical examinee-vN prompt is sent verbatim.",
    );
  }
  return [{ type: "text", text: examineePrompt, text_elements: [] }];
}

/** Parameters for a `turn/start` JSON-RPC request. */
export interface TurnStartParams {
  /** The thread id from the `thread/start` result (`result.thread.id`). */
  readonly threadId: string;
  /** The prompt input items (NOT `items`; app-server expects `input`). */
  readonly input: ReadonlyArray<{
    type: "text";
    text: string;
    text_elements: readonly never[];
  }>;
  /** Reasoning effort, present only when pinned (flagship/fallback → "medium"). */
  readonly effort?: "medium";
}

/**
 * Build the exact `turn/start` params the driver sends. The conductor's local
 * Codex 0.173.0 check rejected the shape `{ items }` with no thread id; the
 * accepted shape is `{ threadId, input }` with the thread id taken from the
 * `thread/start` result's `thread.id` (point 3). When the requested model is
 * pinned, `effort:"medium"` is sent here (point 5).
 */
export function buildTurnStartParams(
  threadId: string,
  examineePrompt: string,
  effort: "medium" | null = null,
): TurnStartParams {
  if (threadId.length === 0) {
    throw new Error(
      "turn/start requires the threadId from the thread/start result (result.thread.id); " +
        "app-server rejects a turn/start that omits it.",
    );
  }
  const params: TurnStartParams = {
    threadId,
    input: buildTurnStartItems(examineePrompt),
  };
  return effort === null ? params : { ...params, effort };
}

/**
 * Extract the thread id from a `thread/start` result. The id lives at
 * `result.thread.id`; a result missing it is a protocol error the driver must
 * fail closed on, not proceed past silently.
 */
export function threadIdFromStartResult(result: unknown): string | null {
  if (result === null || typeof result !== "object") {
    return null;
  }
  const thread = (result as Record<string, unknown>).thread;
  if (thread === null || typeof thread !== "object") {
    return null;
  }
  const id = (thread as Record<string, unknown>).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/** Extract the reported model from a `thread/start` result (`result.model`). */
export function reportedModelFromStartResult(result: unknown): string | null {
  if (result === null || typeof result !== "object") {
    return null;
  }
  const model = (result as Record<string, unknown>).model;
  return typeof model === "string" && model.length > 0 ? model : null;
}

/**
 * The token-usage totals carried by a `thread/tokenUsage/updated` notification.
 * The conductor's local check confirmed the valid payload is
 * `params.tokenUsage.total.{inputTokens,cachedInputTokens,outputTokens,
 * reasoningOutputTokens}` (point 4) — camelCase under `tokenUsage.total`, not a
 * snake_case `usage` object.
 */
export interface CodexTokenUsage {
  readonly inputTokens: number | null;
  readonly cachedInputTokens: number | null;
  readonly outputTokens: number | null;
  readonly reasoningOutputTokens: number | null;
}

/**
 * Read the token totals from a `thread/tokenUsage/updated` params object. Reads
 * `params.tokenUsage.total` and maps its four camelCase fields; any missing or
 * non-finite field is `null` (never 0). Returns null when the payload does not
 * carry a `tokenUsage.total` object at all.
 */
export function readTokenUsageParams(params: unknown): CodexTokenUsage | null {
  if (params === null || typeof params !== "object") {
    return null;
  }
  const usage = (params as Record<string, unknown>).tokenUsage;
  if (usage === null || typeof usage !== "object") {
    return null;
  }
  const total = (usage as Record<string, unknown>).total;
  if (total === null || typeof total !== "object") {
    return null;
  }
  const t = total as Record<string, unknown>;
  return {
    inputTokens: finiteOrNull(t.inputTokens),
    cachedInputTokens: finiteOrNull(t.cachedInputTokens),
    outputTokens: finiteOrNull(t.outputTokens),
    reasoningOutputTokens: finiteOrNull(t.reasoningOutputTokens),
  };
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * An incoming `item/tool/call` request Codex sends when the model invokes a
 * tool. The namespace and tool name identify the tool; `arguments` is the
 * model's tool input, forwarded unchanged to the real MCP `callTool`.
 *
 * Actual Codex 0.173.0 names the tool in the `tool` field (the full wire shape
 * is `{threadId,turnId,callId,namespace:"ghost_exam",tool:"start_exam",
 * arguments:{}}`). Earlier fixtures used `name`; it is kept as an accepted alias
 * so older captures still parse. The two must not disagree.
 */
export interface ToolCallRequest {
  readonly namespace?: string;
  /** Actual Codex 0.173.0 tool name field. */
  readonly tool?: string;
  /** Legacy/fixture alias for {@link ToolCallRequest.tool}. */
  readonly name?: string;
  readonly arguments?: unknown;
  readonly threadId?: string;
  readonly turnId?: string;
  readonly callId?: string;
}

/**
 * Resolve the tool name from an `item/tool/call` request, accepting the actual
 * Codex 0.173.0 `tool` field and the legacy `name` alias. Returns the resolved
 * name, or a reason string when the fields are missing or conflict. A request
 * that carries both `tool` and `name` with different values is a protocol
 * ambiguity and is rejected rather than guessed.
 */
export function resolveToolName(
  request: ToolCallRequest,
): { name: string } | { error: string } {
  const tool = typeof request.tool === "string" ? request.tool : null;
  const name = typeof request.name === "string" ? request.name : null;
  if (tool !== null && name !== null && tool !== name) {
    return {
      error: `tool call named both tool="${tool}" and name="${name}"; refusing to guess which is authoritative`,
    };
  }
  const resolved = tool ?? name;
  if (resolved === null) {
    return { error: "tool call carried no tool name (expected a `tool` field)" };
  }
  return { name: resolved };
}

/** The decision for one incoming tool-call request. */
export type ToolCallDecision =
  | {
      readonly kind: "forward";
      readonly toolName: ExamineeToolName;
      readonly arguments: unknown;
      readonly audit: ToolCallRecord;
    }
  | {
      readonly kind: "reject";
      readonly reason: string;
      readonly audit: ToolCallRecord;
    };

/**
 * Decide how to handle one `item/tool/call` request. A request is forwarded to
 * the real MCP `callTool` only when its namespace is exactly `ghost_exam` and
 * its name is exactly one of the seven examinee tools. Every other call —
 * a foreign namespace, a built-in with no namespace, an unknown name, or a
 * foreign tool whose leaf happens to be `type`/`submit`/… — is rejected and
 * recorded for disqualification. Membership is resolved by namespace + name
 * together, never by the bare leaf (R7.1).
 *
 * The tool name is read from the actual Codex 0.173.0 `tool` field (with the
 * legacy `name` alias), and the exact namespace, arguments and audit record are
 * preserved unchanged. A request with missing or conflicting name fields is
 * rejected, not guessed.
 */
export function decideToolCall(request: ToolCallRequest): ToolCallDecision {
  const namespace =
    typeof request.namespace === "string" ? request.namespace : null;
  const resolved = resolveToolName(request);

  if ("error" in resolved) {
    return {
      kind: "reject",
      reason: resolved.error,
      audit: { qualifiedName: namespace ?? "<unknown>", server: namespace, leaf: "<unknown>" },
    };
  }
  const name = resolved.name;

  const audit: ToolCallRecord =
    namespace === null
      ? { qualifiedName: name, server: null, leaf: name }
      : { qualifiedName: `${namespace}/${name}`, server: namespace, leaf: name };

  if (namespace !== GHOST_EXAM_SERVER) {
    return {
      kind: "reject",
      reason:
        namespace === null
          ? `tool "${name}" has no namespace (a built-in); only ghost_exam tools are allowed`
          : `tool "${namespace}/${name}" is not a ghost_exam tool`,
      audit,
    };
  }
  if (!EXAMINEE_TOOL_SET.has(name)) {
    return {
      kind: "reject",
      reason: `ghost_exam tool "${name}" is not one of the seven examinee tools`,
      audit,
    };
  }

  return {
    kind: "forward",
    toolName: name as ExamineeToolName,
    arguments: request.arguments,
    audit,
  };
}

/**
 * An unexpected tool event app-server may surface as a notification even though
 * the catalog/namespace excludes built-in tools: `item/started` or
 * `item/completed` carrying a tool item (an mcp tool call, a command execution,
 * a native tool, etc.). The conductor's local check confirmed these can still
 * arrive; they must be recorded in the audit once per item id (point 6) so a
 * native tool invocation cannot slip past the audit, even though it is outside
 * the expected surface and never forwarded.
 */
export interface UnexpectedToolEvent {
  /** The audit record to count (qualified by server when present). */
  readonly audit: ToolCallRecord;
  /** The item id, used to record each unexpected item exactly once. */
  readonly itemId: string | null;
}

/**
 * Interpret an `item/started` or `item/completed` notification as an unexpected
 * tool event, or return null when the notification is not a tool item OR is an
 * allowed ghost_exam dynamicToolCall item. A tool item is one whose
 * `item.type`/`item_type` names a tool call (an mcp tool call, a command/shell
 * execution, or any native tool). The tool name is read from the actual Codex
 * 0.173.0 `tool` field (with `tool_name`/`name`/`command` fallbacks), and the
 * server qualifier, when present (`server`/`server_name`/`namespace`), is
 * carried into the audit.
 *
 * An allowed ghost_exam dynamicToolCall (namespace `ghost_exam` + one of the
 * seven examinee tools) is NOT an unexpected event: it is already recorded via
 * the matching `item/tool/call` request, so returning it here would double-count
 * and wrongly flag an allowed call. Only genuinely unexpected items (foreign
 * namespaces, built-ins, native tools) are returned.
 */
export function interpretUnexpectedToolEvent(
  method: string,
  params: unknown,
): UnexpectedToolEvent | null {
  if (method !== "item/started" && method !== "item/completed") {
    return null;
  }
  if (params === null || typeof params !== "object") {
    return null;
  }
  const item = (params as Record<string, unknown>).item;
  if (item === null || typeof item !== "object") {
    return null;
  }
  const rec = item as Record<string, unknown>;
  const itemType = str(rec.type) ?? str(rec.item_type);
  if (itemType === null || !isToolItemType(itemType)) {
    return null;
  }
  const itemId = str(rec.id) ?? str(rec.item_id);
  const server = str(rec.server) ?? str(rec.server_name) ?? str(rec.namespace);
  const leaf =
    str(rec.tool) ?? str(rec.tool_name) ?? str(rec.name) ?? str(rec.command) ?? itemType;

  // Allowed ghost_exam dynamicToolCall items are expected and already counted
  // via item/tool/call; do not re-flag them as unexpected.
  if (server === GHOST_EXAM_SERVER && EXAMINEE_TOOL_SET.has(leaf)) {
    return null;
  }

  const audit: ToolCallRecord =
    server === null
      ? { qualifiedName: leaf, server: null, leaf }
      : { qualifiedName: `${server}/${leaf}`, server, leaf };
  return { audit, itemId };
}

/** Whether an item type names a tool invocation we must record in the audit. */
function isToolItemType(itemType: string): boolean {
  return (
    itemType === "mcp_tool_call" ||
    itemType === "command_execution" ||
    itemType === "tool_call" ||
    itemType === "native_tool_call" ||
    itemType.endsWith("tool_call")
  );
}

/** The terminal state of a turn, derived from a `turn/completed` notification. */
export interface TurnCompletion {
  /** True only when the turn completed successfully (status completed/ok/success). */
  readonly ok: boolean;
  /** The raw status string, for an actionable (secret-free) error message. */
  readonly status: string;
}

/**
 * Interpret a `turn/completed` notification's `status`. A status of `failed`,
 * `error`, `cancelled`, or any nonzero/non-success value means the turn did not
 * succeed, and the driver must fail closed (point 6) rather than reporting OK.
 * A missing status is treated as success only when the notification carries no
 * failure signal; callers still fail closed on child errors separately.
 */
export function interpretTurnCompleted(params: unknown): TurnCompletion {
  const status =
    params !== null && typeof params === "object"
      ? str((params as Record<string, unknown>).status)
      : null;
  if (status === null) {
    // No explicit status: treat the completion itself as success.
    return { ok: true, status: "completed" };
  }
  const ok =
    status === "completed" || status === "ok" || status === "success";
  return { ok, status };
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Shape a successful MCP `callTool` result into the `item/tool/call` response
 * Codex expects: the tool output text in `contentItems`, and `success` from the
 * MCP `isError` flag. The actual screen/content text is returned to the model
 * unchanged (never summarized).
 */
export function toToolCallResponse(
  actualContent: string,
  isError: boolean,
): { contentItems: Array<{ type: "inputText"; text: string }>; success: boolean } {
  return {
    contentItems: [{ type: "inputText", text: actualContent }],
    success: !isError,
  };
}

/** Extract the plain text from an MCP callTool result's content array. */
export function extractCallToolText(result: unknown): {
  text: string;
  isError: boolean;
} {
  if (result === null || typeof result !== "object") {
    return { text: "", isError: true };
  }
  const record = result as Record<string, unknown>;
  const isError = record.isError === true;
  const content = record.content;
  if (!Array.isArray(content)) {
    return { text: "", isError };
  }
  const parts: string[] = [];
  for (const block of content) {
    if (
      block !== null &&
      typeof block === "object" &&
      (block as Record<string, unknown>).type === "text" &&
      typeof (block as Record<string, unknown>).text === "string"
    ) {
      parts.push((block as Record<string, unknown>).text as string);
    }
  }
  return { text: parts.join("\n"), isError };
}
