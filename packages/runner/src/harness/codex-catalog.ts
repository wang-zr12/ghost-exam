// Codex model-catalog transform (pure).
//
// The approved Codex launch runs the subscription CLI through `codex app-server`
// (a stdin/stdout JSON-RPC transport), not `codex exec`. The conductor found
// that `codex exec` on 0.173.0 advertises extra built-in tools that we cannot
// enumerate from the command line. The app-server path lets us hand Codex a
// custom model catalog and a strict dynamic-tool namespace, so the model is
// offered the ghost-exam tools alone.
//
// This module is a pure transform. It takes the bundled model metadata Codex
// prints for a model (`codex debug models --bundled`, read by the driver child,
// never by this module) and copies that entry into a temporary catalog,
// preserving slug / instructions / reasoning / every other field, and changing
// only the tool-isolation fields below. It spawns nothing and does no I/O; the
// driver child reads `codex debug models --bundled` and calls in here.
//
// The overrides are exactly the set the conductor verified removes the extra
// built-in tool surface:
//   tool_mode                  = "direct"   (no built-in tool router)
//   experimental_supported_tools = []       (no experimental built-ins)
//   supports_search_tool       = false
//   multi_agent_version        = null
//   apply_patch_tool_type      = null       (no patch/file-edit tool)
//   node_repl_disabled         = true
//
// Reasoning effort: `medium` is set only for the specified flagship model; a
// model that carries its own configured effort (e.g. gpt-6-luna) keeps it. The
// caller passes `fixReasoningEffort` to say which case applies.

/** A bundled Codex model entry, as printed by `codex debug models --bundled`. */
export type BundledModelEntry = Record<string, unknown>;

/** Options for {@link buildModelCatalog}. */
export interface BuildModelCatalogOptions {
  /**
   * Whether to pin `model_reasoning_effort = "medium"`. True only for the
   * specified flagship model; false for a model with its own configured effort,
   * whose value is then left exactly as the bundled entry has it.
   */
  readonly fixReasoningEffort: boolean;
}

/** The tool-isolation field overrides applied to every catalog entry. */
export const CODEX_CATALOG_TOOL_OVERRIDES = {
  tool_mode: "direct",
  experimental_supported_tools: [] as readonly string[],
  supports_search_tool: false,
  multi_agent_version: null,
  apply_patch_tool_type: null,
  node_repl_disabled: true,
} as const;

/**
 * Build the temporary model-catalog **file object** app-server loads via
 * `-c model_catalog_json=<path>`. The conductor's local `codex debug models
 * --bundled` returns `{ models: [...] }`, and app-server expects the catalog in
 * the same shape: `{ models: [ <the one transformed entry> ] }`. It is NOT an
 * object keyed by the requested model id (point 2) — that shape is rejected.
 *
 * The single entry is the requested model's bundled entry, transformed by
 * {@link buildModelCatalogEntry}. Returns a fresh object; the input is not
 * mutated (pure).
 */
export function buildModelCatalogFile(
  requestedModel: string,
  bundled: BundledModelEntry,
  options: BuildModelCatalogOptions,
): { models: Record<string, unknown>[] } {
  const entry = buildModelCatalogEntry(requestedModel, bundled, options);
  return { models: [entry] };
}

/**
 * Transform one bundled model entry for the catalog. Copies the bundled entry
 * verbatim, then applies the fixed tool-isolation overrides and, when asked, the
 * reasoning-effort pin. Returns a fresh object; the input is not mutated (pure).
 *
 * The caller selects the requested model's entry from
 * `codex debug models --bundled` (which returns `{ models: [...] }`) and passes
 * it here; {@link buildModelCatalogFile} wraps the result back into
 * `{ models: [entry] }` for the catalog file.
 */
