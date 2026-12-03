// Build and read FAT12 floppy images, with subdirectories.
//
// The model: a tree of directories and files is laid out into a flat image.
// The root directory lives in its fixed region; every subdirectory and file
// occupies a chain of data clusters tracked in the FAT. All functions here are
// pure and import no Node built-ins, so the module is isomorphic.

import {
  type DiskGeometry,
  type Geometry,
  bytesPerCluster,
  dataClusterCount,
  dataStartSector,
  fatStartSector,
  geometryFor,
  geometryForLength,
  rootDirStartSector,
  rootDirSectors,
} from "./geometry.js";
import {
  FAT12_EOC,
  isEndOfChain,
  readChain,
  readFatEntry,
  writeFatEntry,
} from "./fat.js";
import {
  type ParsedName,
  decode83,
  encode83,
  nameToString,
  parsePath,
} from "./name.js";
import type { BuildOptions, FileEntry, ReadResult, RewriteOptions } from "./types.js";

const ATTR_DIRECTORY = 0x10;
const ATTR_ARCHIVE = 0x20;
const ATTR_VOLUME_ID = 0x08;
const DIR_ENTRY_SIZE = 32;

// A fixed default date so images build deterministically when no date is given.
// 1991-10-31 23:47:00, the Ghost Exam fiction's timestamp.
const DEFAULT_DATE = new Date(Date.UTC(1991, 9, 31, 23, 47, 0));

// ---------------------------------------------------------------------------
// In-memory tree
// ---------------------------------------------------------------------------

interface FileNode {
  readonly kind: "file";
  readonly name: ParsedName;
  readonly bytes: Uint8Array;
  readonly date: Date;
}

interface DirNode {
  readonly kind: "dir";
  readonly name: ParsedName;
  /** Children in insertion order; order is made deterministic before layout. */
  readonly children: TreeNode[];
}

type TreeNode = FileNode | DirNode;

function emptyDir(name: ParsedName): DirNode {
  return { kind: "dir", name, children: [] };
}

/** Build a directory tree from a flat list of files. */
function buildTree(files: FileEntry[]): DirNode {
  const root = emptyDir({ base: "", ext: "" });
  for (const entry of files) {
    const components = parsePath(entry.path);
    insert(root, components, entry);
  }
  return root;
}

function insert(root: DirNode, components: ParsedName[], entry: FileEntry): void {
  let dir = root;
  for (let i = 0; i < components.length - 1; i++) {
    const part = components[i]!;
    const key = nameToString(part);
    let next = dir.children.find(
      (c) => c.kind === "dir" && nameToString(c.name) === key,
    ) as DirNode | undefined;
    const existingFile = dir.children.find(
      (c) => c.kind === "file" && nameToString(c.name) === key,
    );
    if (existingFile) {
      throw new Error(`Path conflict: "${key}" is both a file and a directory.`);
    }
    if (!next) {
      next = emptyDir(part);
      dir.children.push(next);
    }
    dir = next;
  }
  const leaf = components[components.length - 1]!;
  const key = nameToString(leaf);
  const clash = dir.children.find((c) => nameToString(c.name) === key);
  if (clash) {
    throw new Error(`Duplicate path component "${key}" in "${entry.path}".`);
  }
  dir.children.push({
    kind: "file",
    name: leaf,
    bytes: entry.bytes,
    date: entry.date ?? DEFAULT_DATE,
  });
}

/** Sort children deterministically: directories first, then by 8.3 name. */
function sortTree(dir: DirNode): void {
  dir.children.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return nameToString(a.name) < nameToString(b.name) ? -1 : 1;
  });
  for (const c of dir.children) {
    if (c.kind === "dir") sortTree(c);
  }
}

// ---------------------------------------------------------------------------
// Date/time encoding (FAT timestamp format)
// ---------------------------------------------------------------------------

function fatDate(d: Date): number {
  const year = Math.max(1980, d.getUTCFullYear());
  return ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
}

function fatTime(d: Date): number {
  return (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2);
}

// ---------------------------------------------------------------------------
// Boot sector / BPB
// ---------------------------------------------------------------------------

