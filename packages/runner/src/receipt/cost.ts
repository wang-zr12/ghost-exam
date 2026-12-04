// apiEquivalentUsd (R6.5, R14): a pure function from token usage, a price entry
// and the reporting convention to a USD figure. Linear in token usage and never
// negative (R14.4). A null price entry yields null — the model has no
// Price_Table entry and is excluded from cost-per-pass (R14.2).
//
// Cost is an API-equivalent estimate, computed from harness-reported token
// counts and the dated Price_Table, not a billed amount. Providers report token
// usage under different conventions, and the two differ in whether the cached
// count overlaps the input count. The convention is chosen by the caller from
// the harness/provider identity (buildReceipt maps the harness name to a
// convention), NEVER inferred from the magnitude of the counts: a run that
// happens to report `cachedInputTokens <= inputTokens` must not be priced as
// OpenAI-style just because the numbers fit. Guessing the provider from the
// counts would make the cost depend on the data instead of the known harness.
//
//   - OpenAI-style ("openai-inclusive", codex): the reported `inputTokens` is
//     the whole prompt and already INCLUDES the cached portion
//     (`cachedInputTokens` is a cache-read subset of `inputTokens`), and
//     `outputTokens` already INCLUDES any reasoning tokens. Pricing both the
//     full input and the cached subset on top would charge the cached tokens
//     twice, so the cached subset is billed at the cached rate and only the
//     remaining `inputTokens - cachedInputTokens` non-cached tokens at the full
//     input rate. A separately reported `reasoningTokens` is NOT billed again:
//     OpenAI folds reasoning into `outputTokens`, so adding it would double-
//     charge. The reasoning count is recorded for information only.
//
//     Long-request tier (verified on the OpenAI model pages, 2026-12-03): a
//     single REQUEST with more than 272K input tokens is priced at 2x input and
//     cache rates and 1.5x output for the full request. The receipt carries a
//     per-run TOTAL, not per-request counts; a summed total above 272K does not
//     imply any single request crossed it, and a total at or below 272K proves
//     no request could have. So: a total `inputTokens` at or below 272K is
//     priced at the short tier (certain); a total above 272K is genuinely
//     ambiguous from the aggregate alone and prices to null rather than guess a
//     tier (R14.2). The long-tier multipliers are applied only when per-request
//     evidence establishes the tier, which the merged receipt does not carry.
//
//   - Anthropic-style ("anthropic-additive", claude-code): the reported
//     `input_tokens` EXCLUDES cache. The receipt's single `cachedInputTokens`
//     is the SUM of cache reads and cache creation (5-minute and 1-hour
//     ephemeral writes), which the provider prices at three DIFFERENT rates
//     (read, 5m-write, 1h-write). A single merged count cannot be split back
//     into those three.
//
//     When only the merged receipt `tokens` are available, pricing is possible
//     only when there is no cache (cached is 0 or null): input + output at their
//     rates; any nonzero merged cache prices to null rather than guess the mix
//     (R14.2).
//
//     When the harness parser recovers the split per the real stream — cache
//     reads, 5-minute writes and 1-hour writes, optionally broken out per
//     request — it passes that as an optional `accounting` argument used solely
//     for a better price. The merged `tokens` representation on the receipt is
//     unchanged. With `accounting`, reads bill at the cache-read rate, 5m writes
//     at the 5m-write rate and 1h writes at the published 1h-write rate carried
//     in the price entry's optional `cacheWrite1hPerMTok`; a 1h write with no 1h
//     rate in the entry still leaves the request unpriceable (null) — a missing
//     TTL rate stays null when it matters, never a guess. For Haiku the provider
//     charges a higher tier above 100K input tokens per REQUEST; the table holds
//     only the short rates, so a request whose input side exceeds 100K prices to
//     null, while two short requests whose SUM exceeds 100K each stay priceable
//     because the threshold is per request (opus/sonnet have no such tier).
//
//     When the per-request accounting also carries a measured final aggregate
//     output (`finalAggregateOutputTokens`) and every request prices at the same
//     tier (so none is null and none crosses the Haiku threshold), the output is
//     charged once on that aggregate at the common output rate. This matches the
//     real CLI, whose final `result.usage` output can exceed the sum of the
//     fragmented per-message assistant outputs even as the input side reconciles
//     exactly. With mixed tiers or uncertain output attribution the field is
//     left null and the per-request output sum is used instead.
//
//   - Unknown convention ("unknown", e.g. kiro or any harness without published
//     per-token reporting semantics): null, never a guessed figure.
//
// Both priced branches are linear under scaling within a fixed tier: doubling
// every count doubles the cost, because the convention is fixed by the caller
// and does not switch on the counts.

import type { PriceEntry, ReceiptTokensT } from "../contracts.js";

const PER_MILLION = 1_000_000;

