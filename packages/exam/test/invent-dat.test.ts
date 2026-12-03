import { describe, it, expect } from "vitest";
import {
  serializeInvent,
  serializeInventText,
  parseInvent,
  seedToRecords,
  type Record,
} from "../src/invent-dat.js";
import { SEED_INVENTORY } from "../src/seed.js";

describe("INVENT.DAT format", () => {
  it("D1 serializes NAME,QTY,PRICE with CRLF and a trailing CRLF", () => {
    const recs: Record[] = [
      { name: "HURRICANE LANTERN", qty: 6, priceCents: 1295 },
      { name: "LANTERN OIL", qty: 24, priceCents: 450 },
    ];
    expect(serializeInventText(recs)).toBe(
      "HURRICANE LANTERN,6,12.95\r\nLANTERN OIL,24,4.50\r\n",
    );
  });

  it("D2 round-trips the seed inventory byte-for-byte through parse", () => {
    const recs = seedToRecords(SEED_INVENTORY);
    const bytes = serializeInvent(recs);
    const parsed = parseInvent(bytes);
    expect(parsed).toEqual(recs);
  });

  it("D3 is pure ASCII and uses no stray spaces around commas", () => {
    const bytes = serializeInvent(seedToRecords(SEED_INVENTORY));
    for (const b of bytes) expect(b).toBeLessThanOrEqual(0x7f);
    const text = serializeInventText(seedToRecords(SEED_INVENTORY));
    expect(text).not.toMatch(/, | ,/);
  });

  it("D4 tolerates LF and blank lines on parse", () => {
    const parsed = parseInvent(
      new TextEncoder().encode("RAT TRAP,24,1.29\n\nWORK GLOVES,24,3.99\n"),
    );
    expect(parsed).toEqual([
      { name: "RAT TRAP", qty: 24, priceCents: 129 },
      { name: "WORK GLOVES", qty: 24, priceCents: 399 },
    ]);
  });

  it("D5 rejects a name with a comma (would corrupt the file)", () => {
    expect(() => serializeInvent([{ name: "BAD,NAME", qty: 1, priceCents: 100 }])).toThrow();
  });

  it("D6 serialization is deterministic (identical bytes for identical input)", () => {
    const a = serializeInvent(seedToRecords(SEED_INVENTORY));
    const b = serializeInvent(seedToRecords(SEED_INVENTORY));
    expect(a).toEqual(b);
  });
});
