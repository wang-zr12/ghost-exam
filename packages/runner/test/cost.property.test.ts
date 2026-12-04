import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { apiEquivalentUsd, type CostConvention } from "../src/receipt/cost.js";
import type { PriceEntry, ReceiptTokensT } from "../src/contracts.js";

// Complete, plausible token counts so linearity holds within a tier: every
// field is a measured number (never null), and the cached count is a subset of
// input so the openai-inclusive branch is priceable. Input stays at or below
// half the OpenAI long-request threshold so doubling cannot cross a tier.
const linearTokensArb: fc.Arbitrary<ReceiptTokensT> = fc
  .record({
    inputTokens: fc.nat(136_000),
    cacheFraction: fc.double({ min: 0, max: 1, noNaN: true }),
    outputTokens: fc.nat(500_000),
    reasoningTokens: fc.nat(500_000),
  })
  .map(({ inputTokens, cacheFraction, outputTokens, reasoningTokens }) => ({
    inputTokens,
    // Cached <= input so the openai-inclusive branch prices (no cached>input).
    cachedInputTokens: Math.floor(inputTokens * cacheFraction),
    outputTokens,
    reasoningTokens,
  }));

const priceArb: fc.Arbitrary<PriceEntry> = fc.record({
  inputPerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  cachedInputPerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  cacheWritePerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  outputPerMTok: fc.double({ min: 0, max: 1000, noNaN: true }),
  source: fc.constant("test"),
  asOf: fc.constant("2026-12-03"),
});

const pricedConventionArb: fc.Arbitrary<CostConvention> = fc.constantFrom(
  "openai-inclusive",
  "anthropic-additive",
);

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
      fc.property(
        linearTokensArb,
        priceArb,
        pricedConventionArb,
        (tokens, price, convention) => {
          const single = apiEquivalentUsd(tokens, price, convention);
          const twice = apiEquivalentUsd(doubled(tokens), price, convention);
          // The anthropic convention prices a nonzero merged cache to null (an
          // unknown read/write mix); the single and doubled counts null
          // together, so linearity is asserted only when both are priced.
          if (single === null || twice === null) {
            expect(single).toBeNull();
            expect(twice).toBeNull();
            return;
          }
          expect(single).toBeGreaterThanOrEqual(0);
          expect(twice).toBeGreaterThanOrEqual(0);
          // 2*f(x) === f(2x) within float tolerance.
          expect(twice).toBeCloseTo(2 * single, 6);
        },
      ),
    );
  });

  it("R14.2 a missing needed count prices to null, never a free 0", () => {
    // Drop exactly one of input/cached/output to null on an otherwise complete
    // and priceable count; the result must be null, not an understated figure
    // that treats the unreported field as 0.
    const fieldArb = fc.constantFrom(
      "inputTokens",
      "cachedInputTokens",
      "outputTokens",
    ) as fc.Arbitrary<"inputTokens" | "cachedInputTokens" | "outputTokens">;
    fc.assert(
      fc.property(
        linearTokensArb,
        priceArb,
        pricedConventionArb,
        fieldArb,
        (tokens, price, convention, field) => {
          // For the anthropic aggregate path a nonzero cache already nulls;
          // force no cache so the null comes from the dropped field alone.
          const complete: ReceiptTokensT = { ...tokens, cachedInputTokens: 0 };
          // The complete count is priceable (not null) on both conventions.
          expect(apiEquivalentUsd(complete, price, convention)).not.toBeNull();
          const withHole: ReceiptTokensT = { ...complete, [field]: null };
          expect(apiEquivalentUsd(withHole, price, convention)).toBeNull();
        },
      ),
    );
  });

  it("R14.2 a null price entry yields null", () => {
    fc.assert(
      fc.property(linearTokensArb, pricedConventionArb, (tokens, convention) => {
        expect(apiEquivalentUsd(tokens, null, convention)).toBeNull();
      }),
    );
  });

  it("R14.2 an unknown reporting convention yields null", () => {
    fc.assert(
      fc.property(linearTokensArb, priceArb, (tokens, price) => {
        expect(apiEquivalentUsd(tokens, price, "unknown")).toBeNull();
      }),
    );
  });
});
