import { describe, expect, it } from "vitest";
import { Receipt, isDisqualified } from "../src/receipt.js";

// A valid receipt: a clean, audited Kiro run with full token usage reported.
const validReceipt = {
  harness: "kiro",
  harnessVersion: "0.3.1",
  model: "claude-sonnet-4",
  exitStatus: "ok" as const,
  wallMs: 184_000,
  tokens: {
    inputTokens: 12_000,
    cachedInputTokens: 4_000,
    outputTokens: 1_500,
    reasoningTokens: 800,
  },
  apiEquivalentUsd: 0.42,
  credits: 3,
  toolAudit: { audited: true, nonGhostExamCalls: 0 },
  disqualified: false,
};

describe("Receipt schema (R9)", () => {
  it("R9.1/R9.2/R9.3/R9.4/R9.5/R9.6 parses a fully valid receipt", () => {
    const parsed = Receipt.parse(validReceipt);
    expect(parsed.harness).toBe("kiro");
    expect(parsed.harnessVersion).toBe("0.3.1");
    expect(parsed.model).toBe("claude-sonnet-4");
    expect(parsed.exitStatus).toBe("ok");
    expect(parsed.wallMs).toBe(184_000);
    expect(parsed.apiEquivalentUsd).toBe(0.42);
    expect(parsed.credits).toBe(3);
    expect(parsed.toolAudit.nonGhostExamCalls).toBe(0);
  });

  it("R9.2 accepts a raw numeric exit code", () => {
    const parsed = Receipt.parse({ ...validReceipt, exitStatus: 137 });
    expect(parsed.exitStatus).toBe(137);
  });

  it("R9.3 accepts null for any token field not reported by the harness", () => {
    const value = {
      ...validReceipt,
      tokens: {
        inputTokens: null,
        cachedInputTokens: null,
        outputTokens: null,
        reasoningTokens: null,
      },
    };
    const parsed = Receipt.parse(value);
    expect(parsed.tokens.inputTokens).toBeNull();
    expect(parsed.tokens.reasoningTokens).toBeNull();
  });

  it("R9.4 accepts a null apiEquivalentUsd when the model has no price", () => {
    const parsed = Receipt.parse({ ...validReceipt, apiEquivalentUsd: null });
    expect(parsed.apiEquivalentUsd).toBeNull();
  });

  it("R9.5 treats credits as optional and nullable", () => {
    const { credits: _omit, ...withoutCredits } = validReceipt;
    expect(() => Receipt.parse(withoutCredits)).not.toThrow();
    expect(() =>
      Receipt.parse({ ...validReceipt, credits: null }),
    ).not.toThrow();
  });

  it("R9.6 distinguishes an unknown audit from a verified clean count", () => {
    // Verified clean: the audit ran and found zero non-ghost-exam calls.
    const clean = Receipt.parse(validReceipt);
    expect(clean.toolAudit.audited).toBe(true);
    expect(clean.toolAudit.nonGhostExamCalls).toBe(0);

    // Unknown: the harness log was not inspected. Same count, different meaning.
    const unknown = Receipt.parse({
      ...validReceipt,
      toolAudit: { audited: false, nonGhostExamCalls: 0 },
    });
    expect(unknown.toolAudit.audited).toBe(false);
    expect(unknown.toolAudit.nonGhostExamCalls).toBe(0);
  });

  it("R9.6 rejects a negative or non-integer non-ghost-exam count", () => {
    expect(() =>
      Receipt.parse({
        ...validReceipt,
        toolAudit: { audited: true, nonGhostExamCalls: -1 },
      }),
    ).toThrow();
    expect(() =>
      Receipt.parse({
        ...validReceipt,
        toolAudit: { audited: true, nonGhostExamCalls: 1.5 },
      }),
    ).toThrow();
  });
});

describe("isDisqualified helper (R9.7)", () => {
  it("R9.7 is not disqualified only for a measured clean audit", () => {
    // audited: true, count 0, flag unset — the single clean state.
    expect(isDisqualified(Receipt.parse(validReceipt))).toBe(false);
  });

  it("R9.7 disqualifies when the audit found non-ghost-exam calls", () => {
    const dirty = Receipt.parse({
      ...validReceipt,
      toolAudit: { audited: true, nonGhostExamCalls: 2 },
      disqualified: true,
    });
    expect(isDisqualified(dirty)).toBe(true);
  });

  it("R9.7 fails closed: an un-audited receipt is disqualified even at count 0", () => {
    const unknown = Receipt.parse({
      ...validReceipt,
      toolAudit: { audited: false, nonGhostExamCalls: 0 },
      disqualified: false,
    });
    expect(isDisqualified(unknown)).toBe(true);
  });

  it("R9.7 honors an explicit disqualified flag on an otherwise clean audit", () => {
    const flagged = Receipt.parse({
      ...validReceipt,
      toolAudit: { audited: true, nonGhostExamCalls: 0 },
      disqualified: true,
    });
    expect(isDisqualified(flagged)).toBe(true);
  });

  it("R9.7 disqualifies on count > 0 even if the stored flag is unset", () => {
    const dirtyUnflagged = Receipt.parse({
      ...validReceipt,
      toolAudit: { audited: true, nonGhostExamCalls: 1 },
      disqualified: false,
    });
    expect(isDisqualified(dirtyUnflagged)).toBe(true);
  });
});
