// The stdio MCP server binding.
//
// `createServer` builds an `McpServer` from `@modelcontextprotocol/sdk`,
// registers exactly the mode-appropriate contract tools, and forwards every
// validated call to the injected `ExamSession`. The session (owned by the
// concurrent session/trace stream, `./session.ts`) is the sole authority for the
// lifecycle, the limits, grading and the trace; this module fabricates no result
// and holds no handler logic of its own (R1.2, R1.8).
//
// Operator mode registers all eight tools; harness mode registers the same set
// minus `list_tasks`, so it is absent from `tools/list`, not merely erroring
// (R9.2). English throughout (R13.4).

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ServerConfig } from "./config.js";
import type { CreateSession, ExamSession, ToolName } from "./session-types.js";
import {
  descriptions,
  lookShape,
  pressShape,
  restartShape,
  startExamShape,
  submitShape,
  typeShape,
  waitShape,
} from "./tool-schemas.js";

/** Metadata the server advertises over the transport. */
const SERVER_INFO = { name: "ghost-exam", version: "0.0.0" } as const;

export interface CreateServerOptions {
  readonly config: ServerConfig;
  /**
   * The session factory. `bin.ts` passes the real one from `./session.ts`; tests
   * inject a fake so the stdio surface is provable without an emulator. The
   * session is created lazily on the first tool call because it boots a machine.
   */
  readonly createSession: CreateSession;
}

/**
 * Build the stdio MCP server. The caller connects it over a transport (see
 * `bin.ts`). Registers only the tools the mode allows and no tool outside the
 * contract (R1.2).
 */
export function createServer(options: CreateServerOptions): McpServer {
  const { config, createSession } = options;
  const mcp = new McpServer(SERVER_INFO);

  // One session per process, created lazily and shared across tool calls so a
  // single exam is driven by one machine and one trace.
  let sessionPromise: Promise<ExamSession> | null = null;
  const getSession = (): Promise<ExamSession> => {
    sessionPromise ??= createSession(config);
    return sessionPromise;
  };

  // Relay one validated tool call to the session and adapt its result to a
  // CallToolResult. The session owns the response text; the binding never
  // invents one, including when the session reports an error.
  const relay = async (
    name: ToolName,
    args: Record<string, unknown>,
  ): Promise<CallToolResult> => {
    const session = await getSession();
    const result = await session.invoke(name, args);
    return {
      content: [{ type: "text", text: result.text }],
      ...(result.isError ? { isError: true } : {}),
    };
  };

  mcp.registerTool(
    "start_exam",
    { description: descriptions.start_exam, inputSchema: startExamShape },
    async (args) => relay("start_exam", args),
  );

  mcp.registerTool(
    "look",
    { description: descriptions.look, inputSchema: lookShape },
    async () => relay("look", {}),
  );

  mcp.registerTool(
    "type",
    { description: descriptions.type, inputSchema: typeShape },
    async (args) => relay("type", args),
  );

  mcp.registerTool(
    "press",
    { description: descriptions.press, inputSchema: pressShape },
    async (args) => relay("press", args),
  );

  mcp.registerTool(
    "wait",
    { description: descriptions.wait, inputSchema: waitShape },
    async (args) => relay("wait", args),
  );

  mcp.registerTool(
    "restart",
    { description: descriptions.restart, inputSchema: restartShape },
    async (args) => relay("restart", args),
  );

  mcp.registerTool(
    "submit",
    { description: descriptions.submit, inputSchema: submitShape },
    async (args) => relay("submit", args),
  );

  // list_tasks exists only in operator mode (R9.2): it is never registered in
  // harness mode, so it does not appear in tools/list.
  if (config.mode === "operator") {
    mcp.registerTool(
      "list_tasks",
      { description: descriptions.list_tasks, inputSchema: {} },
      async () => relay("list_tasks", {}),
    );
  }

  return mcp;
}
