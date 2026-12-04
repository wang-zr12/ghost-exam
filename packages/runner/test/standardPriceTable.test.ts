import { describe, expect, it } from "vitest";
import {
  standardPriceTable,
  STANDARD_PRICE_TABLE_VERSION,
} from "../src/receipt/standardPriceTable.js";
import { PriceTable } from "../src/contracts.js";

// The standard table pins the official per-million-token prices checked on
// 2026-12-03. The literals here restate the published figures from the task's
// cited pages, so this is an independent check that the shipped table matches
// the source, not a tautology against the module.

describe("standard price table (R11, R14)", () => {
  it("R11.1 validates against the contracts PriceTable schema", () => {
    expect(() => PriceTable.parse(standardPriceTable)).not.toThrow();
  });

  it("R11.3 every entry is dated and sourced on the as-of date", () => {
    for (const [, entry] of Object.entries(standardPriceTable)) {
      expect(entry.asOf).toBe("2026-12-03");
      expect(entry.source.length).toBeGreaterThan(0);
    }
    expect(STANDARD_PRICE_TABLE_VERSION).toBe("2026-12-03");
  });

  it("R14.1 OpenAI standard prices match the source (gpt-6-luna, gpt-6.2-astra)", () => {
    const luna = standardPriceTable["gpt-6-luna"]!;
    expect(luna.inputPerMTok).toBe(0.1);
    expect(luna.cachedInputPerMTok).toBe(0.01);
    expect(luna.outputPerMTok).toBe(0.5);

    const astra = standardPriceTable["gpt-6.2-astra"]!;
    expect(astra.inputPerMTok).toBe(8.0);
    expect(astra.cachedInputPerMTok).toBe(0.4);
    expect(astra.outputPerMTok).toBe(40.0);
  });

  it("R14.1 Anthropic standard prices match the source (haiku/sonnet/opus 5-5)", () => {
    // Columns on the pricing page: input / output / 5m write / 1h write /
    // cache read (hit). `cacheWritePerMTok` carries the 5-minute write rate and
    // `cacheWrite1hPerMTok` the 1-hour write rate.
    const haiku = standardPriceTable["haiku-5-5"]!;
    expect(haiku.inputPerMTok).toBe(0.1);
    expect(haiku.cachedInputPerMTok).toBe(0.01);
    expect(haiku.cacheWritePerMTok).toBe(0.125);
    expect(haiku.cacheWrite1hPerMTok).toBe(0.2);
    expect(haiku.outputPerMTok).toBe(0.5);

    const sonnet = standardPriceTable["sonnet-5-5"]!;
    expect(sonnet.inputPerMTok).toBe(2.0);
    expect(sonnet.cachedInputPerMTok).toBe(0.1);
    expect(sonnet.cacheWritePerMTok).toBe(2.5);
    expect(sonnet.cacheWrite1hPerMTok).toBe(4.0);
    expect(sonnet.outputPerMTok).toBe(10.0);

    const opus = standardPriceTable["opus-5-5"]!;
    expect(opus.inputPerMTok).toBe(4.0);
    expect(opus.cachedInputPerMTok).toBe(0.2);
    expect(opus.cacheWritePerMTok).toBe(5.0);
    expect(opus.cacheWrite1hPerMTok).toBe(8.0);
    expect(opus.outputPerMTok).toBe(20.0);
  });

  it("R14.1 OpenAI cache-write rates match the source (recorded for provenance)", () => {
    // gpt-6-luna 30m cache write 0.125; gpt-6.2-astra 30m cache write 10.00.
    expect(standardPriceTable["gpt-6-luna"]!.cacheWritePerMTok).toBe(0.125);
    expect(standardPriceTable["gpt-6.2-astra"]!.cacheWritePerMTok).toBe(10.0);
  });

  it("R14.2 Kiro and unknown models are intentionally absent (no guessed price)", () => {
    // Kiro has no published per-token standard price; its models are absent so
    // their receipts price to null and are excluded from cost-per-pass.
    expect(standardPriceTable["kiro"]).toBeUndefined();
    expect(standardPriceTable["claude-sonnet-via-kiro"]).toBeUndefined();
    // An alias / guessed id is not priced either.
    expect(standardPriceTable["gpt-6"]).toBeUndefined();
    expect(standardPriceTable["gpt-6-luna-2025"]).toBeUndefined();
  });
});
