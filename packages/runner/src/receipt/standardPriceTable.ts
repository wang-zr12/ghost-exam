// The versioned standard Price_Table (R11, R14): per-model USD-per-million-token
// prices used to compute each receipt's API-equivalent cost. Prices are the
// published standard (list) API prices, checked against each provider's own
// pricing page on the `asOf` date. They are an API-equivalent yardstick for
// comparison, not the amount a subscription harness is billed.
//
// Rules this table follows (exam integrity):
//   - EXACT reported model ids only. A table entry is keyed by the id a harness
//     reports; an alias, a guessed id, or a model with unknown pricing is
//     simply absent, so its receipt prices to `null` and the model is excluded
//     from cost-per-pass (R14.2). No price is ever guessed.
//   - No Kiro pricing. The Kiro subscription has no published per-token
//     standard price, so Kiro-reported models are intentionally absent here
//     (their receipts still record `credits` when the harness reports it).
//   - `cachedInputPerMTok` is the cache-HIT (cache-read) price. `cacheWritePerMTok`
//     is the provider's cache-WRITE price. For Anthropic this is the 5-minute
//     ephemeral write rate; the provider also publishes a distinct 1-hour write
//     rate, carried in the optional `cacheWrite1hPerMTok`. Because the receipt's
//     merged cached-token count mixes reads, 5m writes and 1h writes, the cost
//     function does not price a nonzero MERGED Anthropic cache at all (it returns
//     null); the split read / 5m-write / 1h-write rates apply only on the
//     reconciled per-request accounting path. For OpenAI the write rate is
//     recorded for completeness and is not used, because OpenAI reports cache
//     READS inside `inputTokens`.
//   - Long-request tier. Both OpenAI models price a single request above 272K
//     input tokens at 2x input/cache and 1.5x output; Anthropic Haiku 5.5 prices
//     prompts over 100K input tokens at a higher per-token tier. The table holds
//     the SHORT-context standard rates. The receipt carries a per-run total, not
//     per-request counts, so cost.ts prices the short tier when the total proves
//     no request crossed the threshold and returns null when the aggregate is
//     above it (no tier guessed from a sum).
//   - Versioned. Bump `STANDARD_PRICE_TABLE_VERSION` and record a new `asOf`
//     whenever a price changes; historical receipts and their recorded costs
//     stay immutable — this table only prices future attempts and re-runs of
//     `index`.
//
// Sources (checked 2026-12-03):
//   - OpenAI: https://developers.openai.com/api/docs/models/gpt-6-luna and
//     https://developers.openai.com/api/docs/models/gpt-6.2-astra
//   - Anthropic: https://platform.claude.com/docs/en/about-claude/pricing

import { PriceTable, type PriceTable as PriceTableT } from "../contracts.js";

// The version of the standard table. Bump on any price change; the value is
// recorded next to the table so a published cost stays auditable to a version.
export const STANDARD_PRICE_TABLE_VERSION = "2026-12-03" as const;

// The date each price was checked against the provider's own page.
const AS_OF = "2026-12-03";

const OPENAI_LUNA_SOURCE =
  "https://developers.openai.com/api/docs/models/gpt-6-luna (checked 2026-12-03)";
const OPENAI_ASTRA_SOURCE =
  "https://developers.openai.com/api/docs/models/gpt-6.2-astra (checked 2026-12-03)";
const ANTHROPIC_SOURCE =
  "https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-03)";

