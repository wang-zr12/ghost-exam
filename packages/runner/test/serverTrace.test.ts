import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  sanitizeCandidateLabel,
  serverCandidateDir,
  serverTracePaths,
} from "../src/attempt/serverTrace.js";

// The runner must locate the Trace the MCP server wrote, so its candidate-label
// sanitization has to match the server trace-writer's `candidateSegment`
// byte-for-byte: toLowerCase, then collapse every run of non-[a-z0-9] to a
// single "-", then trim edge hyphens, with a "candidate" fallback. These are
// golden cases: the previous rule kept dots, underscores and upper case, which
// put the Receipt beside a Trace path that never existed (a real
// `gpt-6.2-astra` run wrote its Trace under `codex-gpt-6-2-astra-pilot` while
// the Receipt landed under `codex-gpt-6.2-astra-pilot`).
describe("sanitizeCandidateLabel — matches the MCP candidateSegment (R6.7/R12.1)", () => {
  // [input, expected segment]
  const cases: ReadonlyArray<readonly [string, string]> = [
    // Same-case plain label: already a valid segment.
    ["codex", "codex"],
    // Upper case is folded to lower case.
    ["Codex", "codex"],
    ["GPT-6-LUNA", "gpt-6-luna"],
    ["CoDeX-GPT", "codex-gpt"],
    // Periods collapse to a single hyphen (the integration bug).
    ["gpt-6.2-astra", "gpt-6-2-astra"],
    ["codex/gpt-6.2-astra/pilot", "codex-gpt-6-2-astra-pilot"],
    ["codex/gpt-6.2-sol/pilot", "codex-gpt-6-2-sol-pilot"],
    // Underscores collapse too.
    ["codex_gpt_6_luna", "codex-gpt-6-luna"],
    ["a_b.c-d", "a-b-c-d"],
    // A whole run of mixed punctuation collapses to one hyphen.
    ["a...___---b", "a-b"],
    ["foo!!!@@@###bar", "foo-bar"],
    ["a  b\tc\nd", "a-b-c-d"],
    // Edge hyphens (and edge punctuation that becomes a hyphen) are trimmed.
    ["-codex-", "codex"],
    [".codex.", "codex"],
    ["__codex__", "codex"],
    ["   codex   ", "codex"],
    // Slash separators in a harness/model label.
    ["stub/stub-model", "stub-stub-model"],
    ["claude-code/claude-sonnet-4.5", "claude-code-claude-sonnet-4-5"],
    // Empty / punctuation-only labels fall back to "candidate".
    ["", "candidate"],
    ["   ", "candidate"],
    ["...", "candidate"],
    ["---", "candidate"],
    ["!@#$%^&*()", "candidate"],
  ];

  for (const [input, expected] of cases) {
    it(`R6.7 "${input}" -> "${expected}"`, () => {
      expect(sanitizeCandidateLabel(input)).toBe(expected);
    });
  }

  it("R6.7 produces the exact segment used in a per-attempt path", () => {
    const dir = serverCandidateDir(
      path.join("/runs", "pilot"),
      "codex/gpt-6.2-astra/pilot",
      "t1",
    );
    expect(dir).toBe(
      path.join("/runs", "pilot", "codex-gpt-6-2-astra-pilot", "t1"),
    );
  });

  it("R6.7 the Trace and sibling Receipt share the sanitized directory", () => {
    const paths = serverTracePaths({
      runsRoot: path.join("/runs", "pilot"),
      candidateLabel: "codex/gpt-6.2-astra/pilot",
      taskId: "t1",
      runId: "run-20991031-234700-abc123de",
    });
    const dir = path.join(
      "/runs",
      "pilot",
      "codex-gpt-6-2-astra-pilot",
      "t1",
    );
    expect(paths.dir).toBe(dir);
    expect(paths.tracePath).toBe(
      path.join(dir, "run-20991031-234700-abc123de.jsonl"),
    );
    expect(paths.receiptPath).toBe(
      path.join(dir, "run-20991031-234700-abc123de.receipt.json"),
    );
  });

  it("R6.7 the segment contains only [a-z0-9-] and no edge hyphen", () => {
    for (const [input] of cases) {
      const seg = sanitizeCandidateLabel(input);
      expect(seg).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });
});
