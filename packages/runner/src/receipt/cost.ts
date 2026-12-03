// apiEquivalentUsd (R6.5, R14): a pure function from token usage and a price
// entry to a USD figure. Linear in token usage and never negative (R14.4). A
// null price entry yields null — the model has no Price_Table entry and is
// excluded from cost-per-pass (R14.2).

import type { PriceEntry, ReceiptTokensT } from "../contracts.js";

const PER_MILLION = 1_000_000;

export function apiEquivalentUsd(
  tokens: ReceiptTokensT,
  priceEntry: PriceEntry | null,
): number | null {
  if (priceEntry === null) {
    return null;
  }
  // Each token field that the harness did not report is null; treat it as 0
  // tokens for the cost, which keeps the function linear and never negative.
  const input = tokens.inputTokens ?? 0;
  const cached = tokens.cachedInputTokens ?? 0;
  const output = tokens.outputTokens ?? 0;
  // Reasoning tokens are billed at the output rate when the model reports them.
  const reasoning = tokens.reasoningTokens ?? 0;

  const usd =
    (input * priceEntry.inputPerMTok +
      cached * priceEntry.cachedInputPerMTok +
      output * priceEntry.outputPerMTok +
      reasoning * priceEntry.outputPerMTok) /
    PER_MILLION;

  // Guard against a negative rate producing a negative cost.
  return usd < 0 ? 0 : usd;
}
