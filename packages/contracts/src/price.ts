import { z } from "zod";

// One model's per-million-token USD prices with provenance (R11.2, R11.3).
// All four price fields are required numbers: a table entry with a missing
// price is rejected (R11.4), so cost is never computed from a guessed figure.
// Prices are USD per million tokens. `source` and `asOf` document where the
// numbers came from and when, so a published cost stays auditable.
export const PriceEntry = z.object({
  inputPerMTok: z.number(),
  cachedInputPerMTok: z.number(),
  cacheWritePerMTok: z.number(),
  outputPerMTok: z.number(),
  source: z.string(),
  asOf: z.string(),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type PriceEntry = z.infer<typeof PriceEntry>;

// PriceTable (R11.1): a map from exact model id to its PriceEntry. The runner
// computes a receipt's API-equivalent cost from this table; a model absent from
// the table has no price, and its `apiEquivalentUsd` is `null`.
export const PriceTable = z.record(z.string(), PriceEntry);

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type PriceTable = z.infer<typeof PriceTable>;
