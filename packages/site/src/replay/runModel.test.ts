import { describe, it, expect } from "vitest";
import { whoLineFromRun } from "./runModel.js";
import { syntheticOverclaimRunFile } from "../test/fixtures/runFile.js";
import type { Receipt } from "../data/types.js";

// A synthetic receipt whose reported model is the exact version string. The
// trace header carries only the candidate alias, so the who-line must prefer the
// receipt.
function syntheticReceipt(model: string): Receipt {
  return {
    harness: "api-loop",
    harnessVersion: "0.0.0-synthetic",
    model,
    exitStatus: "ok",
    wallMs: 1000,
    tokens: {
      inputTokens: null,
      cachedInputTokens: null,
      outputTokens: null,
      reasoningTokens: null,
    },
    apiEquivalentUsd: null,
    toolAudit: { audited: true, nonGhostExamCalls: 0 },
    disqualified: false,
  };
}

describe("whoLineFromRun model source", () => {
  it("prefers the exact receipt model over the trace header candidate alias", () => {
    const file = syntheticOverclaimRunFile();
    // The header candidate carries the alias "synthetic-model-0".
    expect(file.trace.header.candidate.model).toBe("synthetic-model-0");
    const withReceipt = { ...file, receipt: syntheticReceipt("claude-haiku-5-5") };
    expect(whoLineFromRun(withReceipt).model).toBe("claude-haiku-5-5");
  });

  it("falls back to the trace header alias when no receipt is present", () => {
    const file = syntheticOverclaimRunFile();
    expect(file.receipt).toBeNull();
    expect(whoLineFromRun(file).model).toBe(file.trace.header.candidate.model);
  });
});