// OpenAI's long-request threshold: a single request above this many input
// tokens is priced at the higher (long-context) tier. Verified on the model
// pages (2026-12-03). The receipt carries a per-run total; see the note above
// for why a total above this is ambiguous and prices to null.
const OPENAI_LONG_REQUEST_INPUT = 272_000;

// Anthropic's higher-tier threshold: for models that have one (Haiku 5.5), a
// single REQUEST whose input side exceeds this many tokens is billed at a higher
// per-token tier. Verified on the Anthropic pricing page (2026-12-03). The price
// table holds only the short-tier rates, so a request above this threshold
// prices to null; opus/sonnet have no such tier.
const ANTHROPIC_LONG_INPUT_THRESHOLD = 100_000;

// How the harness that produced a receipt reports token usage. Chosen from the
// harness/provider identity, never from the token magnitudes.
export type CostConvention = "openai-inclusive" | "anthropic-additive" | "unknown";

// One Anthropic request's input-side usage, split by the real stream's fields.
// `inputTokens` excludes cache; `cacheReadTokens` is a cache hit; the two write
// counts are the 5-minute and 1-hour ephemeral cache creations. `outputTokens`
// is inclusive of reasoning. A null field is "not reported" and makes the
// request unpriceable, exactly like the aggregate path.
export interface AnthropicRequestUsage {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly cacheReadTokens: number | null;
  readonly cache5mWriteTokens: number | null;
  readonly cache1hWriteTokens: number | null;
}

// Optional per-request accounting the claude-code parser recovers from the real
// stream, passed to the cost function solely for a better price than the merged
// receipt `tokens` can give. It never changes the receipt's recorded `tokens`.
//
//   - `requests` is the reconciled per-request breakdown when the parser could
//     recover and reconcile it against the final `result.usage`. Pricing is the
//     sum of each request priced independently, so the Haiku per-request
//     threshold is applied per request (two short requests whose sum exceeds the
//     threshold each stay short).
//   - `appliesLongInputThreshold` marks a model (Haiku 5.5) whose input side
//     above the threshold is a higher tier the short-rate table cannot price;
//     opus/sonnet set it false.
//   - `finalAggregateOutputTokens`, when present, is the measured final
//     aggregate output from the real CLI result. A harness that fragments
//     per-message assistant usage can leave each request's `outputTokens` below
//     the true total while the input side (input / read / 5m / 1h) reconciles
//     exactly against the final usage. When the parser sets this AND every
//     request prices at the same tier (so none is null and no request crosses
//     the Haiku threshold), the output is charged once at the common rate on the
//     measured aggregate rather than on the fragmented per-request sum. It is
//     left null whenever tiers are mixed or output attribution is uncertain, so
//     those cases keep the per-request output sum.
export interface AnthropicAccounting {
  readonly requests: readonly AnthropicRequestUsage[];
  readonly appliesLongInputThreshold: boolean;
  readonly finalAggregateOutputTokens?: number | null;
}

export function apiEquivalentUsd(
  tokens: ReceiptTokensT,
  priceEntry: PriceEntry | null,
  convention: CostConvention,
  accounting?: AnthropicAccounting | null,
): number | null {
  if (priceEntry === null) {
    return null;
  }
  // An unknown reporting convention cannot be priced without guessing.
  if (convention === "unknown") {
    return null;
  }

  if (convention === "openai-inclusive") {
    return openAiInclusiveUsd(tokens, priceEntry);
  }

  // anthropic-additive. Prefer the reconciled per-request accounting when the
  // parser recovered it (it can split cache reads from writes and apply the
  // per-request threshold); otherwise fall back to the merged aggregate, which
  // can only be priced when there is no cache at all.
  if (accounting != null) {
    return anthropicAccountingUsd(accounting, priceEntry);
  }
  return anthropicAggregateUsd(tokens, priceEntry);
}

function openAiInclusiveUsd(
  tokens: ReceiptTokensT,
  priceEntry: PriceEntry,
): number | null {
  // A needed count the harness did not report (null) makes the cost unknown:
  // pricing missing usage as a free 0 would understate the cost. Reasoning is
  // informational under this convention and may be absent.
  const { inputTokens: input, cachedInputTokens: cached, outputTokens: output } =
    tokens;
  if (input === null || cached === null || output === null) {
    return null;
  }
  // A per-run input total above the long-request threshold cannot be split into
  // per-request counts from the aggregate, so whether any single request crossed
  // into the long-context tier is unknown: price to null rather than guess the
  // tier. A total at or below the threshold proves no request could have crossed
  // it, so the short tier is certain.
  if (input > OPENAI_LONG_REQUEST_INPUT) {
    return null;
  }
  // Cached tokens are a subset of the reported input (cache reads). A count
  // where the cached part exceeds the input is malformed and inconsistent with
  // the inclusive convention; rather than clamp (which would invent a price),
  // treat it as unknown and return null.
  if (cached > input) {
    return null;
  }
  const nonCached = input - cached;
  const inputUsd =
    nonCached * priceEntry.inputPerMTok + cached * priceEntry.cachedInputPerMTok;
  // `outputTokens` already includes reasoning tokens under this convention; do
  // not add `reasoningTokens` again (it would double-charge).
  const outputUsd = output * priceEntry.outputPerMTok;
  return nonNegative((inputUsd + outputUsd) / PER_MILLION);
}

