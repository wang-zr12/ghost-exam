// @ghost-exam/fat12: build, read and rewrite FAT12 floppy images.
//
// Isomorphic (Node and browser). Paths are uppercase, "/"-separated, relative
// DOS 8.3 paths with deterministic ordering.

export { buildImage, readImage, rewriteImage } from "./image.js";
export type {
  BuildOptions,
  FileEntry,
  Geometry,
  ReadResult,
  RewriteOptions,
} from "./types.js";
export { InvalidNameError, isValidPath, parsePath } from "./name.js";
export { geometryFor, geometryForLength } from "./geometry.js";
