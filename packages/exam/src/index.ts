// @ghost-exam/exam public surface (isomorphic).
//
// Task loader, graders, moments detector and verdicts wait for the contracts
// package. This slice ships the seed inventory, the INVENT.DAT format and the
// deterministic B: disk builder.

export type {
  FileEntry,
  Geometry,
  BuildImage,
  BuildImageOptions,
  ReadImage,
  ReadImageResult,
  RewriteImage,
  RewriteImageOptions,
} from "./fat12-api.js";

export { SEED_INVENTORY, centsToPrice, type SeedItem } from "./seed.js";

export {
  serializeInvent,
  serializeInventText,
  parseInvent,
  seedToRecords,
  type Record,
} from "./invent-dat.js";

export {
  EXAM_EPOCH,
  EXAM_VOLUME_LABEL,
  seedInventDat,
  examDiskFiles,
  buildExamDisk,
  type RuntimeBinaries,
  type AcmeProgram,
  type BuildExamDiskInput,
} from "./disk-builder.js";

export { loadTask } from "./task/load.js";

export {
  readParams,
  type RecordParams,
  type RecordExistsParams,
  type RecordAbsentParams,
  type NumberCloseParams,
  type FileEqualsParams,
  type FileLinesSetParams,
  type ScreenAtPromptParams,
  type UnchangedExceptParams,
  type CheckParamsByKind,
} from "./task/params.js";
