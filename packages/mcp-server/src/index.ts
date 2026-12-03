// Package surface for @ghost-exam/mcp-server. Named exports only; no default
// export (R1.8). The stdio entry point is `bin.ts`, the only module that touches
// the real world at startup.

/** The package's own name, exported for a trivial import smoke test. */
export const mcpServerPackageName = "@ghost-exam/mcp-server" as const;

export { createServer } from "./server.js";
export type { CreateServerOptions } from "./server.js";
export { readConfig, ConfigError } from "./config.js";
export type { ServerConfig, ServerMode } from "./config.js";
export type {
  ExamSession,
  CreateSession,
  ToolName,
  ToolResult,
} from "./session-types.js";
