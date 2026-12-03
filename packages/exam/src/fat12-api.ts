// The shared @ghost-exam/fat12 API, declared locally as a contract for the
// parallel build. WP3 accepts `buildImage` as an injected dependency until the
// fat12 package is wired in at integration. These types must match the agreed
// shared API exactly:
//
//   buildImage({ geometry, label, files, bootSector? }): Uint8Array
//   readImage(bytes): { files: FileEntry[], freeBytes: number }
//   rewriteImage(bytes, { replace?, remove?, add? }): Uint8Array
//
// Paths are uppercase, slash-separated, relative DOS 8.3, with deterministic
// ordering. No Node built-ins are imported here, so this module stays
// isomorphic.

/** A single file placed on a FAT12 image. */
export interface FileEntry {
  /** Uppercase, slash-separated, relative DOS 8.3 path, e.g. "BACKUP/INV1031.DAT". */
  path: string;
  /** The exact file bytes. */
  bytes: Uint8Array;
  /** Optional DOS timestamp. Omit for a deterministic fixed date. */
  date?: Date;
}

/** Floppy geometries supported by the exam. */
export type Geometry = "720K" | "1440K";

/** Options for building a fresh FAT12 image. */
export interface BuildImageOptions {
  geometry: Geometry;
  /** Volume label (DOS, upper case, <= 11 chars). */
  label: string;
  files: FileEntry[];
  /** Optional custom boot sector (512 bytes). */
  bootSector?: Uint8Array;
}

/** The function that turns a set of files into a FAT12 image. */
export type BuildImage = (options: BuildImageOptions) => Uint8Array;

/** The result of reading a FAT12 image. */
export interface ReadImageResult {
  files: FileEntry[];
  freeBytes: number;
}

export type ReadImage = (bytes: Uint8Array) => ReadImageResult;

export interface RewriteImageOptions {
  replace?: FileEntry[];
  remove?: string[];
  add?: FileEntry[];
}

export type RewriteImage = (
  bytes: Uint8Array,
  options: RewriteImageOptions,
) => Uint8Array;
