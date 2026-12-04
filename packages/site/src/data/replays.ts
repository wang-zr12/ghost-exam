// The site's data loaders for the Hall featured Verdict and the Replay screen
// (R6.1, R12.2). These fetch the generated JSON under `public/data/` (written
// only by the build script, which Conductor owns) and validate every file at
// runtime, so a corrupt or truncated file is caught and surfaced as an error,
// never rendered as a real result.
//
// Two files are read:
//   - `data/replays.json`: the small index loaded on first paint. It lists the
//     replayable runs, the computed featured-run reference, the public task
//     views and the exam version.
//   - `data/<candidate>/<taskId>/<runId>.json`: one lazy-loaded per-run file,
//     fetched only when a run is requested.
//
// The index shape is the contract the build script writes and this site reads;
// it is validated with a small zod schema built from the contracts `Trace` and
// `Receipt` schemas (no new shared type is declared here).

import { z } from "zod";
import { Trace, Receipt, TaskApp } from "@ghost-exam/contracts";
import type { SiteRunRef, SiteTaskView, LedgerPresentation } from "./types.js";

// A reference to one run (candidate / task / run id), the same key the per-run
// files use.
const SiteRunRefSchema = z.object({
  candidate: z.string(),
  taskId: z.string(),
  runId: z.string(),
});

// The public task view: only already-public fields (never grader params,
// reference solutions, check evidence or expected answers).
const SiteTaskViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  app: TaskApp,
  memo: z.string(),
  rules: z.array(z.string()),
  referenceActionCount: z.number(),
  humanParSeconds: z.number().nullable(),
  diskSha256: z.string().nullable(),
  frozen: z.boolean(),
}) satisfies z.ZodType<SiteTaskView>;

// `data/replays.json`: the index the Hall and the Replay default route read.
export const ReplaysIndexSchema = z.object({
  runs: z.array(SiteRunRefSchema),
  featured: SiteRunRefSchema.nullable(),
  tasks: z.array(SiteTaskViewSchema),
  examVersion: z.string(),
});
export type ReplaysIndex = z.infer<typeof ReplaysIndexSchema>;

// The cooked ledger presentation projection carried in a per-run file.
const LedgerPresentationSchema = z.object({
  scopeFiles: z.array(z.string()).optional(),
  expected: z.array(
    z.object({
      name: z.string(),
      qty: z.union([z.number(), z.string()]).nullable(),
      price: z.union([z.number(), z.string()]).nullable(),
    }),
  ),
  scopeItems: z.array(z.string()),
  scoped: z.boolean(),
}) satisfies z.ZodType<LedgerPresentation>;

// `data/<candidate>/<taskId>/<runId>.json`: one per-run file. It carries the
// whole validated contracts `Trace`, the receipt facts (or null), the task
// title, the exam version, the cooked ledger presentation, attempt k of n, the
// pilot flag, and the action cap (`maxActions`) the Verdict signature needs.
export const RunFileSchema = z.object({
  ref: SiteRunRefSchema,
  trace: Trace,
  receipt: Receipt.nullable(),
  taskTitle: z.string(),
  examVersion: z.string(),
  presentation: LedgerPresentationSchema,
  attempt: z.number().nullable(),
  attemptsTotal: z.number().nullable(),
  pilot: z.boolean(),
  maxActions: z.number().nullable(),
});
export type RunFile = z.infer<typeof RunFileSchema>;

// Join `BASE_URL` (always trailing-slashed by Vite) with a data path.
function dataUrl(path: string): string {
  const base = import.meta.env.BASE_URL;
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return `${prefix}data/${path}`;
}

// Fetch and validate JSON at a data path, throwing an actionable error on a
// network failure or a schema mismatch so the route shows an error state rather
// than a fabricated one.
async function fetchJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(dataUrl(path));
  } catch (cause) {
    throw new Error(`Could not load ${path}.`, { cause });
  }
  if (!res.ok) {
    throw new Error(`Could not load ${path} (HTTP ${res.status}).`);
  }
  const json: unknown = await res.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`Malformed data file ${path}: ${parsed.error.message}`);
  }
  return parsed.data;
}

// Load the Replay/Hall index.
export function loadReplaysIndex(): Promise<ReplaysIndex> {
  return fetchJson("replays.json", ReplaysIndexSchema);
}

// Load one per-run file by its reference.
export function loadRunFile(ref: SiteRunRef): Promise<RunFile> {
  return fetchJson(
    `${ref.candidate}/${ref.taskId}/${ref.runId}.json`,
    RunFileSchema,
  );
}

// Find the run reference whose run id matches, from the index's run list (plus
// the featured run). Returns null when the id is unknown.
export function findRunRef(
  index: ReplaysIndex,
  runId: string,
): SiteRunRef | null {
  if (index.featured && index.featured.runId === runId) return index.featured;
  return index.runs.find((r) => r.runId === runId) ?? null;
}
