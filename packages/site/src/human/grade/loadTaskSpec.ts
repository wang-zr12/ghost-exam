// Fetch and validate the per-task grading spec (`machine/<task>/grade.json`).
// The asset build ships the full TaskSpec with the reference solution stripped
// to [] and the disk fixture emptied, so no keystrokes or expected answers leak
// to the client (R16.1). The browser validates it against the contracts
// TaskSpec and derives the public ledger presentation for the Verdict column.

import { TaskSpec } from "@ghost-exam/contracts";
import type { LedgerPresentation, TaskSpec as TaskSpecType } from "../../data/types.js";
import { toLedgerPresentation } from "../../verdict/ledgerRows.js";

export interface LoadedTaskSpec {
  task: TaskSpecType;
  presentation: LedgerPresentation;
}

/** Fetch `BASE_URL + "machine/<task>/grade.json"` and validate it. */
export async function loadGradingSpec(
  machineBase: string,
  gradingAsset: string,
): Promise<LoadedTaskSpec> {
  const url = `${machineBase}${gradingAsset}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load the grading spec: ${url} (HTTP ${res.status})`);
  }
  const parsed = TaskSpec.safeParse(await res.json());
  if (!parsed.success) {
    const reason = parsed.error.issues.map((i) => i.message).join("; ");
    throw new Error(`Invalid grading spec ${gradingAsset}: ${reason}`);
  }
  const task = parsed.data;
  return { task, presentation: toLedgerPresentation(task) };
}