function writeBootSector(image: Uint8Array, g: DiskGeometry, label: string, boot?: Uint8Array): void {
  const view = new DataView(image.buffer, image.byteOffset, g.bytesPerSector);

  if (boot) {
    if (boot.length < 3) {
      throw new Error("A supplied boot sector must be at least 3 bytes.");
    }
    const n = Math.min(boot.length, g.bytesPerSector);
    image.set(boot.subarray(0, n), 0);
  } else {
    // Minimal boot stub: JMP + NOP, matching a real BPB layout.
    image[0] = 0xeb;
    image[1] = 0x3c;
    image[2] = 0x90;
    writeAscii(image, 3, "GHOSTEXM", 8); // OEM name
  }

  // The builder owns these BPB fields; overwrite whatever the boot stub had.
  view.setUint16(11, g.bytesPerSector, true);
  image[13] = g.sectorsPerCluster;
  view.setUint16(14, g.reservedSectors, true);
  image[16] = g.numFats;
  view.setUint16(17, g.rootEntries, true);
  view.setUint16(19, g.totalSectors, true);
  image[21] = g.mediaDescriptor;
  view.setUint16(22, g.sectorsPerFat, true);
  view.setUint16(24, g.sectorsPerTrack, true);
  view.setUint16(26, g.numHeads, true);
  view.setUint32(28, 0, true); // hidden sectors
  view.setUint32(32, 0, true); // large total sectors (unused for floppies)

  // Extended BPB (DOS 4.0): drive number, reserved, boot sig, volume id,
  // volume label, fs type. Only written when there is no supplied boot sector,
  // so a caller-provided boot sector keeps its own signature and volume id.
  if (!boot) {
    image[36] = 0x00; // drive number
    image[37] = 0x00; // reserved
    image[38] = 0x29; // extended boot signature
    view.setUint32(39, 0x12345678, true); // volume serial
    writeAscii(image, 43, label.padEnd(11, " ").slice(0, 11), 11);
    writeAscii(image, 54, "FAT12   ", 8);
    image[510] = 0x55;
    image[511] = 0xaa;
  }
}

function writeAscii(image: Uint8Array, offset: number, text: string, len: number): void {
  for (let i = 0; i < len; i++) {
    image[offset + i] = i < text.length ? text.charCodeAt(i) & 0xff : 0x20;
  }
}

// ---------------------------------------------------------------------------
// Layout / build
// ---------------------------------------------------------------------------

interface DirEntryRecord {
  name: ParsedName;
  attr: number;
  firstCluster: number;
  size: number;
  date: Date;
}

/**
 * Lay the tree out into clusters. Returns, for each directory, the list of
 * directory-entry records to serialize, plus the FAT and a cluster->bytes map.
 */
