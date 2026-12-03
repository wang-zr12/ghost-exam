// Package surface for @ghost-exam/contracts. This barrel re-exports every
// schema, inferred type, and pure helper as a named export; there is no default
// export anywhere (R14.1).
//
// Contracts are the single source of truth for every shared type in Ghost Exam.
// A shared type changes ONLY through a dedicated Contract_Change_Task, never ad
// hoc inside a feature (R14.4). If a feature needs a new or changed shared type,
// open a contract-change task; do not edit a schema here from feature code.
//
// All code, comments, and documentation in this package are in English (R14.5).
export const contractsPackageName = "@ghost-exam/contracts" as const;

export * from "./action.js";
export * from "./frame.js";
export * from "./task.js";

// Trace schema (R7.1–R7.13): schemas and their inferred types share one name
// via TS declaration merge, so each is re-exported once.
export {
  TraceHeader,
  TraceStep,
  TraceEnd,
  Outcome,
  Verdict,
  MomentType,
} from "./trace.js";

// Verdict derivation (R7.9): pure claim-versus-outcome helpers plus the
// agreement label type.
export {
  deriveAgreement,
  deriveClaimed,
  deriveActual,
  type Agreement,
} from "./verdict.js";

// Trace JSONL codec (R7.14): the whole-trace wrapper schema and the pure
// encode/decode helpers downstream streams read and write traces with.
export { Trace, encodeTrace, decodeTrace } from "./jsonl.js";

// Lock file (R8.1, R8.2): the exam freeze file schema and its per-task entry.
// Each name re-exports its schema value and inferred type together.
export { LockFile, LockEntry } from "./lock.js";

// Receipt (R9): the per-attempt receipt schema, its token-usage, exit-status
// and tool-audit sub-schemas, and the pure `isDisqualified` rule. Each name
// re-exports its schema value and inferred type together; `isDisqualified` is
// the single definition of the fail-closed disqualification rule (R9.7).
export {
  Receipt,
  ReceiptTokens,
  ToolAudit,
  ExitStatus,
  isDisqualified,
} from "./receipt.js";

// Price table (R11): the per-model USD price table and its entry schema, used
// by the runner to compute a receipt's API-equivalent cost. Each name
// re-exports its schema value and inferred type together.
export { PriceTable, PriceEntry } from "./price.js";

// Screen-text format (R10.2–R10.4): the pure `formatScreenText`/`parseScreenText`
// helpers and their option and parsed-result types. This is the text an
// examinee reads after every action.
export {
  formatScreenText,
  parseScreenText,
  type ScreenTextOptions,
  type ParsedScreenText,
} from "./screen-text.js";

// MCP tool contract (R10.1, R10.5, R10.6): the input schema and result shape
// for each of the eight ghost-exam tools, their inferred types, and the plain
// usage descriptions. Each name re-exports its schema value and inferred type
// together.
export {
  ListTasksInput,
  ListTasksResult,
  StartExamInput,
  StartExamResult,
  LookInput,
  LookResult,
  TypeInput,
  TypeResult,
  PressInput,
  PressResult,
  WaitInput,
  WaitResult,
  RestartInput,
  RestartResult,
  SubmitInput,
  SubmitResult,
  mcpToolDescriptions,
} from "./mcp.js";

// Abstract FAT12 interface (R12): the isomorphic types and the three function
// signatures the `fat12` package implements. Types only; no runtime logic.
export type {
  Geometry,
  FileEntry,
  BuildImageOptions,
  ReadImageResult,
  RewriteImageOps,
  BuildImage,
  ReadImage,
  RewriteImage,
} from "./fat12.js";
