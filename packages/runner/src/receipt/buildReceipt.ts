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
import {
  apiEquivalentUsd,
  type AnthropicAccounting,
  type AnthropicRequestUsage,
  type CostConvention,
} from "./cost.js";
import type { RequestUsageAccount } from "../harness/types.js";

// Map the harness/provider identity to its token-reporting convention. This is
// the EXPLICIT provider semantics the cost function needs; it is never inferred
// from the token counts. A harness whose reporting semantics are not published
// (kiro) or unrecognised is `unknown`, so its receipt prices to null rather than
// a guess (R14.2).
function conventionForHarness(harness: string): CostConvention {
  switch (harness) {
    case "codex":
      return "openai-inclusive";
    case "claude-code":
      return "anthropic-additive";
    default:
      // kiro, api, fake and any future harness: no published reporting
      // convention, so pricing would be a guess.
      return "unknown";
  }
}

// Whether a model's per-request input side above the Anthropic higher-tier
// threshold needs long-tier rates the short-rate price table does not carry.
// Only Haiku 5.5 has that tier; opus/sonnet have none, so their reported ids
// return false. Keyed off the reported model id (the same signal the price
// table is keyed by), never off the token magnitudes.
function appliesAnthropicLongInputThreshold(reportedModel: string | null): boolean {
  if (reportedModel === null) {
    return false;
  }
  return /haiku/i.test(reportedModel);
}

// Build the optional Anthropic per-request accounting the cost function prices
// from. The harness carries a structurally identical RequestUsageAccount[]; it
// passes straight through, tagged with whether the reported model has the
// higher-tier input threshold. The measured final aggregate output comes from
// the receipt's own `tokens.outputTokens` (the final result.usage total), so
// the cost code charges output once on that measured aggregate rather than on
// the fragmented per-message output sum the stream reports. It is left null when
// the aggregate output was not reported; the cost code then keeps the
// per-request output sum. Returns null (price from the merged aggregate) unless
// the convention is Anthropic and a reconciled breakdown is present.
function anthropicAccountingFor(
  convention: CostConvention,
  reportedModel: string | null,
  accounting: readonly RequestUsageAccount[] | null | undefined,
  tokens: ReceiptTokensT,
): AnthropicAccounting | null {
  if (convention !== "anthropic-additive" || accounting == null) {
    return null;
  }
  return {
    requests: accounting as readonly AnthropicRequestUsage[],
    appliesLongInputThreshold: appliesAnthropicLongInputThreshold(reportedModel),
    finalAggregateOutputTokens: tokens.outputTokens,
  };
}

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
  // Optional per-request token accounting from the harness, used SOLELY for a
  // better price (R14). Never recorded on the receipt; the receipt's `tokens`
  // are unchanged. Priced only under the Anthropic convention.
  readonly accounting?: readonly RequestUsageAccount[] | null;
}

export function buildReceipt(input: BuildReceiptInput): ReceiptT {
  // Cost uses the reported model; fall back to the requested id only for the
  // `model` field, never for pricing (an unknown reported model prices null).
  const model = input.reportedModel ?? input.requestedModel;
  const priceEntry: PriceEntry | null =
    input.reportedModel !== null
      ? (input.priceTable[input.reportedModel] ?? null)
      : null;

  const convention = conventionForHarness(input.harness);
  const accounting = anthropicAccountingFor(
    convention,
    input.reportedModel,
    input.accounting,
    input.tokens,
  );

  const toolAudit = input.toolAudit;

  const candidate = {
    harness: input.harness,
    harnessVersion: input.harnessVersion,
    model,
    exitStatus: input.exitStatus,
    wallMs: input.wallMs,
    tokens: input.tokens,
    apiEquivalentUsd: apiEquivalentUsd(
      input.tokens,
      priceEntry,
      convention,
      accounting,
    ),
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
