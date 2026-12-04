// Codex app-server launch config (pure).
//
// The runner launches Codex through a small isolated Node driver child, not by
// spawning the CLI directly. The driver:
//   1. spawns the ghost MCP server (serverCommand/args/env) and connects an MCP
//      client over stdio, asserts listTools == the seven examinee tools;
//   2. spawns `codex app-server` inside a bwrap mask (codex-isolation) with the
//      per-attempt model catalog and the hardening flags below;
//   3. drives initialize / thread.start / turn.start over JSON-RPC, forwarding
//      only the seven ghost_exam tool calls to the MCP client, failing closed on
//      anything else, and emitting a structured stream (its stdout) that the
//      runner captures as the Raw_Log and parseCodexLog reads back.
//
// Keeping the walltimer and raw-log capture unchanged: the runner spawns ONE
// child (the driver) exactly as it spawns any harness, under the same
// process-group kill. This module only builds the pure config the driver reads
// and the CLI argv the driver uses to spawn app-server. It spawns nothing and
// does no I/O.

import type { AttemptContext } from "./types.js";

/** The Codex harness name, as recorded in the Candidate identity. */
export const CODEX_HARNESS_NAME = "codex" as const;

/**
 * The reasoning effort pinned for the flagship and its fallback. The conductor's
 * local Codex 0.173.0 check confirmed `medium` is the correct value, applied via
 * `turn/start` `effort` (or, equivalently, `model_reasoning_effort` in the model
 * catalog). It is never a guessed default.
 */
export const CODEX_PINNED_REASONING_EFFORT = "medium" as const;

/**
 * The models pinned to {@link CODEX_PINNED_REASONING_EFFORT}: the flagship
 * `gpt-6.2-astra` and its fallback `gpt-6.2-sol`. Any model not in this set
 * keeps whatever reasoning effort its own bundled metadata carries.
 */
export const CODEX_FLAGSHIP_MODEL = "gpt-6.2-astra" as const;
export const CODEX_FALLBACK_MODEL = "gpt-6.2-sol" as const;
export const CODEX_PINNED_EFFORT_MODELS: readonly string[] = [
  CODEX_FLAGSHIP_MODEL,
  CODEX_FALLBACK_MODEL,
];

/**
 * A model whose own configured reasoning effort must be preserved, not pinned
 * (e.g. `gpt-6-luna` carries its own effort and is left unchanged).
 */
export const CODEX_PRESERVE_EFFORT_MODELS: readonly string[] = ["gpt-6-luna"];

/**
 * CLI config overrides (`-c key=value`) applied to every app-server launch, on
 * top of the per-attempt model catalog. Each disables a built-in tool surface
 * the conductor verified app-server would otherwise expose. The model catalog
 * handles tool_mode/search/apply_patch; these cover the feature-gated tools and
 * host-skill discovery.
 */
export const CODEX_CLI_FEATURE_OVERRIDES: readonly string[] = [
  'web_search="disabled"',
  "features.goals=false",
  "features.sleep_tool=false",
  "features.multi_agent=false",
  "tools.experimental_request_user_input.enabled=false",
  "features.skip_host_skill_discovery=true",
  "features.shell_tool=false",
  "features.unified_exec=false",
  "features.view_image=false",
  "features.computer_use=false",
  "features.apps=false",
  "features.plugins=false",
  "features.image_generation=false",
  "features.code_mode=false",
  "features.code_mode_host=false",
  "features.browser_use=false",
];

/**
 * Raw credential env vars never passed to the driver child. The Codex
 * subscription login lives under the CLI's HOME and is read by Codex itself;
 * the driver never relocates it and the runner never inspects it. Only raw
 * API keys are stripped so no key leaks into the child or a log.
 */
export const CODEX_RAW_CREDENTIAL_ENV_VARS: readonly string[] = [
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "CODEX_API_KEY",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
];

/**
 * The structured config the runner hands the driver child (as one JSON file in
 * the workspace, or inline). It carries everything the driver needs to run one
 * attempt and nothing a credential-shaped value could ride on.
 */
