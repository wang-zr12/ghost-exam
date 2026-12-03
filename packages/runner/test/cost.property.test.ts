import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { apiEquivalentUsd } from "../src/receipt/cost.js";
import type { PriceEntry, ReceiptTokensT } from "../src/contracts.js";

const tokensArb = fc.record({
  inputTokens: fc.option(fc.nat(1_000_000), { nil: null }),
  cachedInputTokens: fc.option(fc.nat(1_000_000), { nil: null }),
  outputTokens: fc.option(fc.nat(1_000_000), { nil: null }),
  reasoningTokens: fc.option(fc.nat(1_000_000), { nil: null }),
});

const priceArb: fc.Arbitrary<PriceEntry> = fc.record({
  inputPerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  cachedInputPerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  cacheWritePerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  outputPerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  source: fc.constant("test"),
  asOf: fc.constant("2026-12-03"),
});

function doubled(t: ReceiptTokensT): ReceiptTokensT {
  return {
    inputTokens: t.inputTokens === null ? null : t.inputTokens * 2,
    cachedInputTokens: t.cachedInputTokens === null ? null : t.cachedInputTokens * 2,
    outputTokens: t.outputTokens === null ? null : t.outputTokens * 2,
    reasoningTokens: t.reasoningTokens === null ? null : t.reasoningTokens * 2,
  };
}

describe("apiEquivalentUsd (R14)", () => {
  it("R14.4 is linear in token usage and never negative", () => {
    fc.assert(
      fc.property(tokensArb, priceArb, (tokens, price) => {
        const single = apiEquivalentUsd(tokens, price)!;
        const twice = apiEquivalentUsd(doubled(tokens), price)!;
        expect(single).toBeGreaterThanOrEqual(0);
        expect(twice).toBeGreaterThanOrEqual(0);
        // 2*f(x) === f(2x) within float tolerance.
        expect(twice).toBeCloseTo(2 * single, 6);
      }),
    );
  });

  it("R14.2 a null price entry yields null", () => {
    fc.assert(
      fc.property(tokensArb, (tokens) => {
        expect(apiEquivalentUsd(tokens, null)).toBeNull();
      }),
    );
  });
});
