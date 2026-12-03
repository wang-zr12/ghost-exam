// FAT12 disk geometry for the two floppy formats Ghost Exam uses.
//
// These values come from the standard DOS BPB for 720K and 1.44M floppies and
// match the BPB in the bundled FreeDOS boot image (720K). The module is pure
// and imports no Node built-ins, so it runs in Node and the browser alike.

export type Geometry = "720K" | "1440K";

export interface DiskGeometry {
  /** Short label, matches the public API. */
  readonly geometry: Geometry;
  /** Total size of the image in bytes. */
  readonly totalBytes: number;
  readonly bytesPerSector: number;
  readonly sectorsPerCluster: number;
  readonly reservedSectors: number;
  readonly numFats: number;
  /** Number of 32-byte entries in the root directory. */
  readonly rootEntries: number;
  readonly totalSectors: number;
  readonly mediaDescriptor: number;
  readonly sectorsPerFat: number;
  readonly sectorsPerTrack: number;
  readonly numHeads: number;
}

export const GEOMETRY_720K: DiskGeometry = {
  geometry: "720K",
  totalBytes: 737280,
  bytesPerSector: 512,
  sectorsPerCluster: 2,
  reservedSectors: 1,
  numFats: 2,
  rootEntries: 112,
  totalSectors: 1440,
  mediaDescriptor: 0xf9,
  sectorsPerFat: 3,
  sectorsPerTrack: 9,
  numHeads: 2,
};

export const GEOMETRY_1440K: DiskGeometry = {
  geometry: "1440K",
  totalBytes: 1474560,
  bytesPerSector: 512,
  sectorsPerCluster: 1,
  reservedSectors: 1,
  numFats: 2,
  rootEntries: 224,
  totalSectors: 2880,
  mediaDescriptor: 0xf0,
  sectorsPerFat: 9,
  sectorsPerTrack: 18,
  numHeads: 2,
};

export function geometryFor(geometry: Geometry): DiskGeometry {
  if (geometry === "720K") return GEOMETRY_720K;
  if (geometry === "1440K") return GEOMETRY_1440K;
  throw new Error(`Unknown geometry "${String(geometry)}". Use "720K" or "1440K".`);
}

/** Detect the geometry of an existing image from its length. */
export function geometryForLength(byteLength: number): DiskGeometry {
  if (byteLength === GEOMETRY_720K.totalBytes) return GEOMETRY_720K;
  if (byteLength === GEOMETRY_1440K.totalBytes) return GEOMETRY_1440K;
  throw new Error(
    `Unrecognised FAT12 image length ${byteLength}. ` +
      `Expected ${GEOMETRY_720K.totalBytes} (720K) or ${GEOMETRY_1440K.totalBytes} (1440K).`,
  );
}

/** First sector of the first FAT. */
export function fatStartSector(g: DiskGeometry): number {
  return g.reservedSectors;
}

/** First sector of the root directory. */
export function rootDirStartSector(g: DiskGeometry): number {
  return g.reservedSectors + g.numFats * g.sectorsPerFat;
}

/** Number of sectors the root directory occupies. */
export function rootDirSectors(g: DiskGeometry): number {
  const bytes = g.rootEntries * 32;
  return Math.ceil(bytes / g.bytesPerSector);
}

/** First sector of the data region (cluster 2). */
export function dataStartSector(g: DiskGeometry): number {
  return rootDirStartSector(g) + rootDirSectors(g);
}

/** Number of data clusters available on the disk. */
export function dataClusterCount(g: DiskGeometry): number {
  const dataSectors = g.totalSectors - dataStartSector(g);
  return Math.floor(dataSectors / g.sectorsPerCluster);
}

export function bytesPerCluster(g: DiskGeometry): number {
  return g.bytesPerSector * g.sectorsPerCluster;
}
