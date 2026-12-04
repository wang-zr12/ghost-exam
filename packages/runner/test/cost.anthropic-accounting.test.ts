import { describe, expect, it } from "vitest";
import {
  apiEquivalentUsd,
  type AnthropicAccounting,
  type AnthropicRequestUsage,
} from "../src/receipt/cost.js";
import { standardPriceTable } from "../src/receipt/standardPriceTable.js";
import type { ReceiptTokensT } from "../src/contracts.js";

// The per-request Anthropic accounting prices cache reads and 5-minute writes at
// their separate rates, leaves a 1-hour write unpriceable (no 1h rate in the
// table), and applies the Haiku higher-tier threshold PER REQUEST. Each expected
// figure is computed by hand so the test is an independent check of the formula.
// The merged `tokens` argument is irrelevant when accounting is supplied; a
// sentinel that would itself price to null proves the accounting path is used.

// A merged aggregate that would price to null on its own (nonzero merged cache),
// so a non-null result can only come from the accounting path.
const mergedWouldNull: ReceiptTokensT = {
  inputTokens: 1,
  cachedInputTokens: 1,
  outputTokens: 1,
  reasoningTokens: null,
};

function req(partial: Partial<AnthropicRequestUsage>): AnthropicRequestUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cache5mWriteTokens: 0,
    cache1hWriteTokens: 0,
    ...partial,
  };
}

function accounting(
  requests: AnthropicRequestUsage[],
  appliesLongInputThreshold: boolean,
): AnthropicAccounting {
  return { requests, appliesLongInputThreshold };
}

describe("apiEquivalentUsd Anthropic per-request accounting (R14)", () => {
  it("R14.1 prices cache reads and 5-minute writes at their separate rates", () => {
    // sonnet-5-5: input 2.00, read 0.10, 5m write 2.50, output 10.00 per Mtok.
    //   input   = 100,000 @ 2.00  = 0.20
    //   read    = 500,000 @ 0.10  = 0.05
    //   5m write= 40,000  @ 2.50  = 0.10
    //   output  = 20,000  @ 10.00 = 0.20
    // total = 0.55
    const entry = standardPriceTable["sonnet-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(
        [
          req({
            inputTokens: 100_000,
            cacheReadTokens: 500_000,
            cache5mWriteTokens: 40_000,
            outputTokens: 20_000,
          }),
        ],
        false,
      ),
    );
    expect(usd).toBeCloseTo(0.55, 9);
  });

  it("R14.2 a 1-hour cache write has no rate in the table -> null (missing TTL)", () => {
    const entry = standardPriceTable["sonnet-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(
        [req({ inputTokens: 1_000, cache1hWriteTokens: 10, outputTokens: 100 })],
        false,
      ),
    );
    expect(usd).toBeNull();
  });

  it("R14.2 a null field in a request makes it unpriceable -> null", () => {
    const entry = standardPriceTable["sonnet-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(
        [req({ inputTokens: 1_000, cacheReadTokens: null, outputTokens: 100 })],
        false,
      ),
    );
    expect(usd).toBeNull();
  });

  it("R14.1 opus/sonnet have no input threshold: a huge single request still prices", () => {
    // opus-5-5: input 4.00/Mtok. 500,000 input @ 4.00 = 2.00; no threshold applies.
    const entry = standardPriceTable["opus-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting([req({ inputTokens: 500_000, outputTokens: 0 })], false),
    );
    expect(usd).toBeCloseTo(2.0, 9);
  });

  it("R14.2 Haiku: a single request whose input side exceeds 100K needs long rates -> null", () => {
    // The table holds only Haiku short rates; a request above the per-request
    // threshold cannot be priced from them.
    const entry = standardPriceTable["haiku-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting([req({ inputTokens: 100_001, outputTokens: 10 })], true),
    );
    expect(usd).toBeNull();
  });

  it("R14.1 Haiku: two short requests whose SUM exceeds 100K each stay short (per-request threshold)", () => {
    // The threshold is per request, not per run. Two 60,000-input requests sum
    // to 120,000 (> 100K) but each is <= 100K, so both price at the short tier.
    // haiku-5-5: input 0.10, output 0.50 per Mtok.
    //   per request: 60,000 @ 0.10 + 1,000 @ 0.50 = 0.006 + 0.0005 = 0.0065
    //   two requests: 0.013
    const entry = standardPriceTable["haiku-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(
        [
          req({ inputTokens: 60_000, outputTokens: 1_000 }),
          req({ inputTokens: 60_000, outputTokens: 1_000 }),
        ],
        true,
      ),
    );
    expect(usd).toBeCloseTo(0.013, 9);
  });

  it("R14.1 Haiku: the input-side threshold counts input + cache reads + writes", () => {
    // 90,000 input + 20,000 read = 110,000 input side (> 100K) -> null even
    // though plain input is below the threshold.
    const entry = standardPriceTable["haiku-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(
        [req({ inputTokens: 90_000, cacheReadTokens: 20_000, outputTokens: 10 })],
        true,
      ),
    );
    expect(usd).toBeNull();
  });

  it("R14.4 the accounting path is linear and never negative", () => {
    const entry = standardPriceTable["sonnet-5-5"]!;
    const base = accounting(
      [req({ inputTokens: 1_000, cacheReadTokens: 400, cache5mWriteTokens: 50, outputTokens: 200 })],
      false,
    );
    const twice = accounting(
      [req({ inputTokens: 2_000, cacheReadTokens: 800, cache5mWriteTokens: 100, outputTokens: 400 })],
      false,
    );
    const single = apiEquivalentUsd(mergedWouldNull, entry, "anthropic-additive", base)!;
    const doubled = apiEquivalentUsd(mergedWouldNull, entry, "anthropic-additive", twice)!;
    expect(single).toBeGreaterThanOrEqual(0);
    expect(doubled).toBeCloseTo(2 * single, 12);
  });
});
