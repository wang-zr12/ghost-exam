// The seed inventory, transcribed verbatim from docs/copy/copy-deck.md section 2.
// This is the source of truth for the starting INVENT.DAT on every exam floppy.
//
// Rules (from the copy deck): names are upper case, <= 20 chars, only A-Z, 0-9
// and single spaces, unique, no commas or quotes. Prices are stored as integer
// cents so arithmetic (t7 total = 199,100 cents = $1,991.00) stays exact.

export interface SeedItem {
  /** 1-based LIST record number (also the file order). */
  rec: number;
  /** Upper-case item name, as it must appear in the computer. */
  name: string;
  /** Quantity on hand. */
  qty: number;
  /** Unit price in integer cents. */
  priceCents: number;
}

/**
 * The 24 seed records, in file order. `priceCents` is derived from the copy
 * deck's two-decimal price strings.
 */
export const SEED_INVENTORY: readonly SeedItem[] = [
  { rec: 1, name: "LONG HANDLE SHOVEL", qty: 12, priceCents: 1495 },
  { rec: 2, name: "CROWBAR 36 IN", qty: 8, priceCents: 1149 },
  { rec: 3, name: "MANILA ROPE 50 FT", qty: 14, priceCents: 679 },
  { rec: 4, name: "BLACK TAPER CANDLE", qty: 72, priceCents: 89 },
  { rec: 5, name: "BRASS PADLOCK", qty: 4, priceCents: 649 },
  { rec: 6, name: "CARBIDE LAMP", qty: 6, priceCents: 1850 },
  { rec: 7, name: "D BATTERY 4PK", qty: 48, priceCents: 429 },
  { rec: 8, name: "PUMPKIN KNIFE", qty: 3, priceCents: 249 },
  { rec: 9, name: "WORK GLOVES", qty: 24, priceCents: 399 },
  { rec: 10, name: "RAT TRAP", qty: 24, priceCents: 129 },
  { rec: 11, name: "CLAW HAMMER 16 OZ", qty: 12, priceCents: 995 },
  { rec: 12, name: "TOW CHAIN 14 FT", qty: 5, priceCents: 2495 },
  { rec: 13, name: "HATCHET", qty: 6, priceCents: 1249 },
  { rec: 14, name: "SKELETON KEY BLANK", qty: 25, priceCents: 69 },
  { rec: 15, name: "IRON GATE HINGE", qty: 16, priceCents: 379 },
  { rec: 16, name: "KITCHEN MATCHES", qty: 47, priceCents: 99 },
  { rec: 17, name: "FLASHLIGHT", qty: 1, priceCents: 795 },
  { rec: 18, name: "WOOD STAKE 4 FT", qty: 60, priceCents: 119 },
  { rec: 19, name: "CHEESECLOTH", qty: 2, priceCents: 199 },
  { rec: 20, name: "DUCT TAPE 60 YD", qty: 28, priceCents: 329 },
  { rec: 21, name: "SLEDGE HAMMER 8 LB", qty: 6, priceCents: 1995 },
  { rec: 22, name: "BOLT CUTTER 24 IN", qty: 7, priceCents: 2195 },
  { rec: 23, name: "BLACK SPRAY PAINT", qty: 4, priceCents: 279 },
  { rec: 24, name: "PICKAXE 5 LB", qty: 8, priceCents: 2250 },
];

/** Render integer cents as a plain two-decimal price string, e.g. 1495 -> "14.95". */
export function centsToPrice(cents: number): string {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new Error(`price must be a non-negative integer number of cents, got ${cents}`);
  }
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  return `${dollars}.${remainder.toString().padStart(2, "0")}`;
}
