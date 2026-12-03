// The abstract, isomorphic FAT12 interface (Requirement 12).
//
// This module declares types and function *signatures* only. It carries no
// concrete FAT12 implementation and imports nothing from `node:*`, so it stays
// isomorphic and usable in Node and the browser alike (R12.1, R12.6). The
// `@ghost-exam/fat12` package implements these signatures; consumers depend on
// this stable surface so parallel work can proceed against it (R12.7).
//
// Paths in and out are uppercase, slash-separated, DOS 8.3, relative to the
// disk root (for example "INVENT.DAT" or "SUB/FILE.TXT"). The interface stops
// at reading the whole image into a list of named files with their bytes;
// selecting a named file and parsing its bytes as variable-length DOS text
// records is the consumer's job, not this interface's (R12.5).
//
// Determinism contract (required of any implementation): for a given input
// `buildImage` is byte-for-byte deterministic, and both directory entries and
// `ReadImageResult.files` are returned in a deterministic order, ascending by
// uppercase `path`.

// The two supported floppy geometries (R12.2).
export type Geometry = "720K" | "1440K";

// One file to place on, or read from, a disk image.
export interface FileEntry {
  /** Uppercase, slash-separated, DOS 8.3 path relative to the disk root, e.g. "INVENT.DAT" or "SUB/FILE.TXT". */
  path: string;
  bytes: Uint8Array;
  /** Optional DOS timestamp; a fixed deterministic date is used when omitted. */
  date?: Date;
}

// Options for building a fresh image.
export interface BuildImageOptions {
  geometry: Geometry;
  label: string;
  files: FileEntry[];
  /** Optional boot sector to stamp; a default is used when omitted. */
  bootSector?: Uint8Array;
}

// The result of reading an image: every file with its raw bytes, plus the free
// space remaining in the data region.
export interface ReadImageResult {
  files: Array<{ path: string; bytes: Uint8Array }>;
  freeBytes: number;
}

// The edits a rewrite applies, by path.
export interface RewriteImageOps {
  replace?: FileEntry[];
  remove?: string[];
  add?: FileEntry[];
}

// Build a FAT12 image for either geometry, returning the raw disk bytes (R12.2).
export type BuildImage = (opts: BuildImageOptions) => Uint8Array;

// Read a FAT12 image's disk bytes, returning the list of files with their bytes
// and the free-space total (R12.3).
export type ReadImage = (bytes: Uint8Array) => ReadImageResult;

// Rewrite a FAT12 image: apply the ops to the input bytes and return the new
// disk bytes (R12.4).
export type RewriteImage = (bytes: Uint8Array, ops: RewriteImageOps) => Uint8Array;
