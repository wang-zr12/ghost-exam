// Loader for the scorecard's published candidate stats (R11.2, R11.3). It
// fetches and validates only the two fields the scorecard reads from the
// committed `index.json`: the candidate set and the per-candidate-per-task
// `stats`. The Hall's `loadIndex` validates the full index for its own views;
// the scorecard needs only these two slices, so it reads them through a small
// tolerant schema that ignores the rest of the file. No number is recomputed
// here: the values are passed straight through from the dataset.

import { z } from "zod";
import type { ScorecardIndex } from "./scorecard.js";

const CandidateTaskStatSchema = z.object({
  candidate: z.string(),
  taskId: z.string(),
  counted: z.number().nullable(),
  meanScore: z.number().nullable(),
  medianSeconds: z.number().nullable(),
  medianSteps: z.number().nullable(),
});

// Tolerant: the real file carries many more fields per entry; we read only the
// ones the scorecard shows and ignore the rest.
const ScorecardIndexSchema = z.object({
  candidates: z.array(z.object({ candidate: z.string() })),
  stats: z.array(CandidateTaskStatSchema),
}) satisfies z.ZodType<ScorecardIndex>;

function dataUrl(base: string): string {
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return `${prefix}data/index.json`;
}

// Fetch and validate the scorecard slices of the index. Throws an actionable
// error on a network or schema failure so the caller can fall back to the
// visitor's own result rather than render a fabricated candidate row.
export async function loadScorecardIndex(base: string): Promise<ScorecardIndex> {
  let res: Response;
  try {
    res = await fetch(dataUrl(base));
  } catch (cause) {
    throw new Error("Could not load index.json for the scorecard.", { cause });
  }
  if (!res.ok) {
    throw new Error(`Could not load index.json (HTTP ${res.status}).`);
  }
  const json: unknown = await res.json();
  const parsed = ScorecardIndexSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Malformed data file index.json: ${parsed.error.message}`);
  }
  return parsed.data;
}
