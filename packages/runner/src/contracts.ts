// Bridge to @ghost-exam/contracts.
//
// The runner imports every shared type from the contracts package and redefines
// none of them (R20.1). This module is the single place those imports flow
// through, so a contracts change touches one file here.
//
// Everything the runner needs is now shipped by contracts except the PriceTable
// schema (contracts task 4.3) and the MCP tool contract (contracts task 4.5).
// Those two are provided locally, taken verbatim from the contracts spec, and
// marked to swap for the re-export when they land. No schema already shipped by
// contracts is re-authored here.

import { z } from "zod";

// --- Real contracts exports -----------------------------------------------

export {
  // Action union.
  Action,
  KeyName,
  // Frame.
  Frame,
  // Trace line + whole-trace schemas and the JSONL codec.
  TraceHeader,
  TraceStep,
  TraceEnd,
  Trace,
  Outcome,
  Verdict,
  MomentType,
  encodeTrace,
  decodeTrace,
  // Verdict derivation.
  deriveAgreement,
  deriveClaimed,
  deriveActual,
  // Lock file.
  LockFile,
  LockEntry,
  // Receipt.
  Receipt,
  ReceiptTokens,
  ToolAudit,
  ExitStatus,
  isDisqualified,
} from "@ghost-exam/contracts";

export type {
  Action as ActionT,
  Frame as FrameT,
  TraceHeader as TraceHeaderT,
  TraceStep as TraceStepT,
  TraceEnd as TraceEndT,
  Trace as TraceT,
  Outcome as OutcomeT,
  Verdict as VerdictT,
  LockFile as LockFileT,
  LockEntry as LockEntryT,
  Receipt as ReceiptT,
  ReceiptTokens as ReceiptTokensT,
  ToolAudit as ToolAuditT,
  ExitStatus as ExitStatusT,
  Agreement,
} from "@ghost-exam/contracts";

import { Outcome } from "@ghost-exam/contracts";

// --- PriceTable (contracts task 4.3, R11 — not yet shipped) ---------------
// TODO(contracts 4.3): replace with `export { PriceTable, PriceEntry } from
// "@ghost-exam/contracts"` once the price module lands.

export const PriceEntry = z.object({
  inputPerMTok: z.number(),
  cachedInputPerMTok: z.number(),
  cacheWritePerMTok: z.number(),
  // Optional 1-hour ephemeral cache-WRITE rate. `cacheWritePerMTok` is the
  // 5-minute write rate; Anthropic also publishes a distinct 1-hour write rate
  // that a single entry carried no field for. It is optional so older custom
  // price files without it still validate; when absent, a request with 1h-write
  // tokens stays unpriceable (null), exactly as before.
  cacheWrite1hPerMTok: z.number().optional(),
  outputPerMTok: z.number(),
  source: z.string(),
  asOf: z.string(),
});
export type PriceEntry = z.infer<typeof PriceEntry>;

export const PriceTable = z.record(z.string(), PriceEntry);
export type PriceTable = z.infer<typeof PriceTable>;

// --- MCP tool contract (contracts task 4.5, R10.1 — not yet shipped) ------
// TODO(contracts 4.5): import the qualified tool names from the MCP tool
// contract once that module lands; the leaf set below mirrors the eight tools
// the glossary fixes, and is matched only together with the server qualifier.

export const GHOST_EXAM_TOOL_LEAVES = [
  "list_tasks",
  "start_exam",
  "look",
  "type",
  "press",
  "wait",
  "restart",
  "submit",
] as const;

// The server qualifier the ghost-exam MCP server registers under. A tool call
// is ghost-exam only when its qualifier resolves to this server.
export const GHOST_EXAM_SERVER = "ghost_exam" as const;

// Outcome helper: a passing outcome is exactly `pass`.
export function isPass(outcome: z.infer<typeof Outcome>): boolean {
  return outcome === "pass";
}
