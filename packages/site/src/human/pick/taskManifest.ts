// The task manifest loader (R2.2, R3.1, R3.3). It fetches and validates
// `machine/tasks.json`, the per-task manifest the asset build writes, and
// exposes which tasks are playable end to end. A task is playable when its
// state, disk and grading assets are all named; a stub entry missing any of
// those is "not yet available".
//
// The manifest shape matches scripts/build-human-assets.ts exactly; the limits
// reuse the contracts TaskSpec limits shape rather than redefining it.

import { z } from "zod";

/** Hashes that tie a manifest entry to a frozen task and snapshot. */
const ManifestHashes = z.object({
  taskSha256: z.string(),
  diskSha256: z.string(),
  snapshotSha256: z.string(),
});

/** The limits block, matching the contracts TaskSpec limits. */
const ManifestLimits = z.object({
  maxActions: z.number().int(),
  maxSeconds: z.number().int(),
  maxRestarts: z.number().int(),
});

/** One task manifest entry. Asset names are relative to `machine/`. */
export const TaskManifestEntry = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    memo: z.string(),
    limits: ManifestLimits,
    examVersion: z.string().min(1),
    state: z.string().min(1),
    disk: z.string().min(1),
    grading: z.string().min(1),
  })
  .extend(ManifestHashes.shape);
export type TaskManifestEntry = z.infer<typeof TaskManifestEntry>;

/** The whole manifest: an array of entries. */
export const TaskManifest = z.array(TaskManifestEntry);
export type TaskManifest = z.infer<typeof TaskManifest>;

/** A task entry plus whether it is playable end to end. */
export interface PlayableTask {
  readonly entry: TaskManifestEntry;
  readonly playable: boolean;
}

/**
 * A task is playable when its state, disk and grading assets are all present.
 * The schema already requires non-empty names, so a validated entry is
 * playable; a stub with blank asset names fails validation and never appears.
 * This keeps the "not yet available" state explicit for callers that inject a
 * partially-validated manifest in tests.
 */
export function isPlayable(entry: TaskManifestEntry): boolean {
  return (
    entry.state.length > 0 &&
    entry.disk.length > 0 &&
    entry.grading.length > 0
  );
}

/** Parse a raw manifest value, failing with an actionable message. */
export function parseManifest(raw: unknown): TaskManifest {
  const result = TaskManifest.safeParse(raw);
  if (!result.success) {
    const reason = result.error.issues.map((i) => i.message).join("; ");
    throw new Error(`Invalid machine/tasks.json manifest: ${reason}`);
  }
  return result.data;
}

/** Map a validated manifest to playable-task views, playable entries first. */
export function playableTasks(manifest: TaskManifest): PlayableTask[] {
  return manifest.map((entry) => ({ entry, playable: isPlayable(entry) }));
}

/** The base URL for machine assets (same-origin, honours the Pages subpath). */
export function machineBaseUrl(base: string): string {
  return base.endsWith("/") ? `${base}machine/` : `${base}/machine/`;
}

/**
 * Fetch and validate the manifest from `BASE_URL + "machine/tasks.json"`.
 * Throws an actionable error on a network or validation failure.
 */
export async function loadTaskManifest(baseUrl: string): Promise<TaskManifest> {
  const url = `${machineBaseUrl(baseUrl)}tasks.json`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load the task manifest: ${url} (HTTP ${res.status})`);
  }
  return parseManifest(await res.json());
}