export function buildModelCatalogEntry(
  requestedModel: string,
  bundled: BundledModelEntry,
  options: BuildModelCatalogOptions,
): Record<string, unknown> {
  if (requestedModel.length === 0) {
    throw new Error(
      "buildModelCatalogEntry requires a non-empty model id to select and transform the bundled entry.",
    );
  }
  if (bundled === null || typeof bundled !== "object" || Array.isArray(bundled)) {
    throw new Error(
      `buildModelCatalogEntry requires the bundled metadata object for "${requestedModel}" ` +
        "(from `codex debug models --bundled`); none was supplied.",
    );
  }

  // Deep-ish copy: the bundled entry is JSON-shaped, so a structured clone of
  // its JSON round-trip preserves nested slug/instructions/reasoning fields
  // without aliasing the caller's object.
  const copy: Record<string, unknown> = structuredCloneJson(bundled);

  // Apply only the tool-isolation overrides. Every other field (slug,
  // instructions, reasoning, context window, pricing hints, …) is left as the
  // bundled entry had it.
  copy.tool_mode = CODEX_CATALOG_TOOL_OVERRIDES.tool_mode;
  copy.experimental_supported_tools = [
    ...CODEX_CATALOG_TOOL_OVERRIDES.experimental_supported_tools,
  ];
  copy.supports_search_tool = CODEX_CATALOG_TOOL_OVERRIDES.supports_search_tool;
  copy.multi_agent_version = CODEX_CATALOG_TOOL_OVERRIDES.multi_agent_version;
  copy.apply_patch_tool_type = CODEX_CATALOG_TOOL_OVERRIDES.apply_patch_tool_type;
  copy.node_repl_disabled = CODEX_CATALOG_TOOL_OVERRIDES.node_repl_disabled;

  if (options.fixReasoningEffort) {
    // Pin medium for the flagship and its fallback (see codex-launch).
    copy.model_reasoning_effort = "medium";
  }
  // Otherwise leave model_reasoning_effort exactly as bundled (e.g. gpt-6-luna's
  // configured effort), neither adding nor removing it.

  return copy;
}

/**
 * Backward-compatible alias for {@link buildModelCatalogEntry}. Preserved so the
 * existing offline catalog unit test (owned by another worker) keeps compiling.
 * Prefer {@link buildModelCatalogFile}, which emits the `{ models: [...] }`
 * shape app-server actually loads.
 */
export const buildModelCatalog = buildModelCatalogEntry;

/**
 * Select the bundled entry for `requestedModel` from the parsed output of
 * `codex debug models --bundled`. The output is accepted as either a JSON array
 * of entries or an object keyed by slug/model id; the entry is matched by its
 * `slug` or `model` field, or the object key. Throws with an actionable message
 * when the model is not present, so the driver fails closed rather than
 * fabricating a catalog.
 */
export function selectBundledModel(
  requestedModel: string,
  parsedBundled: unknown,
): BundledModelEntry {
  if (Array.isArray(parsedBundled)) {
    for (const entry of parsedBundled) {
      if (entryMatches(entry, requestedModel)) {
        return entry as BundledModelEntry;
      }
    }
  } else if (parsedBundled !== null && typeof parsedBundled === "object") {
    const record = parsedBundled as Record<string, unknown>;
    // Some builds nest the list under `models`.
    const list = record.models;
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (entryMatches(entry, requestedModel)) {
          return entry as BundledModelEntry;
        }
      }
    }
    // Keyed object: the requested model is a top-level key.
    const direct = record[requestedModel];
    if (direct !== null && typeof direct === "object" && !Array.isArray(direct)) {
      return direct as BundledModelEntry;
    }
  }
  throw new Error(
    `codex debug models --bundled does not list "${requestedModel}"; ` +
      "cannot build a model catalog for a model Codex does not bundle. " +
      "Check the model id against `codex debug models --bundled`.",
  );
}

function entryMatches(entry: unknown, requestedModel: string): boolean {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return false;
  }
  const record = entry as Record<string, unknown>;
  return record.slug === requestedModel || record.model === requestedModel;
}

/** Clone a JSON-shaped value by round-trip, so the caller's object is untouched. */
function structuredCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
