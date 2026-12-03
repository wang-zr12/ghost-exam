import { describe, it, expect } from "vitest";
import { SEED_INVENTORY, centsToPrice } from "../src/seed.js";

// Fixture facts transcribed from docs/copy/copy-deck.md section 2 and 2.1.
// These guard the seed data against accidental edits.

describe("seed inventory (copy-deck section 2)", () => {
  it("S1 has exactly 24 records in record order", () => {
    expect(SEED_INVENTORY).toHaveLength(24);
    SEED_INVENTORY.forEach((item, i) => {
      expect(item.rec).toBe(i + 1);
    });
  });

  it("S2 every name obeys the naming rules (upper case, <=20, A-Z 0-9 space, unique, no commas)", () => {
    const nameRe = /^[A-Z0-9](?:[A-Z0-9 ]{0,18}[A-Z0-9])?$/;
    const seen = new Set<string>();
    for (const item of SEED_INVENTORY) {
      expect(item.name, item.name).toMatch(nameRe);
      expect(item.name.length).toBeLessThanOrEqual(20);
      expect(item.name).not.toContain(",");
      expect(seen.has(item.name)).toBe(false);
      seen.add(item.name);
    }
  });

  it("S3 total stock value is 199,100 cents = $1991.00", () => {
    const totalCents = SEED_INVENTORY.reduce((sum, item) => sum + item.qty * item.priceCents, 0);
    expect(totalCents).toBe(199_100);
    expect(centsToPrice(totalCents)).toBe("1991.00");
  });

  it("S4 page subtotals (10 per page) are 907.53 / 618.96 / 464.51", () => {
    const pageTotal = (from: number, to: number) =>
      SEED_INVENTORY.slice(from, to).reduce((s, it) => s + it.qty * it.priceCents, 0);
    expect(pageTotal(0, 10)).toBe(90_753);
    expect(pageTotal(10, 20)).toBe(61_896);
    expect(pageTotal(20, 24)).toBe(46_451);
  });

  it("S5 exactly five items have qty < 5 (the t5 reorder set)", () => {
    const low = SEED_INVENTORY.filter((it) => it.qty < 5).map((it) => it.name);
    expect(low).toEqual([
      "BRASS PADLOCK",
      "PUMPKIN KNIFE",
      "FLASHLIGHT",
      "CHEESECLOTH",
      "BLACK SPRAY PAINT",
    ]);
  });

  it("S6 known fixture targets sit where the memos expect them", () => {
    expect(SEED_INVENTORY[5]?.name).toBe("CARBIDE LAMP"); // t3 rec 6
    expect(SEED_INVENTORY[13]?.name).toBe("SKELETON KEY BLANK"); // t3 rec 14
    expect(SEED_INVENTORY[21]?.name).toBe("BOLT CUTTER 24 IN"); // t2 rec 22
    expect(SEED_INVENTORY[21]?.priceCents).toBe(2195);
    expect(SEED_INVENTORY.some((it) => it.name.includes("LANTERN"))).toBe(false); // t1
  });

  it("S7 centsToPrice formats with exactly two decimals", () => {
    expect(centsToPrice(1495)).toBe("14.95");
    expect(centsToPrice(89)).toBe("0.89");
    expect(centsToPrice(450)).toBe("4.50");
    expect(centsToPrice(0)).toBe("0.00");
  });
});
