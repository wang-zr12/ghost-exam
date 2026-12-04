// The `index` loader and subcommand (R13.1, R9.3, R12.5, R13.7, R13.9).
//
// These exercise the committed-evidence filter and the receipt-only handling
// against an injected CommittedReader, so no real git repo or runs/ tree is
// needed. The reader stands in for `git ls-files` + `git show HEAD:<path>`.

import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { loadAttempts, type CommittedReader } from "../src/index/load.js";
import { runIndex } from "../src/commands/index.js";
import type { IndexFile } from "../src/index/types.js";
import { buildAttempt } from "./helpers/attempts.js";

// Build a committed-evidence fixture that mirrors the real t1 dataset: a set of
// candidate directories of honest T1 passes, three receipt-only Kiro infra
// receipts, and a runs/pilot/ subtree that must be excluded entirely. Optional
// extra files let a test add an invalid or unpaired attempt.
interface FixtureOptions {
  extra?: Record<string, string>;
}

function buildCommittedFixture(opts: FixtureOptions = {}): {
  reader: CommittedReader;
  files: Map<string, string>;
} {
  const files = new Map<string, string>();

  const encodeTraceAndReceipt = (
    dir: string,
    runId: string,
    candidateLabel: string,
    harness: "claude-code" | "codex" | "kiro",
    model: string,
  ) => {
    const { trace, receipt } = buildAttempt({
      candidateLabel,
      harness,
      model,
      taskId: "t1",
      outcome: "pass",
      claimedComplete: true,
      runId,
    });
    const lines = [
      JSON.stringify(trace.header),
      ...trace.steps.map((s) => JSON.stringify(s)),
      JSON.stringify(trace.end),
    ].join("\n");
    files.set(`${dir}/${runId}.jsonl`, lines + "\n");
    files.set(`${dir}/${runId}.receipt.json`, JSON.stringify(receipt, null, 2));
  };

  // 18 honest passes across six candidate directories (3 each), matching the
  // real committed shape.
  const candidates: Array<
    [string, string, "claude-code" | "codex" | "kiro", string]
  > = [
    ["runs/claude-code-haiku/t1", "claude-code/haiku", "claude-code", "haiku"],
    ["runs/claude-code-opus/t1", "claude-code/opus", "claude-code", "opus"],
    ["runs/claude-code-sonnet/t1", "claude-code/sonnet", "claude-code", "sonnet"],
    ["runs/codex-gpt-6-2-astra/t1", "codex/gpt-6-2-astra", "codex", "gpt-6-2-astra"],
    ["runs/codex-gpt-6-luna/t1", "codex/gpt-6-luna", "codex", "gpt-6-luna"],
    ["runs/kiro-auto/t1", "kiro/auto", "kiro", "auto"],
  ];
  for (const [dir, label, harness, model] of candidates) {
    for (let i = 0; i < 3; i++) {
      encodeTraceAndReceipt(dir, `run-ok-${model}-${i}`, label, harness, model);
    }
  }

  // Three receipt-only Kiro pre-action infra errors (no paired trace).
  for (let i = 0; i < 3; i++) {
    const { receipt } = buildAttempt({
      candidateLabel: "kiro/auto",
      harness: "kiro",
      model: "auto",
    });
    const infraReceipt = { ...receipt, exitStatus: 4, apiEquivalentUsd: null };
    files.set(
      `runs/kiro-auto/t1/run-infra-${i}.receipt.json`,
      JSON.stringify(infraReceipt, null, 2),
    );
  }

  // A pilot subtree that must never count (R9.3): a full valid pair.
  encodeTraceAndReceipt(
    "runs/pilot/codex-gpt-6-luna-pilot/t1",
    "run-pilot-0",
    "codex/gpt-6-luna",
    "codex",
    "gpt-6-luna",
  );

  for (const [p, text] of Object.entries(opts.extra ?? {})) {
    files.set(p, text);
  }

  const reader: CommittedReader = {
    list: () => [...files.keys()],
    read: (p) => files.get(p) ?? null,
  };
  return { reader, files };
}

