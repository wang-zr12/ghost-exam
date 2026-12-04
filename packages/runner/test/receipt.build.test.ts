import { describe, expect, it } from "vitest";
import { buildReceipt } from "../src/receipt/buildReceipt.js";
import { isDisqualified, type PriceTable } from "../src/contracts.js";
import { RunnerError } from "../src/util/errors.js";

const priceTable: PriceTable = {
  "gpt-6-luna": {
    inputPerMTok: 3,
    cachedInputPerMTok: 0.3,
    cacheWritePerMTok: 3.75,
    outputPerMTok: 15,
    source: "test",
    asOf: "2026-12-03",
  },
};

const baseTokens = {
  inputTokens: 1000,
  // A measured-zero cache (reported, not absent) so the openai-inclusive price
  // is defined; an absent (null) cache would price to null under the strict
  // "unreported is not a free 0" rule (R14.2).
  cachedInputTokens: 0,
  outputTokens: 500,
  reasoningTokens: null,
};

describe("buildReceipt (R6/R7)", () => {
  it("R6.3 keeps the reported model distinct from the requested id", () => {
    const r = buildReceipt({
      harness: "codex",
      harnessVersion: "1.0.0",
      reportedModel: "gpt-6-luna-2026-11",
      requestedModel: "gpt-6-luna",
      exitStatus: "ok",
      wallMs: 1234,
      tokens: baseTokens,
      toolAudit: { audited: true, nonGhostExamCalls: 0 },
      priceTable,
    });
    // The receipt records the reported model, not the requested id.
    expect(r.model).toBe("gpt-6-luna-2026-11");
  });

  it("R6.4 a missing usage field serializes as null, never 0", () => {
    const r = buildReceipt({
      harness: "codex",
      harnessVersion: "1.0.0",
      reportedModel: "gpt-6-luna",
      requestedModel: "gpt-6-luna",
      exitStatus: "ok",
      wallMs: 1,
      tokens: { inputTokens: 10, cachedInputTokens: null, outputTokens: null, reasoningTokens: null },
      toolAudit: { audited: true, nonGhostExamCalls: 0 },
      priceTable,
    });
    expect(r.tokens.cachedInputTokens).toBeNull();
    expect(r.tokens.outputTokens).toBeNull();
    expect(r.tokens.reasoningTokens).toBeNull();
  });

  it("R6.5 prices from the reported model; unpriced reported model yields null", () => {
    const priced = buildReceipt({
      harness: "codex",
      harnessVersion: "1",
      reportedModel: "gpt-6-luna",
      requestedModel: "gpt-6-luna",
      exitStatus: "ok",
      wallMs: 1,
      tokens: baseTokens,
      toolAudit: { audited: true, nonGhostExamCalls: 0 },
      priceTable,
    });
    expect(priced.apiEquivalentUsd).toBeGreaterThan(0);

    const unpriced = buildReceipt({
      harness: "codex",
      harnessVersion: "1",
      reportedModel: "unknown-model",
      requestedModel: "gpt-6-luna",
      exitStatus: "ok",
      wallMs: 1,
      tokens: baseTokens,
      toolAudit: { audited: true, nonGhostExamCalls: 0 },
      priceTable,
    });
    expect(unpriced.apiEquivalentUsd).toBeNull();
  });

  it("R7.3 an un-audited (unknown) audit yields a disqualified receipt", () => {
    const r = buildReceipt({
      harness: "codex",
      harnessVersion: "1",
      reportedModel: "gpt-6-luna",
      requestedModel: "gpt-6-luna",
      exitStatus: "error",
      wallMs: 1,
      tokens: baseTokens,
      toolAudit: { audited: false, nonGhostExamCalls: 0 },
      priceTable,
    });
    expect(r.disqualified).toBe(true);
    expect(isDisqualified(r)).toBe(true);
  });

  it("R7.3 a non-ghost-exam call yields a disqualified receipt", () => {
    const r = buildReceipt({
      harness: "codex",
      harnessVersion: "1",
      reportedModel: "gpt-6-luna",
      requestedModel: "gpt-6-luna",
      exitStatus: "ok",
      wallMs: 1,
      tokens: baseTokens,
      toolAudit: { audited: true, nonGhostExamCalls: 1 },
      priceTable,
    });
    expect(r.disqualified).toBe(true);
  });

  it("R6.2 an invalid assembled receipt throws before any write", () => {
    expect(() =>
      buildReceipt({
        harness: "codex",
        harnessVersion: "1",
        reportedModel: "gpt-6-luna",
        requestedModel: "gpt-6-luna",
        // An invalid exit status (not a word, not an int) fails schema parse.
        exitStatus: 1.5 as unknown as number,
        wallMs: 1,
        tokens: baseTokens,
        toolAudit: { audited: true, nonGhostExamCalls: 0 },
        priceTable,
      }),
    ).toThrow(RunnerError);
  });
});
