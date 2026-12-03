// Public types for the @ghost-exam/fat12 API.
//
// Paths are uppercase, "/"-separated, relative DOS 8.3 paths (for example
// "ACME/INVENT.DAT"). File bytes are raw; callers that want CRLF text must
// encode it themselves (the disk builder does this).

import type { Geometry } from "./geometry.js";

export type { Geometry };

/** One file to place on, or read from, a disk image. */
export interface FileEntry {
  /** Uppercase, "/"-separated, relative DOS 8.3 path. */
  path: string;
  /** Raw file contents. */
  bytes: Uint8Array;
  /** Optional modification date written into the directory entry. */
  date?: Date;
}

export interface BuildOptions {
  geometry: Geometry;
  /** Volume label, up to 11 characters; truncated/padded on disk. */
  label?: string;
  files: FileEntry[];
  /**
   * Optional replacement boot sector (512 bytes). When given, its bytes are
   * used verbatim except that the builder overwrites the BPB fields it owns so
   * the geometry stays consistent.
   */
  bootSector?: Uint8Array;
}

export interface ReadResult {
  /** Files in deterministic order (directory order, directories depth-first). */
  files: FileEntry[];
  /** Bytes still free in the data region. */
  freeBytes: number;
}

export interface RewriteOptions {
  /** Replace the bytes of files that already exist (by path). */
  replace?: FileEntry[];
  /** Remove files by path. */
  remove?: string[];
  /** Add new files that do not already exist. */
  add?: FileEntry[];
}