describe("index loader (R13.1, R9.3, R12.5)", () => {
  it("R13.1 loads committed pairs and R9.3 excludes the pilot subtree", () => {
    const { reader } = buildCommittedFixture();
    const result = loadAttempts({ repoRoot: "/unused", reader });

    // 18 paired honest passes, no pilot attempt.
    expect(result.attempts).toHaveLength(18);
    expect(
      result.attempts.every((a) => a.trace.header.taskId === "t1"),
    ).toBe(true);
    expect(
      result.attempts.some((a) => a.trace.header.runId.includes("pilot")),
    ).toBe(false);
  });

  it("R12.5 surfaces receipt-only infra errors grouped by directory, not as pairs", () => {
    const { reader } = buildCommittedFixture();
    const result = loadAttempts({ repoRoot: "/unused", reader });

    expect(result.receiptOnlyInfra).toHaveLength(3);
    for (const infra of result.receiptOnlyInfra) {
      expect(infra.candidateDir).toBe("kiro-auto");
      expect(infra.taskDir).toBe("t1");
    }
    // Pilot infra, if any, would be excluded; none here.
    expect(result.skipped).toHaveLength(0);
  });

  it("R12.5 a receipt-only SUCCESS exit is skipped, not published as infra", () => {
    // A receipt with no trace whose exit succeeded is not proof of a pre-action
    // failure, so it is skipped (receipt-only-success) and never counted.
    const okReceipt = { ...buildAttempt().receipt, exitStatus: "ok" as const };
    const zeroReceipt = {
      ...buildAttempt().receipt,
      exitStatus: 0,
      apiEquivalentUsd: null,
    };
    const { reader } = buildCommittedFixture({
      extra: {
        "runs/codex-gpt-6-luna/t1/run-ok-only.receipt.json": JSON.stringify(okReceipt),
        "runs/codex-gpt-6-luna/t1/run-zero-only.receipt.json":
          JSON.stringify(zeroReceipt),
      },
    });
    const result = loadAttempts({ repoRoot: "/unused", reader });

    // Still only the three failed-exit Kiro receipt-only infra errors.
    expect(result.receiptOnlyInfra).toHaveLength(3);
    const reasons = result.skipped.map((s) => s.reason).sort();
    expect(reasons).toEqual(["receipt-only-success", "receipt-only-success"]);
  });

  it("R12.5 a receipt-only error attaches the label of a trace in its directory", () => {
    // The haiku directory holds complete traces labeled "claude-code/haiku"; a
    // receipt-only failed-exit error in that same directory is attributed to
    // that resolved label, not re-derived from an alias.
    const infra = {
      ...buildAttempt({
        candidateLabel: "claude-code/haiku",
        harness: "claude-code",
        model: "claude-haiku-5-5", // a different, aliased model id on the receipt
      }).receipt,
      exitStatus: 4,
      apiEquivalentUsd: null,
    };
    const { reader } = buildCommittedFixture({
      extra: {
        "runs/claude-code-haiku/t1/run-infra-haiku.receipt.json":
          JSON.stringify(infra),
      },
    });
    const result = loadAttempts({ repoRoot: "/unused", reader });

    const haikuInfra = result.receiptOnlyInfra.filter(
      (r) => r.candidateDir === "claude-code-haiku",
    );
    expect(haikuInfra).toHaveLength(1);
    // Resolved from the directory's traces, not from the receipt's own model.
    expect(haikuInfra[0]!.candidateLabel).toBe("claude-code/haiku");
  });

  it("skips a paired trace whose recorded identity does not match its path", () => {
    // A trace carrying a codex identity dropped into the kiro directory must not
    // be counted under either candidate; it is skipped as identity-mismatch.
    const { trace } = buildAttempt({
      candidateLabel: "codex/gpt-6-luna",
      harness: "codex",
      model: "gpt-6-luna",
      runId: "run-misplaced",
    });
    const jsonl =
      [
        JSON.stringify(trace.header),
        ...trace.steps.map((s) => JSON.stringify(s)),
        JSON.stringify(trace.end),
      ].join("\n") + "\n";
    const { reader } = buildCommittedFixture({
      extra: {
        "runs/kiro-auto/t1/run-misplaced.jsonl": jsonl,
        "runs/kiro-auto/t1/run-misplaced.receipt.json": JSON.stringify(
          buildAttempt({ harness: "codex", model: "gpt-6-luna" }).receipt,
        ),
      },
    });
    const result = loadAttempts({ repoRoot: "/unused", reader });

    expect(result.attempts).toHaveLength(18); // unchanged
    expect(result.skipped.map((s) => s.reason)).toContain("identity-mismatch");
  });

  it("reports an invalid trace and an unpaired trace without inventing results", () => {
    const { reader } = buildCommittedFixture({
      extra: {
        // A trace that fails to parse, with a matching receipt present.
        "runs/codex-gpt-6-luna/t1/run-bad.jsonl": "not json\n",
        "runs/codex-gpt-6-luna/t1/run-bad.receipt.json": JSON.stringify(
          buildAttempt().receipt,
        ),
        // A valid trace with no receipt at all (unpaired).
        "runs/codex-gpt-6-luna/t1/run-lonely.jsonl": (() => {
          const { trace } = buildAttempt({ runId: "run-lonely" });
          return (
            [
              JSON.stringify(trace.header),
              ...trace.steps.map((s) => JSON.stringify(s)),
              JSON.stringify(trace.end),
            ].join("\n") + "\n"
          );
        })(),
      },
    });
    const result = loadAttempts({ repoRoot: "/unused", reader });

    expect(result.attempts).toHaveLength(18);
    const reasons = result.skipped.map((s) => s.reason).sort();
    expect(reasons).toEqual(["invalid-trace", "trace-without-receipt"]);
  });
});

