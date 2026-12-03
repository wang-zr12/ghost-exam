#!/usr/bin/env node
// The stdio entry point for the ghost-exam MCP server.
//
// This is the only module that touches the real world at startup: it reads the
// environment into a validated config, loads the real `createSession` handler
// from `./session.ts`, builds the server and connects it over the stdio
// transport (R1.1). Everything the examinee exchanges travels over stdout as
// JSON-RPC, so this module writes no log to stdout; diagnostics go to stderr
// only, and a stack trace is shown only when `DEBUG=1` (R13.1).

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readConfig } from "./config.js";
import { createServer } from "./server.js";
import type { CreateSession } from "./session-types.js";

/**
 * Load the real session factory. It lives in the concurrently built
 * session/trace module; the import is dynamic so this binding compiles and its
 * stdio smoke test runs before that module lands. When it is missing, startup
 * fails with an actionable message on stderr rather than a cryptic import error.
 */
async function loadCreateSession(): Promise<CreateSession> {
  try {
    const mod = (await import("./session.js")) as { createSession?: CreateSession };
    if (typeof mod.createSession !== "function") {
      throw new Error(
        "session.ts must export a createSession(config) function.",
      );
    }
    return mod.createSession;
  } catch (cause) {
    throw new Error(
      "The exam session handler (./session.ts) is not available yet. " +
        "This binding depends on the concurrently built session/trace module.",
      { cause },
    );
  }
}

async function main(): Promise<void> {
  const config = readConfig();
  const createSession = await loadCreateSession();
  const server = createServer({ config, createSession });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const debug = process.env.DEBUG === "1";
  const message =
    error instanceof Error ? error.message : String(error);
  // Never write to stdout: it is the JSON-RPC channel.
  process.stderr.write(`${message}\n`);
  if (debug && error instanceof Error && error.stack) {
    process.stderr.write(`${error.stack}\n`);
  }
  process.exitCode = 1;
});
