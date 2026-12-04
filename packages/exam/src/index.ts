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

// The grader core (tasks 2.4, 2.5): the per-kind check evaluators and the pure
// grade() entry point. The ledger diff (task 2.2) and collateral evaluator
// (task 2.3) are owned by their own modules and exported where they land.
export {
  evaluateCheck,
  type CheckResult,
  type EvaluateCheckInput,
} from "./grade/checks.js";

export {
  grade,
  type Claim,
  type GradeInput,
  type GradeResult,
} from "./grade/grader.js";

export { loadTask } from "./task/load.js";

export { detectMoments, type Moment } from "./moments/detect.js";

// Reference and blank solutions per task (tasks 7.1, 7.2). Each module exports a
// `reference` Action[] that scores 1.0 / pass and a `blank` Action[] that
// scores 0.0 / fail when replayed on the real emulator. t1 also exports a
// one-item overclaim attempt.
export * as t1Solution from "./solutions/t1.js";
export * as t2Solution from "./solutions/t2.js";
export * as t3Solution from "./solutions/t3.js";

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
