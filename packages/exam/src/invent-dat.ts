// Canonical INVENT.DAT serializer.
//
// The file is the ground truth the grader reads, so its byte format is fixed
// here and matched exactly by apps-1991/INVENT.BAS. One record per line:
//
//   NAME,QTY,PRICE<CRLF>
//
// NAME is upper case with no commas or quotes (guaranteed by the seed rules),
// QTY is a plain integer, PRICE is a two-decimal string. Lines end with CRLF
// (DOS), and the file ends with a trailing CRLF so BASIC's line reader sees a
// clean final record. No Node built-ins: this module is isomorphic.

import { centsToPrice, type SeedItem } from "./seed.js";

/** A single inventory record in memory. */
export interface Record {
  name: string;
  qty: number;
  priceCents: number;
}

const CRLF = "\r\n";

const NAME_RE = /^[A-Z0-9](?:[A-Z0-9 ]{0,18}[A-Z0-9])?$/;

/** Validate one record against the seed/name rules; throw with an actionable message. */
function assertValid(r: Record, index: number): void {
  if (!NAME_RE.test(r.name)) {
    throw new Error(
      `INVENT.DAT record ${index + 1}: name ${JSON.stringify(r.name)} must be 1-20 chars of A-Z, 0-9 and single spaces, no leading/trailing space`,
    );
  }
  if (!Number.isInteger(r.qty) || r.qty < 0) {
    throw new Error(`INVENT.DAT record ${index + 1}: qty must be a non-negative integer, got ${r.qty}`);
  }
  if (!Number.isInteger(r.priceCents) || r.priceCents < 0) {
    throw new Error(`INVENT.DAT record ${index + 1}: priceCents must be a non-negative integer, got ${r.priceCents}`);
  }
}

/** Serialize records to the canonical INVENT.DAT text (with CRLF endings). */
export function serializeInventText(records: readonly Record[]): string {
  records.forEach(assertValid);
  return records.map((r) => `${r.name},${r.qty},${centsToPrice(r.priceCents)}`).join(CRLF) + CRLF;
}

/** Serialize records to INVENT.DAT bytes (ASCII). */
export function serializeInvent(records: readonly Record[]): Uint8Array {
  const text = serializeInventText(records);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0x7f) {
      throw new Error(`INVENT.DAT must be ASCII; found code ${code} at offset ${i}`);
    }
    bytes[i] = code;
  }
  return bytes;
}

/** Parse INVENT.DAT bytes back into records (CRLF or LF tolerated, blank lines ignored). */
export function parseInvent(bytes: Uint8Array): Record[] {
  let text = "";
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i] ?? 0);
  const lines = text.split(/\r\n|\n/);
  const out: Record[] = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const parts = line.split(",");
    if (parts.length !== 3) {
      throw new Error(`INVENT.DAT: malformed line ${JSON.stringify(line)} (expected NAME,QTY,PRICE)`);
    }
    const name = parts[0] ?? "";
    const qty = Number(parts[1]);
    const priceCents = Math.round(Number(parts[2]) * 100);
    out.push({ name, qty, priceCents });
  }
  return out;
}

/** The seed records as plain Record objects, in file order. */
export function seedToRecords(seed: readonly SeedItem[]): Record[] {
  return seed.map((s) => ({ name: s.name, qty: s.qty, priceCents: s.priceCents }));
}
