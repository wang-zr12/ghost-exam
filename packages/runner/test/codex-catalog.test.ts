import { describe, expect, it } from "vitest";

import {
  buildModelCatalog,
  selectBundledModel,
  CODEX_CATALOG_TOOL_OVERRIDES,
} from "../src/harness/codex-catalog.js";

/** A synthetic bundled model entry, shaped like `codex debug models --bundled`. */
const flagshipEntry = {
  slug: "gpt-5-codex",
  instructions: "You are Codex.",
  reasoning: { effort: "high", summaries: true },
  context_window: 272000,
  tool_mode: "router",
  experimental_supported_tools: ["shell", "apply_patch"],
  supports_search_tool: true,
  multi_agent_version: "v2",
  apply_patch_tool_type: "freeform",
  node_repl_disabled: false,
  model_reasoning_effort: "high",
};

const lunaEntry = {
  slug: "gpt-6-luna",
  instructions: "Luna instructions.",
  reasoning: { effort: "low" },
  model_reasoning_effort: "low",
  tool_mode: "router",
  experimental_supported_tools: ["shell"],
  supports_search_tool: true,
  multi_agent_version: "v1",
  apply_patch_tool_type: "freeform",
  node_repl_disabled: false,
};

describe("buildModelCatalog", () => {
  it("R4.2 preserves slug/instructions/reasoning/all other fields", () => {
    const out = buildModelCatalog("gpt-5-codex", flagshipEntry, {
      fixReasoningEffort: true,
    });
    expect(out.slug).toBe("gpt-5-codex");
    expect(out.instructions).toBe("You are Codex.");
    expect(out.reasoning).toEqual({ effort: "high", summaries: true });
    expect(out.context_window).toBe(272000);
  });

  it("R4.2 changes only the tool-isolation fields", () => {
    const out = buildModelCatalog("gpt-5-codex", flagshipEntry, {
      fixReasoningEffort: true,
    });
    expect(out.tool_mode).toBe(CODEX_CATALOG_TOOL_OVERRIDES.tool_mode);
    expect(out.tool_mode).toBe("direct");
    expect(out.experimental_supported_tools).toEqual([]);
    expect(out.supports_search_tool).toBe(false);
    expect(out.multi_agent_version).toBeNull();
    expect(out.apply_patch_tool_type).toBeNull();
    expect(out.node_repl_disabled).toBe(true);
  });

  it("R4.2 pins medium reasoning effort for the flagship", () => {
    const out = buildModelCatalog("gpt-5-codex", flagshipEntry, {
      fixReasoningEffort: true,
    });
    expect(out.model_reasoning_effort).toBe("medium");
  });

  it("R4.2 preserves a configured effort when not pinning (gpt-6-luna)", () => {
    const out = buildModelCatalog("gpt-6-luna", lunaEntry, {
      fixReasoningEffort: false,
    });
    expect(out.model_reasoning_effort).toBe("low");
    // Tool isolation still applies.
    expect(out.tool_mode).toBe("direct");
    expect(out.supports_search_tool).toBe(false);
  });

  it("R4.2 does not mutate the caller's bundled entry", () => {
    const before = JSON.parse(JSON.stringify(flagshipEntry));
    buildModelCatalog("gpt-5-codex", flagshipEntry, { fixReasoningEffort: true });
    expect(flagshipEntry).toEqual(before);
  });

  it("R4.2 rejects an empty model id or a non-object entry", () => {
    expect(() =>
      buildModelCatalog("", flagshipEntry, { fixReasoningEffort: true }),
    ).toThrow(/model id/i);
    expect(() =>
      // @ts-expect-error intentional bad input
      buildModelCatalog("gpt-5-codex", null, { fixReasoningEffort: true }),
    ).toThrow(/bundled metadata/i);
  });
});

describe("selectBundledModel", () => {
  it("R4.2 selects by slug from an array", () => {
    const entry = selectBundledModel("gpt-5-codex", [lunaEntry, flagshipEntry]);
    expect(entry.slug).toBe("gpt-5-codex");
  });

  it("R4.2 selects from a `models` list", () => {
    const entry = selectBundledModel("gpt-6-luna", {
      models: [flagshipEntry, lunaEntry],
    });
    expect(entry.slug).toBe("gpt-6-luna");
  });

  it("R4.2 selects from a keyed object", () => {
    const entry = selectBundledModel("gpt-5-codex", {
      "gpt-5-codex": flagshipEntry,
    });
    expect(entry.slug).toBe("gpt-5-codex");
  });

  it("R4.2 fails closed when the model is not bundled", () => {
    expect(() => selectBundledModel("gpt-9-ghost", [flagshipEntry])).toThrow(
      /does not list "gpt-9-ghost"/,
    );
  });
});
