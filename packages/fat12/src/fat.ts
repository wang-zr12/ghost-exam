// FAT12 allocation table: 12-bit entries packed two per three bytes.
//
// Entry 0 holds the media descriptor in its low byte (with the top nibble set
// to 0xF); entry 1 is the end-of-chain marker. Data clusters start at index 2.
// These helpers are pure and operate on a raw FAT byte region.

export const FAT12_EOC = 0xfff; // end-of-chain marker written for the last cluster
export const FAT12_EOC_MIN = 0xff8; // values >= this mean end of chain
export const FAT12_BAD = 0xff7; // bad cluster marker
export const FAT12_FREE = 0x000;

/** Read the 12-bit FAT entry for a cluster from a FAT byte region. */
export function readFatEntry(fat: Uint8Array, cluster: number): number {
  const offset = Math.floor((cluster * 3) / 2);
  const lo = fat[offset] ?? 0;
  const hi = fat[offset + 1] ?? 0;
  if ((cluster & 1) === 0) {
    // even cluster: low 8 bits from byte0, high 4 bits from low nibble of byte1
    return lo | ((hi & 0x0f) << 8);
  }
  // odd cluster: low 4 bits from high nibble of byte0, high 8 bits from byte1
  return (lo >> 4) | (hi << 4);
}

/** Write a 12-bit FAT entry for a cluster into a FAT byte region. */
export function writeFatEntry(fat: Uint8Array, cluster: number, value: number): void {
  const v = value & 0xfff;
  const offset = Math.floor((cluster * 3) / 2);
  const lo = fat[offset] ?? 0;
  const hi = fat[offset + 1] ?? 0;
  if ((cluster & 1) === 0) {
    fat[offset] = v & 0xff;
    fat[offset + 1] = (hi & 0xf0) | ((v >> 8) & 0x0f);
  } else {
    fat[offset] = (lo & 0x0f) | ((v << 4) & 0xf0);
    fat[offset + 1] = (v >> 4) & 0xff;
  }
}

/** True if a FAT entry marks the end of a cluster chain. */
export function isEndOfChain(value: number): boolean {
  return value >= FAT12_EOC_MIN;
}

/** Walk a cluster chain starting at `first`, returning the ordered clusters. */
export function readChain(fat: Uint8Array, first: number, maxClusters: number): number[] {
  const out: number[] = [];
  let cluster = first;
  const seen = new Set<number>();
  while (cluster >= 2 && cluster < maxClusters + 2 && !isEndOfChain(cluster)) {
    if (seen.has(cluster)) {
      throw new Error(`FAT chain loops at cluster ${cluster}; image is corrupt.`);
    }
    seen.add(cluster);
    out.push(cluster);
    const next = readFatEntry(fat, cluster);
    if (next === FAT12_FREE || next === FAT12_BAD) {
      throw new Error(`FAT chain hits a free/bad cluster after ${cluster}; image is corrupt.`);
    }
    cluster = next;
  }
  return out;
}