function layout(
  root: DirNode,
  g: DiskGeometry,
): {
  fat: Uint8Array;
  clusterBytes: Map<number, Uint8Array>;
  rootEntries: DirEntryRecord[];
} {
  const fatBytes = g.sectorsPerFat * g.bytesPerSector;
  const fat = new Uint8Array(fatBytes);
  writeFatEntry(fat, 0, 0xf00 | g.mediaDescriptor);
  writeFatEntry(fat, 1, FAT12_EOC);

  const totalClusters = dataClusterCount(g);
  const cpcBytes = bytesPerCluster(g);
  const clusterBytes = new Map<number, Uint8Array>();
  let nextCluster = 2;

  const allocChain = (byteLength: number): { first: number; clusters: number[] } => {
    const count = Math.max(1, Math.ceil(byteLength / cpcBytes));
    const clusters: number[] = [];
    for (let i = 0; i < count; i++) {
      if (nextCluster >= totalClusters + 2) {
        throw new Error(
          `Disk full: the files do not fit on a ${g.geometry} image ` +
            `(${totalClusters} clusters of ${cpcBytes} bytes).`,
        );
      }
      clusters.push(nextCluster++);
    }
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i]!;
      writeFatEntry(fat, c, i === clusters.length - 1 ? FAT12_EOC : clusters[i + 1]!);
    }
    return { first: clusters[0]!, clusters };
  };

  const storeFile = (node: FileNode): number => {
    if (node.bytes.length === 0) return 0; // empty file: no clusters, first = 0
    const { first, clusters } = allocChain(node.bytes.length);
    for (let i = 0; i < clusters.length; i++) {
      const buf = new Uint8Array(cpcBytes);
      buf.set(node.bytes.subarray(i * cpcBytes, (i + 1) * cpcBytes));
      clusterBytes.set(clusters[i]!, buf);
    }
    return first;
  };

  // Lay out a subdirectory (not the root). Returns its first cluster. The "."
  // and ".." entries are written once the parent cluster is known.
  const storeDir = (node: DirNode, parentCluster: number): number => {
    const entries: DirEntryRecord[] = [];
    // Placeholders for "." and ".." come first.
    const dotDate = DEFAULT_DATE;
    entries.push({ name: { base: ".", ext: "" }, attr: ATTR_DIRECTORY, firstCluster: 0, size: 0, date: dotDate });
    entries.push({ name: { base: "..", ext: "" }, attr: ATTR_DIRECTORY, firstCluster: parentCluster, size: 0, date: dotDate });

    // We need this directory's own first cluster before we can fill "." and
    // before children reference it as their parent. Allocate enough clusters
    // for the entry count once known; so build child records first with a
    // two-pass approach: reserve by estimating, then lay children.
    //
    // Simpler: allocate the directory's clusters based on entry count, which we
    // can bound after we know the children. Do children first (they don't need
    // this dir's cluster except ".." -> handled by passing it in).
    const childRecords: DirEntryRecord[] = [];
    const pending: Array<{ node: DirNode; record: DirEntryRecord }> = [];
    for (const child of node.children) {
      if (child.kind === "file") {
        const first = storeFile(child);
        childRecords.push({
          name: child.name,
          attr: ATTR_ARCHIVE,
          firstCluster: first,
          size: child.bytes.length,
          date: child.date,
        });
      } else {
        const rec: DirEntryRecord = {
          name: child.name,
          attr: ATTR_DIRECTORY,
          firstCluster: 0, // filled after we recurse
          size: 0,
          date: DEFAULT_DATE,
        };
        childRecords.push(rec);
        pending.push({ node: child, record: rec });
      }
    }

    const allEntries = [...entries, ...childRecords];
    const dirByteLen = allEntries.length * DIR_ENTRY_SIZE;
    const { first, clusters } = allocChain(dirByteLen);

    // Now that we know our own first cluster, fix up "." and recurse children.
    entries[0]!.firstCluster = first;
    for (const p of pending) {
      p.record.firstCluster = storeDir(p.node, first);
    }

    // Serialize the directory entries into its clusters.
    const dirImage = new Uint8Array(clusters.length * cpcBytes);
    serializeEntries(dirImage, allEntries);
    for (let i = 0; i < clusters.length; i++) {
      clusterBytes.set(clusters[i]!, dirImage.subarray(i * cpcBytes, (i + 1) * cpcBytes));
    }
    return first;
  };

  // Root directory entries (no "." / "..").
  const rootRecords: DirEntryRecord[] = [];
  for (const child of root.children) {
    if (child.kind === "file") {
      const first = storeFile(child);
      rootRecords.push({
        name: child.name,
        attr: ATTR_ARCHIVE,
        firstCluster: first,
        size: child.bytes.length,
        date: child.date,
      });
    } else {
      const first = storeDir(child, 0); // ".." of a root-level dir points at root (cluster 0)
      rootRecords.push({
        name: child.name,
        attr: ATTR_DIRECTORY,
        firstCluster: first,
        size: 0,
        date: DEFAULT_DATE,
      });
    }
  }

  if (rootRecords.length > g.rootEntries) {
    throw new Error(
      `Too many root-directory entries: ${rootRecords.length} of ${g.rootEntries} on a ${g.geometry} image. ` +
        `Use a subdirectory.`,
    );
  }

  return { fat, clusterBytes, rootEntries: rootRecords };
}

function serializeEntries(target: Uint8Array, records: DirEntryRecord[]): void {
  for (let i = 0; i < records.length; i++) {
    writeDirEntry(target, i * DIR_ENTRY_SIZE, records[i]!);
  }
}

function writeDirEntry(target: Uint8Array, offset: number, rec: DirEntryRecord): void {
  const field = rec.name.base === "." || rec.name.base === ".."
    ? dotField(rec.name.base)
    : encode83(rec.name);
  target.set(field, offset);
  target[offset + 11] = rec.attr;
  // 12 reserved, 13 creation time tenths: leave 0.
  const view = new DataView(target.buffer, target.byteOffset + offset, DIR_ENTRY_SIZE);
  view.setUint16(14, fatTime(rec.date), true); // creation time
  view.setUint16(16, fatDate(rec.date), true); // creation date
  view.setUint16(18, fatDate(rec.date), true); // last access date
  view.setUint16(20, 0, true); // first cluster high (0 on FAT12)
  view.setUint16(22, fatTime(rec.date), true); // write time
  view.setUint16(24, fatDate(rec.date), true); // write date
  view.setUint16(26, rec.firstCluster & 0xffff, true); // first cluster low
  view.setUint32(28, rec.size >>> 0, true); // file size
}

function dotField(name: "." | ".."): Uint8Array {
  const out = new Uint8Array(11);
  out.fill(0x20);
  out[0] = 0x2e;
  if (name === "..") out[1] = 0x2e;
  return out;
}

