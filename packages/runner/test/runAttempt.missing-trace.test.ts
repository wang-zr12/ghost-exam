import { describe, expect, it } from "vitest";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  existsSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runAttempt } from "../src/attempt/runAttempt.js";
import { emptyPriceTable } from "../src/receipt/priceTable.js";
import { newRunId } from "../src/batch/runId.js";
import { Receipt } from "../src/contracts.js";
import type {
  AttemptContext,
  Harness,
  LaunchSpec,
  ParsedLog,
} from "../src/harness/types.js";
import type { ToolCallRecord } from "../src/receipt/toolAudit.js";

const here = dirname(fileURLToPath(import.meta.url));
const stubPath = resolve(here, "fixtures/child/stub-harness.mjs");

function tempRoot(): string {
  return mkdtempSync(path.join(os.tmpdir(), "ge-missing-trace-"));
}

// A real-path (spawned) harness that drives the harmless local stub-harness.mjs
// in STUB_MODE=no-trace: it prints a ghost-exam Raw_Log but writes NO Trace, so
// the runner reads an absent Trace. The stub never invokes a subscription CLI
// or the network. The seed file is the mcp.json the stub reads to recover the
// server-owned Trace path, matching what a real harness + MCP server do.
function createNoTraceStubHarness(): Harness {
  return {
    name: "api",
    version: "stub-1",
    buildLaunchSpec(ctx: AttemptContext): LaunchSpec {
      const mcpConfig = {
        mcpServers: {
          ghost_exam: {
            command: ctx.server.serverCommand,
            args: [...ctx.server.serverArgs],
            env: { ...ctx.server.env },
          },
        },
      };
      return {
        command: process.execPath,
        args: [stubPath],
        cwd: ctx.workspaceDir,
        env: { STUB_MODE: "no-trace", PATH: process.env.PATH ?? "" },
        stdin: "ignore",
        seedFiles: [
          { relPath: "mcp.json", contents: JSON.stringify(mcpConfig, null, 2) },
        ],
      };
    },
    parseLog(raw: string): ParsedLog {
      const toolCalls: ToolCallRecord[] = [];
      for (const line of raw.split("\n")) {
        const trimmed = line.trim();
        if (trimmed.length === 0) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          continue;
        }
        if (
          parsed !== null &&
          typeof parsed === "object" &&
          typeof (parsed as { tool?: unknown }).tool === "string"
        ) {
          const name = (parsed as { tool: string }).tool;
          const sep = name.indexOf("/");
          if (sep > 0) {
            toolCalls.push({
              qualifiedName: name,
              server: name.slice(0, sep),
              leaf: name.slice(sep + 1),
            });
          } else {
            toolCalls.push({ qualifiedName: name, server: null, leaf: name });
          }
        }
      }
      return {
        reportedModel: "stub-model",
        tokens: {
          inputTokens: null,
          cachedInputTokens: null,
          outputTokens: null,
          reasoningTokens: null,
        },
        toolCalls,
        parsed: toolCalls.length > 0,
      };
    },
  };
}

const candidate = {
  kind: "other" as const,
  harness: "api-loop" as const,
  harnessVersion: "stub-1",
  model: "stub-model",
  label: "stub/stub-model",
};

describe("runAttempt — missing server Trace (R6.1/R6.7/R12.1)", () => {
  it("R12.1 still writes the sibling Receipt when the server wrote no Trace", async () => {
    const root = tempRoot();
    try {
      const runId = newRunId();
      const result = await runAttempt({
        harness: createNoTraceStubHarness(),
        runId,
        taskId: "t1",
        requestedModel: "stub-model",
        candidate,
        examDir: path.join(root, "exam", "v1"),
        runsRoot: path.join(root, "runs", "pilot"),
        rawRoot: path.join(root, "runs-raw", "pilot"),
        priceTable: emptyPriceTable(),
        wallMs: 30_000,
      });

      // No Trace was produced; the runner never fabricates one.
      expect(result.trace).toBeNull();
      expect(existsSync(result.paths.tracePath)).toBe(false);

      // The Receipt is still written next to where the Trace would be, so the
      // attempt is recorded.
      expect(existsSync(result.paths.receiptPath)).toBe(true);
      const receipt = Receipt.parse(
        JSON.parse(readFileSync(result.paths.receiptPath, "utf8")),
      );
      expect(path.basename(result.paths.receiptPath)).toBe(
        `${runId}.receipt.json`,
      );
      // The Raw_Log is preserved too.
      expect(existsSync(result.paths.rawLogPath)).toBe(true);
      expect(receipt.harness).toBe("api");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("R20.5 never overwrites an existing Receipt", async () => {
    const root = tempRoot();
    try {
      const runId = newRunId();
      const input = {
        harness: createNoTraceStubHarness(),
        runId,
        taskId: "t1",
        requestedModel: "stub-model",
        candidate,
        examDir: path.join(root, "exam", "v1"),
        runsRoot: path.join(root, "runs", "pilot"),
        rawRoot: path.join(root, "runs-raw", "pilot"),
        priceTable: emptyPriceTable(),
        wallMs: 30_000,
      };
      const first = await runAttempt(input);

      // Plant a sentinel where the Receipt already is; a second run with the
      // same id must not clobber it (runs/ is append-only).
      const sentinel = "SENTINEL-DO-NOT-OVERWRITE\n";
      writeFileSync(first.paths.receiptPath, sentinel, "utf8");

      await runAttempt(input);
      expect(readFileSync(first.paths.receiptPath, "utf8")).toBe(sentinel);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