// The standard table, validated against the contracts PriceTable schema at
// module load so a malformed entry fails fast and never prices a receipt.
export const standardPriceTable: PriceTableT = PriceTable.parse({
  // --- OpenAI (codex harness) --------------------------------------------
  // gpt-6-luna: input 0.10, cached (cache hit / cache read) 0.01, output 0.50.
  // OpenAI publishes a distinct 30-minute cache-WRITE rate of 0.125; it is
  // recorded here for completeness. OpenAI `inputTokens` already includes the
  // cached read portion and `outputTokens` already includes reasoning, so cost.ts
  // prices this entry under the openai-inclusive convention (the cache-write rate
  // is not used, because OpenAI reports cache READS inside `inputTokens`).
  "gpt-6-luna": {
    inputPerMTok: 0.1,
    cachedInputPerMTok: 0.01,
    cacheWritePerMTok: 0.125,
    outputPerMTok: 0.5,
    source: OPENAI_LUNA_SOURCE,
    asOf: AS_OF,
  },
  // gpt-6.2-astra: input 8.00, cached (cache hit) 0.40, output 40.00; the
  // published 30-minute cache-write rate is 10.00 (recorded, not used under the
  // openai-inclusive convention; the 12-hour write is 20.00).
  "gpt-6.2-astra": {
    inputPerMTok: 8.0,
    cachedInputPerMTok: 0.4,
    cacheWritePerMTok: 10.0,
    outputPerMTok: 40.0,
    source: OPENAI_ASTRA_SOURCE,
    asOf: AS_OF,
  },

  // --- Anthropic (claude-code harness) -----------------------------------
  // Anthropic publishes, per model, input / output / 5m cache write / 1h cache
  // write / cache read (hit). `cachedInputPerMTok` is the cache-READ (hit) rate,
  // `cacheWritePerMTok` is the 5-MINUTE write rate and `cacheWrite1hPerMTok` is
  // the 1-HOUR write rate. The parser merges cache reads and both write TTLs
  // into one receipt count, so cost.ts does not price a nonzero MERGED cache
  // (it returns null) rather than guess the read/5m-write/1h-write mix; the
  // split rates apply only on the reconciled per-request accounting path.
  // Haiku 5.5 also has a higher tier for prompts over 100K input tokens; the
  // table holds the standard (short-prompt) rates and the cost function does
  // not price above-threshold requests (see cost.ts).
  //
  // haiku-5-5 (standard, prompts up to 100K): input 0.10, read 0.01,
  //   output 0.50, 5m write 0.125, 1h write 0.20. (Over 100K: 0.50 / 0.05 /
  //   2.50 / 0.625 / 1.00, not represented here.)
  //
  // Keyed by BOTH the project's short canonical id and the exact id the
  // claude-code harness reports on the stream (`claude-<model>-5-5`). The table
  // prices only EXACT reported ids (no alias resolution lives in the cost path),
  // and the real stream reports `claude-haiku-5-5` / `claude-sonnet-5-5` /
  // `claude-opus-5-5`, so those ids must each carry their own entry or every
  // Anthropic receipt prices to null. Both spellings carry identical published
  // rates; neither is a guess.
  "haiku-5-5": {
    inputPerMTok: 0.1,
    cachedInputPerMTok: 0.01,
    cacheWritePerMTok: 0.125,
    cacheWrite1hPerMTok: 0.2,
    outputPerMTok: 0.5,
    source: ANTHROPIC_SOURCE,
    asOf: AS_OF,
  },
  "claude-haiku-5-5": {
    inputPerMTok: 0.1,
    cachedInputPerMTok: 0.01,
    cacheWritePerMTok: 0.125,
    cacheWrite1hPerMTok: 0.2,
    outputPerMTok: 0.5,
    source: ANTHROPIC_SOURCE,
    asOf: AS_OF,
  },
  // sonnet-5-5: input 2.00, read 0.10, output 10.00, 5m write 2.50, 1h write 4.00.
  "sonnet-5-5": {
    inputPerMTok: 2.0,
    cachedInputPerMTok: 0.1,
    cacheWritePerMTok: 2.5,
    cacheWrite1hPerMTok: 4.0,
    outputPerMTok: 10.0,
    source: ANTHROPIC_SOURCE,
    asOf: AS_OF,
  },
  "claude-sonnet-5-5": {
    inputPerMTok: 2.0,
    cachedInputPerMTok: 0.1,
    cacheWritePerMTok: 2.5,
    cacheWrite1hPerMTok: 4.0,
    outputPerMTok: 10.0,
    source: ANTHROPIC_SOURCE,
    asOf: AS_OF,
  },
  // opus-5-5: input 4.00, read 0.20, output 20.00, 5m write 5.00, 1h write 8.00.
  "opus-5-5": {
    inputPerMTok: 4.0,
    cachedInputPerMTok: 0.2,
    cacheWritePerMTok: 5.0,
    cacheWrite1hPerMTok: 8.0,
    outputPerMTok: 20.0,
    source: ANTHROPIC_SOURCE,
    asOf: AS_OF,
  },
  "claude-opus-5-5": {
    inputPerMTok: 4.0,
    cachedInputPerMTok: 0.2,
    cacheWritePerMTok: 5.0,
    cacheWrite1hPerMTok: 8.0,
    outputPerMTok: 20.0,
    source: ANTHROPIC_SOURCE,
    asOf: AS_OF,
  },
});