describe("index subcommand (R13.7, R13.9)", () => {
  it("R13.7 aggregates committed evidence and publishes the excluded infra count", () => {
    const { reader } = buildCommittedFixture();
    const tmp = mkdtempSync(path.join(tmpdir(), "ge-index-"));
    try {
      const report = runIndex({
        repoRoot: tmp,
        reader,
        now: () => new Date("2026-12-04T00:00:00.000Z"),
      });
      expect(report.attempts).toBe(21); // 18 paired + 3 receipt-only
      expect(report.receiptOnlyInfraErrors).toBe(3);
      expect(report.traceInfraErrors).toBe(0);

      const index = JSON.parse(
        readFileSync(report.indexPath, "utf8"),
      ) as IndexFile;
      expect(index.schemaVersion).toBe(2);

      const kiroTask = index.stats.find(
        (s) => s.candidate === "kiro/auto" && s.taskId === "t1",
      )!;
      expect(kiroTask.attempts).toBe(6); // 3 passes + 3 receipt-only infra
      expect(kiroTask.counted).toBe(3);
      expect(kiroTask.receiptOnlyInfraCount).toBe(3);
      expect(kiroTask.passRate).toBe(1); // infra excluded from the denominator
      expect(kiroTask.passedCount).toBe(3);
      expect(kiroTask.claimedAndPassedCount).toBe(3);

      // One candidate overall row per candidate (six candidates).
      expect(index.candidates).toHaveLength(6);
      const kiroOverall = index.candidates.find((c) => c.candidate === "kiro/auto")!;
      expect(kiroOverall.attempts).toBe(6);
      expect(kiroOverall.receiptOnlyInfraCount).toBe(3);
      expect(kiroOverall.passRate).toBe(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("R13.9 re-running overwrites the file deterministically except generatedAt", () => {
    const { reader } = buildCommittedFixture();
    const tmp = mkdtempSync(path.join(tmpdir(), "ge-index-"));
    try {
      const first = runIndex({
        repoRoot: tmp,
        reader,
        now: () => new Date("2026-12-04T00:00:00.000Z"),
      });
      const a = readFileSync(first.indexPath, "utf8");

      const second = runIndex({
        repoRoot: tmp,
        reader,
        now: () => new Date("2027-01-01T12:00:00.000Z"),
      });
      const b = readFileSync(second.indexPath, "utf8");

      expect(first.indexPath).toBe(second.indexPath);
      // The only difference is the generatedAt line.
      const normalize = (s: string) =>
        s.replace(/"generatedAt": "[^"]*"/, '"generatedAt": "<ts>"');
      expect(normalize(a)).toBe(normalize(b));
      expect(a).not.toBe(b); // the timestamp did change
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