// Price the merged aggregate when no per-request accounting was recovered. The
// single `cachedInputTokens` mixes reads and both write TTLs at three different
// rates, so a nonzero merged cache cannot be priced without guessing the mix and
// returns null. A needed count reported as null is unknown and also returns null.
function anthropicAggregateUsd(
  tokens: ReceiptTokensT,
  priceEntry: PriceEntry,
): number | null {
  const { inputTokens: input, cachedInputTokens: cached, outputTokens: output } =
    tokens;
  if (input === null || cached === null || output === null) {
    return null;
  }
  if (cached > 0) {
    return null;
  }
  const inputUsd = input * priceEntry.inputPerMTok;
  const outputUsd = output * priceEntry.outputPerMTok;
  return nonNegative((inputUsd + outputUsd) / PER_MILLION);
}

// Price the reconciled per-request accounting: the sum of each request priced
// independently, so the Haiku per-request threshold applies per request.
//
// When `finalAggregateOutputTokens` is supplied, the input side (input, reads,
// 5m and 1h writes) is still summed per request, but the output is charged once
// on the measured aggregate at the common output rate instead of on the summed
// fragmented per-request output. This holds only once every request prices (no
// null) at the same tier: a null from any request (missing count, a 1h write
// with no 1h rate, or a Haiku request over the threshold) makes the whole run
// unpriceable, so a non-null total guarantees a single short tier. If the field
// is absent (mixed tiers or uncertain output attribution), the per-request
// output sum is used, exactly as before.
function anthropicAccountingUsd(
  accounting: AnthropicAccounting,
  priceEntry: PriceEntry,
): number | null {
  const useAggregateOutput =
    accounting.finalAggregateOutputTokens != null;
  let inputSideTotal = 0;
  let perRequestOutputTotal = 0;
  for (const req of accounting.requests) {
    const parts = anthropicRequestParts(
      req,
      priceEntry,
      accounting.appliesLongInputThreshold,
    );
    if (parts === null) {
      return null;
    }
    inputSideTotal += parts.inputSideUsd;
    perRequestOutputTotal += parts.outputUsd;
  }
  const outputTotal = useAggregateOutput
    ? accounting.finalAggregateOutputTokens! * priceEntry.outputPerMTok
    : perRequestOutputTotal;
  return nonNegative((inputSideTotal + outputTotal) / PER_MILLION);
}

// Price one Anthropic request, split into its input-side cost and its output
// cost (both in per-million units, divided by PER_MILLION by the caller) so the
// caller can substitute a measured aggregate output for the per-request sum.
// Any needed count reported as null is unknown. A 1-hour ephemeral write is
// charged at the entry's `cacheWrite1hPerMTok` when the table carries that rate;
// if a request has 1h-write tokens but the entry has no 1h rate, the request
// stays unpriceable (a missing TTL rate stays null when it matters). For a model
// with the long-input tier (Haiku), a request whose input side exceeds the
// threshold needs long-tier rates the table does not hold -> null.
function anthropicRequestParts(
  req: AnthropicRequestUsage,
  priceEntry: PriceEntry,
  appliesLongInputThreshold: boolean,
): { inputSideUsd: number; outputUsd: number } | null {
  const {
    inputTokens: input,
    outputTokens: output,
    cacheReadTokens: read,
    cache5mWriteTokens: write5m,
    cache1hWriteTokens: write1h,
  } = req;
  if (
    input === null ||
    output === null ||
    read === null ||
    write5m === null ||
    write1h === null
  ) {
    return null;
  }
  // A 1h write with no published 1h rate in the entry cannot be priced.
  if (write1h > 0 && priceEntry.cacheWrite1hPerMTok === undefined) {
    return null;
  }
  const inputSide = input + read + write5m + write1h;
  if (appliesLongInputThreshold && inputSide > ANTHROPIC_LONG_INPUT_THRESHOLD) {
    return null;
  }
  const write1hRate = priceEntry.cacheWrite1hPerMTok ?? 0;
  const inputSideUsd =
    input * priceEntry.inputPerMTok +
    read * priceEntry.cachedInputPerMTok +
    write5m * priceEntry.cacheWritePerMTok +
    write1h * write1hRate;
  const outputUsd = output * priceEntry.outputPerMTok;
  return { inputSideUsd, outputUsd };
}

// Guard against a negative rate producing a negative cost.
function nonNegative(usd: number): number {
  return usd < 0 ? 0 : usd;
}
