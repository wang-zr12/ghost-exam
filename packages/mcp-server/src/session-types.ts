// The session seam this binding wires to.
//
// The concurrent session/trace stream owns `session.ts`, which exports
// `createSession(config)` returning an `ExamSession`. This binding depends only
// on the shape below, so the stdio server and the handler can be built in
// parallel. The server registers the mode-appropriate tools and forwards each
// call to `session.invoke(name, args)`; it never re-implements a handler here.
//
// This is a local server seam, not a shared contract. No shared type is defined
// here. English throughout (R13.4).

import type { ServerConfig } from "./config.js";

/** The names of the tools a session can be invoked with. */
export type ToolName =
  | "start_exam"
  | "look"
  | "type"
  | "press"
  | "wait"
  | "restart"
  | "submit"
  | "list_tasks";

/**
 * A tool result as the binding returns it to the transport. `text` is the
 * payload the examinee sees: the screen-text result for the acting tools, the
 * memo plus screen for `start_exam`, and exactly `Submitted.` for `submit`. The
 * session produces these; the binding never fabricates one.
 */
export interface ToolResult {
  readonly text: string;
  /** Set when the session reports an actionable error for this call. */
  readonly isError?: boolean;
}

/**
 * The one active exam owned by one server process. The handler stream enforces
 * the limits, drives the machine, records the claim and writes the trace; this
 * binding only forwards validated inputs to `invoke` and relays the result.
 */
export interface ExamSession {
  /**
   * Run one validated tool call. `args` is the already-schema-validated input
   * for `name`. The session returns the examinee-facing result; it is the sole
   * authority for lifecycle, limits, grading and the trace.
   */
  invoke(name: ToolName, args: Record<string, unknown>): Promise<ToolResult>;
  /** Release the machine and close the trace. Called once on shutdown. */
  dispose(): Promise<void>;
}

/** The factory the handler stream exports from `./session.ts`. */
export type CreateSession = (config: ServerConfig) => Promise<ExamSession>;
