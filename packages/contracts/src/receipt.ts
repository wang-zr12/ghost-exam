import { z } from "zod";

// Harness-reported token usage (R9.3). Each field is a number or `null`: a
// harness that does not report a given count writes `null` rather than a
// guessed zero, so the site can show "not reported" instead of a fake 0.
export const ReceiptTokens = z.object({
  inputTokens: z.number().nullable(),
  cachedInputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
  reasoningTokens: z.number().nullable(),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type ReceiptTokens = z.infer<typeof ReceiptTokens>;

// The tool-isolation audit (R9.6). `nonGhostExamCalls` is the count of
// non-ghost-exam tool calls found in the harness log. `audited` distinguishes a
// verified-clean audit (ran, count 0) from an unknown audit (the harness log
// was not inspected or could not be parsed): an un-audited receipt reports
// `audited: false`. Absence of audit evidence is not evidence of a clean run,
// so the disqualification rule (R9.7) fails closed and treats an un-audited
// receipt as disqualified. A measured zero (`audited: true`, count 0) is the
// only clean state; it is never collapsed together with "unknown".
export const ToolAudit = z.object({
  audited: z.boolean(),
  nonGhostExamCalls: z.number().int().min(0),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type ToolAudit = z.infer<typeof ToolAudit>;

// The process exit status (R9.2): either a documented status word or the raw
// numeric exit code the harness process returned.
export const ExitStatus = z.union([
  z.enum(["ok", "error", "timeout", "killed"]),
  z.number().int(),
]);

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type ExitStatus = z.infer<typeof ExitStatus>;

// Receipt (R9): the runner writes one per attempt next to its trace as
// `<runId>.receipt.json`, recording harness-reported execution facts, token
// usage, API-equivalent cost, and the tool-isolation audit. It is never written
// by the examinee or the MCP server.
export const Receipt = z.object({
  // Harness-reported identity (R9.1): exact strings as the harness reported
  // them, not normalized.
  harness: z.string(),
  harnessVersion: z.string(),
  model: z.string(),
  // Execution facts (R9.2).
  exitStatus: ExitStatus,
  wallMs: z.number(),
  // Token usage (R9.3).
  tokens: ReceiptTokens,
  // API-equivalent cost computed by the runner from the PriceTable (R9.4),
  // `null` when the model has no price in the table.
  apiEquivalentUsd: z.number().nullable(),
  // Credits consumed, for Kiro runs where the figure is available (R9.5).
  credits: z.number().nullable().optional(),
  // Tool-isolation audit (R9.6).
  toolAudit: ToolAudit,
  // The disqualification flag (R9.7). The runner sets it true whenever the
  // attempt is disqualified. `isDisqualified` is the single definition of that
  // rule; the stored flag records the runner's decision, and a receipt the
  // runner already marked disqualified stays disqualified regardless of its
  // audit fields.
  disqualified: z.boolean(),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type Receipt = z.infer<typeof Receipt>;

// The one definition of the disqualification rule (R9.7). An attempt is
// disqualified when any of these holds, so the rule fails closed on missing
// evidence:
//   - the audit found at least one non-ghost-exam tool call
//     (`toolAudit.nonGhostExamCalls > 0`);
//   - the audit did not run or could not be parsed (`toolAudit.audited` is
//     false), because absence of audit evidence is not evidence of a clean run
//     and "not reported" is never collapsed to a passing audit;
//   - the runner already recorded the attempt as disqualified
//     (`disqualified: true`).
// Only a measured clean audit (`audited: true`, count 0) with the stored flag
// unset is not disqualified.
export function isDisqualified(receipt: Receipt): boolean {
  return (
    receipt.disqualified ||
    !receipt.toolAudit.audited ||
    receipt.toolAudit.nonGhostExamCalls > 0
  );
}