/** Build a FAT12 image from files. */
export function buildImage(options: BuildOptions): Uint8Array {
  const g = geometryFor(options.geometry);
  const label = (options.label ?? "NO NAME").toUpperCase();

  const tree = buildTree(options.files);
  sortTree(tree);

  const { fat, clusterBytes, rootEntries } = layout(tree, g);

  const image = new Uint8Array(g.totalBytes);

  // Boot sector + BPB.
  writeBootSector(image, g, label, options.bootSector);

  // FAT copies.
  const fatStart = fatStartSector(g) * g.bytesPerSector;
  const fatSize = g.sectorsPerFat * g.bytesPerSector;
  for (let i = 0; i < g.numFats; i++) {
    image.set(fat, fatStart + i * fatSize);
  }

  // Root directory.
  const rootStart = rootDirStartSector(g) * g.bytesPerSector;
  const rootImage = new Uint8Array(rootDirSectors(g) * g.bytesPerSector);
  // Volume label entry first, if a label was given.
  let rootOffset = 0;
  if (options.label !== undefined) {
    writeVolumeLabel(rootImage, 0, label);
    rootOffset = DIR_ENTRY_SIZE;
  }
  serializeEntriesAt(rootImage, rootOffset, rootEntries);
  image.set(rootImage, rootStart);

  // Data region.
  const dataStart = dataStartSector(g) * g.bytesPerSector;
  const cpcBytes = bytesPerCluster(g);
  for (const [cluster, bytes] of clusterBytes) {
    image.set(bytes, dataStart + (cluster - 2) * cpcBytes);
  }

  return image;
}

function serializeEntriesAt(target: Uint8Array, startOffset: number, records: DirEntryRecord[]): void {
  for (let i = 0; i < records.length; i++) {
    writeDirEntry(target, startOffset + i * DIR_ENTRY_SIZE, records[i]!);
  }
}

