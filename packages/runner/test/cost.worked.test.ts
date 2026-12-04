import { describe, expect, it } from "vitest";
import { apiEquivalentUsd } from "../src/receipt/cost.js";
import { standardPriceTable } from "../src/receipt/standardPriceTable.js";
import type { PriceEntry, ReceiptTokensT } from "../src/contracts.js";

// Independent worked estimates: each expected figure is computed by hand in the
// comment and written as a literal, so the test is an independent check of
// cost.ts, not a restatement of its formula. The reporting convention is passed
// explicitly (it is chosen from the harness identity, never from the counts).

function tokens(partial: Partial<ReceiptTokensT>): ReceiptTokensT {
  return {
    inputTokens: null,
    cachedInputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    ...partial,
  };
}

describe("apiEquivalentUsd worked estimates (R14.1)", () => {
  it("R14.1 OpenAI-style: cached is a subset of input and is not double-charged", () => {
    // gpt-6-luna: input 0.10, cached 0.01, output 0.50 per Mtok.
    // inputTokens 136,000 includes cachedInputTokens 80,000 (<= 272K: short tier).
    // non-cached = 56,000 @ 0.10/Mtok = 0.0056
    // cached     = 80,000 @ 0.01/Mtok = 0.0008
    // output     = 20,000 @ 0.50/Mtok = 0.01
    // total = 0.0056 + 0.0008 + 0.01 = 0.0164
    const entry = standardPriceTable["gpt-6-luna"]!;
    const usd = apiEquivalentUsd(
      tokens({ inputTokens: 136_000, cachedInputTokens: 80_000, outputTokens: 20_000 }),
      entry,
      "openai-inclusive",
    );
    expect(usd).toBeCloseTo(0.0164, 9);
  });

  it("R14.2 all-null usage prices to null (unreported is not a free 0)", () => {
    const entry = standardPriceTable["gpt-6-luna"]!;
    expect(apiEquivalentUsd(tokens({}), entry, "openai-inclusive")).toBeNull();
    expect(apiEquivalentUsd(tokens({}), entry, "anthropic-additive")).toBeNull();
  });

  it("R14.1 three measured zeros price to exactly 0 (a measured 0 is not unknown)", () => {
    const entry = standardPriceTable["gpt-6-luna"]!;
    const zero = tokens({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 });
    expect(apiEquivalentUsd(zero, entry, "openai-inclusive")).toBe(0);
    expect(apiEquivalentUsd(zero, entry, "anthropic-additive")).toBe(0);
  });

  it("R14.2 OpenAI-style cached greater than input is malformed -> null (not clamped)", () => {
    // Under the inclusive convention cached is a subset of input; cached > input
    // is inconsistent, so price to null rather than clamp to a fabricated cost.
    const entry = standardPriceTable["gpt-6-luna"]!;
    const usd = apiEquivalentUsd(
      tokens({ inputTokens: 10_000, cachedInputTokens: 10_001, outputTokens: 500 }),
      entry,
      "openai-inclusive",
    );
    expect(usd).toBeNull();
  });

  it("R14.1 OpenAI-style: output already includes reasoning; reasoning is NOT added again", () => {
    // gpt-6.2-astra: input 8.00, cached 0.40, output 40.00 per Mtok.
    // inputTokens 200,000, no cache (<= 272K: short tier).
    //   input = 200,000 @ 8.00/Mtok = 1.60
    // outputTokens 100,000 @ 40.00/Mtok = 4.00 (reasoning is folded into output)
    // reasoningTokens 50,000 is informational and NOT billed again.
    // total = 1.60 + 4.00 = 5.60
    const entry = standardPriceTable["gpt-6.2-astra"]!;
    const usd = apiEquivalentUsd(
      tokens({
        inputTokens: 200_000,
        cachedInputTokens: 0,
        outputTokens: 100_000,
        reasoningTokens: 50_000,
      }),
      entry,
      "openai-inclusive",
    );
    expect(usd).toBeCloseTo(5.6, 9);
  });

  it("R14.1 OpenAI-style: an aggregate above 272K input is an ambiguous tier -> null", () => {
    // A per-run total above the long-request threshold cannot be split into
    // per-request counts, so the long-context tier is unknown from the sum.
    const entry = standardPriceTable["gpt-6-luna"]!;
    const usd = apiEquivalentUsd(
      tokens({ inputTokens: 272_001, cachedInputTokens: 0, outputTokens: 1_000 }),
      entry,
      "openai-inclusive",
    );
    expect(usd).toBeNull();
  });

  it("R14.1 OpenAI-style: a total exactly at 272K proves no request crossed the tier", () => {
    // gpt-6-luna: input 0.10, output 0.50 per Mtok. 272,000 <= 272,000 -> short.
    //   input = 272,000 @ 0.10/Mtok = 0.0272
    //   output = 2,000 @ 0.50/Mtok  = 0.001
    // total = 0.0282
    const entry = standardPriceTable["gpt-6-luna"]!;
    const usd = apiEquivalentUsd(
      tokens({ inputTokens: 272_000, cachedInputTokens: 0, outputTokens: 2_000 }),
      entry,
      "openai-inclusive",
    );
    expect(usd).toBeCloseTo(0.0282, 9);
  });

  it("R14.2 Anthropic-style: a nonzero merged cache count is an unknown mix -> null", () => {
    // sonnet-5-5: the receipt's cachedInputTokens merges cache reads, 5m writes
    // and 1h writes, which price at three different rates. The merged count
    // cannot be split, so a nonzero cache prices to null rather than a guess.
    const entry = standardPriceTable["sonnet-5-5"]!;
    const usd = apiEquivalentUsd(
      tokens({ inputTokens: 100_000, cachedInputTokens: 900_000, outputTokens: 40_000 }),
      entry,
      "anthropic-additive",
    );
    expect(usd).toBeNull();
  });

  it("R14.1 Anthropic-style: with no cache, input and output price additively", () => {
    // sonnet-5-5: input 2.00, output 10.00 per Mtok. No cache -> priceable.
    //   input  = 100,000 @ 2.00/Mtok  = 0.20
    //   output = 40,000  @ 10.00/Mtok = 0.40
    // total = 0.60
    const entry = standardPriceTable["sonnet-5-5"]!;
    const usd = apiEquivalentUsd(
      tokens({ inputTokens: 100_000, cachedInputTokens: 0, outputTokens: 40_000 }),
      entry,
      "anthropic-additive",
    );
    expect(usd).toBeCloseTo(0.6, 9);
  });

  it("R14.1 the real codex/gpt-6-luna pilot usage prices without double-charging", () => {
    // A committed pilot receipt reports inputTokens 109,653 (cached 89,216
    // included, <= 272K), outputTokens 769, reasoningTokens 253 (folded in).
    // non-cached = 109,653 - 89,216 = 20,437 @ 0.10/Mtok = 0.0020437
    // cached     = 89,216 @ 0.01/Mtok                    = 0.00089216
    // output     = 769 @ 0.50/Mtok                       = 0.0003845
    // reasoning  = NOT billed again (included in output)
    // total = 0.0020437 + 0.00089216 + 0.0003845 = 0.00332036
    const entry = standardPriceTable["gpt-6-luna"]!;
    const usd = apiEquivalentUsd(
      tokens({
        inputTokens: 109_653,
        cachedInputTokens: 89_216,
        outputTokens: 769,
        reasoningTokens: 253,
      }),
      entry,
      "openai-inclusive",
    );
    expect(usd).toBeCloseTo(0.00332036, 9);
    // A naive double-charge (input*rate + cached*rate) would be larger; confirm
    // we are strictly below it, i.e. the cached overlap was not charged twice.
    const naive = (109_653 * 0.1 + 89_216 * 0.01 + 769 * 0.5) / 1_000_000;
    expect(usd!).toBeLessThan(naive);
  });

  it("R14.4 doubling cached-within-input usage doubles the cost (linear across the branch)", () => {
    const entry: PriceEntry = standardPriceTable["gpt-6-luna"]!;
    const base = tokens({ inputTokens: 1_000, cachedInputTokens: 400, outputTokens: 200 });
    const twice = tokens({ inputTokens: 2_000, cachedInputTokens: 800, outputTokens: 400 });
    const single = apiEquivalentUsd(base, entry, "openai-inclusive")!;
    const doubled = apiEquivalentUsd(twice, entry, "openai-inclusive")!;
    expect(doubled).toBeCloseTo(2 * single, 12);
  });
});
