import { describe, expect, it } from "vitest";
import {
  apiEquivalentUsd,
  type AnthropicAccounting,
  type AnthropicRequestUsage,
} from "../src/receipt/cost.js";
import { standardPriceTable } from "../src/receipt/standardPriceTable.js";
import type { ReceiptTokensT } from "../src/contracts.js";

// The per-request Anthropic accounting prices cache reads, 5-minute writes and
// 1-hour writes at their separate published rates, and applies the Haiku
// higher-tier threshold PER REQUEST. When the input side reconciles and every
// request shares one tier, a measured final aggregate output is charged in place
// of the fragmented per-request output sum. Each expected figure is computed by
// hand so the test is an independent check of the formula. The merged `tokens`
// argument is irrelevant when accounting is supplied; a sentinel that would
// itself price to null proves the accounting path is used.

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
  finalAggregateOutputTokens?: number | null,
): AnthropicAccounting {
  return { requests, appliesLongInputThreshold, finalAggregateOutputTokens };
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

  it("R14.1 a 1-hour cache write is charged at the entry's published 1h rate", () => {
    // sonnet-5-5: input 2.00, 1h write 4.00, output 10.00 per Mtok.
    //   input   = 1,000 @ 2.00  = 0.002
    //   1h write= 10    @ 4.00  = 0.00004
    //   output  = 100   @ 10.00 = 0.001
    // total = 0.00304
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
    expect(usd).toBeCloseTo(0.00304, 9);
  });

  it("R14.2 a 1-hour write with no 1h rate in the entry -> null (missing TTL)", () => {
    // A custom price entry without the optional `cacheWrite1hPerMTok` cannot
    // price a 1h write: the request stays unpriceable rather than guess a rate.
    const noRateEntry = {
      inputPerMTok: 2.0,
      cachedInputPerMTok: 0.1,
      cacheWritePerMTok: 2.5,
      outputPerMTok: 10.0,
      source: "test",
      asOf: "2026-12-03",
    };
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      noRateEntry,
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

  it("R14.1 real Haiku run: reconciled 1h writes + measured final aggregate output", () => {
    // A real claude-code Haiku run of 20 requests. The parser reconciled the
    // input side exactly against the final result.usage: summed
    //   input = 40, cache read = 267,823, 1h write = 19,590.
    // Every request's prompt was <= 24,547 tokens, so all 20 price at Haiku's
    // short tier (none crosses the 100K per-request threshold) and all writes
    // are 1-hour. The per-message assistant outputs were fragmented and summed
    // to only 320, but the final result.usage output was 3,526. Because the
    // input side reconciles and every request shares one tier, the output is
    // charged once on the measured aggregate (3,526) at the short output rate,
    // not on the 320 fragment sum.
    //
    // Spread the reconciled input side over 20 short-tier requests whose output
    // fragments sum to 320; the measured final aggregate output is 3,526.
    const N = 20;
    const readPer = Math.floor(267_823 / N); // 13,391
    const readRem = 267_823 - readPer * N; // 3
    const write1hPer = Math.floor(19_590 / N); // 979
    const write1hRem = 19_590 - write1hPer * N; // 10
    const outPer = Math.floor(320 / N); // 16
    const outRem = 320 - outPer * N; // 0
    const requests: AnthropicRequestUsage[] = [];
    for (let i = 0; i < N; i++) {
      requests.push(
        req({
          // Put all 40 input tokens on the first request; its input side is
          // 40 + 13,394 + 989 = 14,423, well under both the 24,547 prompt the
          // run saw and the 100K Haiku threshold, so every request is short tier.
          inputTokens: i === 0 ? 40 : 0,
          cacheReadTokens: readPer + (i === 0 ? readRem : 0),
          cache1hWriteTokens: write1hPer + (i === 0 ? write1hRem : 0),
          outputTokens: outPer + (i === 0 ? outRem : 0),
        }),
      );
    }

    const entry = standardPriceTable["haiku-5-5"]!;
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(requests, true, 3526),
    );

    // Short Haiku rates: input 0.10, read 0.01, 1h write 0.20, output 0.50.
    const expected =
      (40 * 0.1 + 267_823 * 0.01 + 19_590 * 0.2 + 3526 * 0.5) / 1e6;
    expect(usd).toBeCloseTo(expected, 12);
    // The fragmented per-request output (320) is NOT what was charged.
    const wrongWithFragmentOutput =
      (40 * 0.1 + 267_823 * 0.01 + 19_590 * 0.2 + 320 * 0.5) / 1e6;
    expect(usd).not.toBeCloseTo(wrongWithFragmentOutput, 12);
  });

  it("R14.2 no final aggregate output: the per-request output sum is used", () => {
    // Without a measured aggregate, output stays the fragment sum. Two short
    // requests (each well under the Haiku threshold) with outputs 16 + 16 = 32.
    const entry = standardPriceTable["haiku-5-5"]!;
    const requests: AnthropicRequestUsage[] = [
      req({ inputTokens: 20, cacheReadTokens: 5_000, cache1hWriteTokens: 300, outputTokens: 16 }),
      req({ inputTokens: 20, cacheReadTokens: 5_000, cache1hWriteTokens: 300, outputTokens: 16 }),
    ];
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(requests, true), // finalAggregateOutputTokens undefined
    );
    // input 40@0.10 + read 10,000@0.01 + 1h write 600@0.20 + output 32@0.50.
    const expected =
      (40 * 0.1 + 10_000 * 0.01 + 600 * 0.2 + 32 * 0.5) / 1e6;
    expect(usd).toBeCloseTo(expected, 12);
  });

  it("R14.2 a measured aggregate does not rescue a mixed-tier run (any request null -> null)", () => {
    // If one request crosses the Haiku threshold it is a different tier the
    // short table cannot price; the whole run is null even with an aggregate.
    const entry = standardPriceTable["haiku-5-5"]!;
    const requests: AnthropicRequestUsage[] = [
      req({ inputTokens: 1_000, outputTokens: 10 }),
      req({ inputTokens: 100_001, outputTokens: 10 }), // over threshold
    ];
    const usd = apiEquivalentUsd(
      mergedWouldNull,
      entry,
      "anthropic-additive",
      accounting(requests, true, 5000),
    );
    expect(usd).toBeNull();
  });
});
