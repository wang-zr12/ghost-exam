// Assemble and validate a Receipt before any write (R6.2). An invalid Receipt
// throws, so no half-formed file lands under runs/. The runner writes the
// Receipt; the MCP server writes the Trace (R6.7, R12.1).
//
// The Receipt is linked to its Trace by filename only: the runner writes
// `<runId>.receipt.json` next to `<runId>.jsonl`, both disk-owned. The Receipt
// schema carries no runId/taskId of its own, so the sibling filename is the
// link (R6.7).

import {
  Receipt,
  isDisqualified,
  type ExitStatusT,
  type PriceEntry,
  type PriceTable,
  type ReceiptT,
  type ReceiptTokensT,
  type ToolAuditT,
} from "../contracts.js";
import { RunnerError } from "../util/errors.js";
import { apiEquivalentUsd } from "./cost.js";

export interface BuildReceiptInput {
  // The harness that drove the attempt and its version (R9.1).
  readonly harness: string;
  readonly harnessVersion: string;
  // The model the harness reported it used; when the harness reported none, the
  // requested model id is recorded so the field is never empty.
  readonly reportedModel: string | null;
  // The model requested on the command line, used as the fallback for `model`.
  readonly requestedModel: string;
  // Process exit status: a status word or a numeric exit code (R9.2).
  readonly exitStatus: ExitStatusT;
  readonly wallMs: number;
  readonly tokens: ReceiptTokensT;
  readonly toolAudit: ToolAuditT;
  // Price table keyed by model id; used for the reported model only.
  readonly priceTable: PriceTable;
  // Harness-reported credits, when present (e.g. Kiro).
  readonly credits?: number | null;
}

export function buildReceipt(input: BuildReceiptInput): ReceiptT {
  // Cost uses the reported model; fall back to the requested id only for the
  // `model` field, never for pricing (an unknown reported model prices null).
  const model = input.reportedModel ?? input.requestedModel;
  const priceEntry: PriceEntry | null =
    input.reportedModel !== null
      ? (input.priceTable[input.reportedModel] ?? null)
      : null;

  const toolAudit = input.toolAudit;

  const candidate = {
    harness: input.harness,
    harnessVersion: input.harnessVersion,
    model,
    exitStatus: input.exitStatus,
    wallMs: input.wallMs,
    tokens: input.tokens,
    apiEquivalentUsd: apiEquivalentUsd(input.tokens, priceEntry),
    credits: input.credits ?? null,
    toolAudit,
    // Disqualify when a non-ghost-exam call was seen or the audit could not be
    // trusted. isDisqualified reads the assembled receipt, so compute it on a
    // provisional receipt whose flag is false, then set it.
    disqualified: false,
  };
  candidate.disqualified = isDisqualified(candidate as ReceiptT);

  const result = Receipt.safeParse(candidate);
  if (!result.success) {
    throw new RunnerError(
      `assembled receipt is invalid and was not written: ${result.error.message}`,
    );
  }
  return result.data;
}