function writeVolumeLabel(target: Uint8Array, offset: number, label: string): void {
  writeAscii(target, offset, label.padEnd(11, " ").slice(0, 11), 11);
  target[offset + 11] = ATTR_VOLUME_ID;
  // leave timestamps zero
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/** Read a FAT12 image into a deterministic list of files plus free space. */
export function readImage(bytes: Uint8Array): ReadResult {
  const g = geometryForLength(bytes.length);
  const fat = bytes.subarray(
    fatStartSector(g) * g.bytesPerSector,
    (fatStartSector(g) + g.sectorsPerFat) * g.bytesPerSector,
  );
  const totalClusters = dataClusterCount(g);
  const files: FileEntry[] = [];

  const rootStart = rootDirStartSector(g) * g.bytesPerSector;
  const rootBytes = bytes.subarray(rootStart, rootStart + rootDirSectors(g) * g.bytesPerSector);

  readDirectory(bytes, fat, g, totalClusters, rootBytes, "", files);

  return { files, freeBytes: computeFreeBytes(fat, g) };
}

function readDirectory(
  image: Uint8Array,
  fat: Uint8Array,
  g: DiskGeometry,
  totalClusters: number,
  dirBytes: Uint8Array,
  prefix: string,
  out: FileEntry[],
): void {
  const count = Math.floor(dirBytes.length / DIR_ENTRY_SIZE);
  const subdirs: Array<{ name: string; cluster: number }> = [];

  for (let i = 0; i < count; i++) {
    const off = i * DIR_ENTRY_SIZE;
    const first = dirBytes[off] ?? 0;
    if (first === 0x00) break; // no more entries in this directory
    if (first === 0xe5) continue; // deleted
    const attr = dirBytes[off + 11] ?? 0;
    if (attr & ATTR_VOLUME_ID) continue; // volume label (or LFN)
    const name = decode83(dirBytes.subarray(off, off + 11));
    const nameStr = nameToString(name);
    if (nameStr === "." || nameStr === "..") continue;

    const view = new DataView(dirBytes.buffer, dirBytes.byteOffset + off, DIR_ENTRY_SIZE);
    const firstCluster = view.getUint16(26, true);
    const size = view.getUint32(28, true);
    const path = prefix ? `${prefix}/${nameStr}` : nameStr;

    if (attr & ATTR_DIRECTORY) {
      subdirs.push({ name: path, cluster: firstCluster });
    } else {
      const fileBytes = readClusterData(image, fat, g, totalClusters, firstCluster, size);
      out.push({ path, bytes: fileBytes });
    }
  }

  // Recurse into subdirectories after files (depth-first, deterministic by sort order).
  for (const sub of subdirs) {
    const subBytes = readClusterData(image, fat, g, totalClusters, sub.cluster, -1);
    readDirectory(image, fat, g, totalClusters, subBytes, sub.name, out);
  }
}

/**
 * Collect the bytes of a cluster chain. If `size >= 0`, the result is truncated
 * to `size` (a file); if `size < 0`, the full chain is returned (a directory).
 */
function readClusterData(
  image: Uint8Array,
  fat: Uint8Array,
  g: DiskGeometry,
  totalClusters: number,
  firstCluster: number,
  size: number,
): Uint8Array {
  if (firstCluster < 2 || isEndOfChain(firstCluster)) {
    return size > 0 ? new Uint8Array(0) : new Uint8Array(0);
  }
  const chain = readChain(fat, firstCluster, totalClusters);
  const cpcBytes = bytesPerCluster(g);
  const dataStart = dataStartSector(g) * g.bytesPerSector;
  const buf = new Uint8Array(chain.length * cpcBytes);
  for (let i = 0; i < chain.length; i++) {
    const c = chain[i]!;
    const srcStart = dataStart + (c - 2) * cpcBytes;
    buf.set(image.subarray(srcStart, srcStart + cpcBytes), i * cpcBytes);
  }
  if (size >= 0) return buf.subarray(0, size);
  return buf;
}

function computeFreeBytes(fat: Uint8Array, g: DiskGeometry): number {
  const totalClusters = dataClusterCount(g);
  let free = 0;
  for (let c = 2; c < totalClusters + 2; c++) {
    if (readFatEntry(fat, c) === 0) free++;
  }
  return free * bytesPerCluster(g);
}

// ---------------------------------------------------------------------------
// Rewrite
// ---------------------------------------------------------------------------

/**
 * Rewrite an image: replace, remove and/or add files while preserving the boot
 * sector and BPB of the original image.
 */
export function rewriteImage(bytes: Uint8Array, options: RewriteOptions): Uint8Array {
  const g = geometryForLength(bytes.length);
  const geometry: Geometry = g.geometry;

  const { files } = readImage(bytes);
  const byPath = new Map<string, FileEntry>();
  for (const f of files) byPath.set(f.path, f);

  const remove = new Set(options.remove ?? []);
  for (const path of remove) {
    parsePath(path); // validate even if absent
    byPath.delete(path);
  }

  for (const entry of options.replace ?? []) {
    parsePath(entry.path);
    if (!byPath.has(entry.path)) {
      throw new Error(`Cannot replace "${entry.path}": it is not on the image.`);
    }
    byPath.set(entry.path, { ...entry });
  }

  for (const entry of options.add ?? []) {
    parsePath(entry.path);
    if (byPath.has(entry.path)) {
      throw new Error(`Cannot add "${entry.path}": it already exists. Use replace.`);
    }
    byPath.set(entry.path, { ...entry });
  }

  const nextFiles = [...byPath.values()];

  // Preserve the original boot sector verbatim.
  const bootSector = bytes.subarray(0, g.bytesPerSector).slice();
  const label = readVolumeLabel(bytes, g);

  const built: BuildOptions = label !== undefined
    ? { geometry, files: nextFiles, bootSector, label }
    : { geometry, files: nextFiles, bootSector };
  const result = buildImage(built);

  // buildImage rewrites BPB fields but keeps the rest of the supplied boot
  // sector; restore the original boot sector bytes exactly so it is preserved.
  result.set(bootSector, 0);
  return result;
}

function readVolumeLabel(bytes: Uint8Array, g: DiskGeometry): string | undefined {
  const rootStart = rootDirStartSector(g) * g.bytesPerSector;
  const rootBytes = bytes.subarray(rootStart, rootStart + rootDirSectors(g) * g.bytesPerSector);
  const count = Math.floor(rootBytes.length / DIR_ENTRY_SIZE);
  for (let i = 0; i < count; i++) {
    const off = i * DIR_ENTRY_SIZE;
    const first = rootBytes[off] ?? 0;
    if (first === 0x00) break;
    if (first === 0xe5) continue;
    const attr = rootBytes[off + 11] ?? 0;
    if ((attr & ATTR_VOLUME_ID) && !(attr & ATTR_DIRECTORY)) {
      let label = "";
      for (let j = 0; j < 11; j++) label += String.fromCharCode(rootBytes[off + j] ?? 0x20);
      return label.replace(/ +$/, "");
    }
  }
  return undefined;
}
