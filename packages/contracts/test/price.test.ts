import { describe, expect, it } from "vitest";
import { PriceEntry, PriceTable } from "../src/price.js";

// A valid price entry: all four per-million-token prices plus provenance.
const validEntry = {
  inputPerMTok: 3,
  cachedInputPerMTok: 0.3,
  cacheWritePerMTok: 3.75,
  outputPerMTok: 15,
  source: "Anthropic pricing page",
  asOf: "2026-12-03",
};

const validTable = {
  "claude-sonnet-4": validEntry,
};

describe("PriceTable schema (R11)", () => {
  it("R11.1/R11.2/R11.3 parses a table keyed by model id with a valid entry", () => {
    const parsed = PriceTable.parse(validTable);
    const entry = parsed["claude-sonnet-4"];
    expect(entry?.inputPerMTok).toBe(3);
    expect(entry?.cachedInputPerMTok).toBe(0.3);
    expect(entry?.cacheWritePerMTok).toBe(3.75);
    expect(entry?.outputPerMTok).toBe(15);
    expect(entry?.source).toBe("Anthropic pricing page");
    expect(entry?.asOf).toBe("2026-12-03");
  });

  it("R11.2/R11.3 parses a standalone entry", () => {
    expect(PriceEntry.parse(validEntry).outputPerMTok).toBe(15);
  });

  it("R11.4 rejects an entry missing inputPerMTok with a descriptive error", () => {
    const { inputPerMTok: _omit, ...entry } = validEntry;
    expect(() => PriceTable.parse({ "m": entry })).toThrow(/inputPerMTok/i);
  });

  it("R11.4 rejects an entry missing cachedInputPerMTok with a descriptive error", () => {
    const { cachedInputPerMTok: _omit, ...entry } = validEntry;
    expect(() => PriceTable.parse({ "m": entry })).toThrow(/cachedInputPerMTok/i);
  });

  it("R11.4 rejects an entry missing cacheWritePerMTok with a descriptive error", () => {
    const { cacheWritePerMTok: _omit, ...entry } = validEntry;
    expect(() => PriceTable.parse({ "m": entry })).toThrow(/cacheWritePerMTok/i);
  });

  it("R11.4 rejects an entry missing outputPerMTok with a descriptive error", () => {
    const { outputPerMTok: _omit, ...entry } = validEntry;
    expect(() => PriceTable.parse({ "m": entry })).toThrow(/outputPerMTok/i);
  });
});
