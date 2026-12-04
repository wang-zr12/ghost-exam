// @vitest-environment node
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { IndexSchema } from "./loadIndex.js";

// The generated index.json is written by scripts/build-site-data.ts from the
// committed runs. It is a generated artifact (gitignored), so this test runs
// only when it is present (after `npm run prepare:data`). When present, it must
// validate against the same schema the Hall loader uses at runtime, so a build
// that drifts from the site's contract fails here rather than in the browser.

const here = dirname(fileURLToPath(import.meta.url));
const indexPath = resolve(here, "..", "..", "public", "data", "index.json");

describe("generated index.json contract", () => {
  it.runIf(existsSync(indexPath))(
    "R6.1 the built index.json validates against the Hall loader schema",
    () => {
      const json: unknown = JSON.parse(readFileSync(indexPath, "utf8"));
      const parsed = IndexSchema.safeParse(json);
      expect(parsed.success, parsed.success ? "" : parsed.error?.message).toBe(true);
      if (parsed.success) {
        // runLinks keys are candidate labels; each points at a real run ref.
        for (const [label, ref] of Object.entries(parsed.data.runLinks)) {
          expect(label.length).toBeGreaterThan(0);
          expect(ref.runId.length).toBeGreaterThan(0);
        }
      }
    },
  );

  it("the schema rejects a missing headlineCounts field", () => {
    const bad = { examVersion: "v1.0" };
    expect(IndexSchema.safeParse(bad).success).toBe(false);
  });
});