export interface CodexDriverConfig {
  readonly requestedModel: string;
  readonly examineePrompt: string;
  readonly workspaceDir: string;
  /** The ghost MCP server handshake: command, args, and per-attempt env. */
  readonly mcpServer: {
    readonly command: string;
    readonly args: readonly string[];
    readonly env: Readonly<Record<string, string>>;
  };
  /** Absolute path to the codex CLI binary (no PATH lookup). */
  readonly codexCliPath: string;
  /** Whether to pin `model_reasoning_effort=medium` (flagship/fallback only). */
  readonly fixReasoningEffort: boolean;
  /**
   * The reasoning effort to send on `turn/start`, or null to preserve the
   * model's own configured effort. For the flagship/fallback this is "medium".
   */
  readonly turnStartEffort: "medium" | null;
  /** CLI `-c` overrides to pass to app-server (feature hardening). */
  readonly cliFeatureOverrides: readonly string[];
}

/** Options for {@link buildCodexDriverConfig}. */
export interface BuildCodexDriverConfigOptions {
  /** Absolute path to the codex CLI binary. Defaults to "codex" (PATH). */
  readonly codexCliPath?: string;
}

/**
 * Decide whether the requested model takes the pinned `medium` reasoning
 * effort. The flagship (`gpt-6.2-astra`) and its fallback (`gpt-6.2-sol`) are
 * pinned; a model that carries its own configured effort (e.g. `gpt-6-luna`) is
 * left unchanged.
 */
export function fixReasoningEffortFor(requestedModel: string): boolean {
  if (CODEX_PRESERVE_EFFORT_MODELS.includes(requestedModel)) {
    return false;
  }
  return CODEX_PINNED_EFFORT_MODELS.includes(requestedModel);
}

/**
 * The reasoning effort to send on `turn/start` for the requested model, or
 * `null` when the model's own configured effort must be preserved. The driver
 * sends this on `turn/start` (point 5); it is the authoritative control and
 * mirrors the catalog `model_reasoning_effort` pin.
 */
export function turnStartEffortFor(requestedModel: string): "medium" | null {
  return fixReasoningEffortFor(requestedModel)
    ? CODEX_PINNED_REASONING_EFFORT
    : null;
}

/** Build the structured driver config from an AttemptContext (pure). */
export function buildCodexDriverConfig(
  ctx: AttemptContext,
  options: BuildCodexDriverConfigOptions = {},
): CodexDriverConfig {
  if (ctx.examineePrompt.length === 0) {
    throw new Error(
      "buildCodexDriverConfig requires the examinee prompt text; the turn must not start empty.",
    );
  }
  if (ctx.requestedModel.length === 0) {
    throw new Error(
      "buildCodexDriverConfig requires a model id.",
    );
  }
  return {
    requestedModel: ctx.requestedModel,
    examineePrompt: ctx.examineePrompt,
    workspaceDir: ctx.workspaceDir,
    mcpServer: {
      command: ctx.server.serverCommand,
      args: [...ctx.server.serverArgs],
      env: { ...ctx.server.env },
    },
    codexCliPath: options.codexCliPath ?? "codex",
    fixReasoningEffort: fixReasoningEffortFor(ctx.requestedModel),
    turnStartEffort: turnStartEffortFor(ctx.requestedModel),
    cliFeatureOverrides: [...CODEX_CLI_FEATURE_OVERRIDES],
  };
}

/**
 * Build the `codex app-server` CLI argv (the inner command bwrap runs). The
 * model catalog is passed by literal path with `-c model_catalog_json=<path>`;
 * the feature overrides harden the built-in tool surface. No modelProvider
 * override is emitted (the local-test provider is injected by the driver via a
 * separate override only in tests, never here).
 */
export function buildCodexAppServerArgs(
  modelCatalogPath: string,
  featureOverrides: readonly string[] = CODEX_CLI_FEATURE_OVERRIDES,
): string[] {
  if (modelCatalogPath.length === 0) {
    throw new Error(
      "buildCodexAppServerArgs requires the model-catalog file path.",
    );
  }
  const args: string[] = ["app-server"];
  args.push("-c", `model_catalog_json=${modelCatalogPath}`);
  for (const override of featureOverrides) {
    args.push("-c", override);
  }
  return args;
}

/** Derive the driver child env from a base env with raw credential vars removed. */
export function stripCodexCredentials(
  baseEnv: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const drop = new Set<string>(CODEX_RAW_CREDENTIAL_ENV_VARS);
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value === undefined || drop.has(key)) {
      continue;
    }
    out[key] = value;
  }
  return out;
}
