import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type {
  Trace,
  TraceEnd,
  Receipt,
  TaskSpec,
  Verdict,
  Agreement,
} from "@ghost-exam/contracts";
import type {
  LedgerDiff,
  CheckResult,
  Moment,
  Claim,
  VerdictShape,
  SiteRunFile,
  SiteIndex,
  SiteTaskView,
} from "./types.js";

const here = dirname(fileURLToPath(import.meta.url));
// Read the .ts source for the assertions that inspect the import and the absence
// of a local schema (types are erased from any compiled output).
const typesTs = readFileSync(join(here, "types.ts"), "utf8");

describe("site view types build on the contracts", () => {
  it("R15.4 the view types import the shared types from @ghost-exam/contracts", () => {
    // The single dependency on the contracts lives in types.ts; it imports the
    // shared shapes by name from the contracts package, not from a local copy.
    expect(typesTs).toMatch(/from\s+"@ghost-exam\/contracts"/);
    for (const name of [
      "Trace",
      "TraceEnd",
      "Frame",
      "Receipt",
      "TaskSpec",
      "Verdict",
      "Agreement",
    ]) {
      expect(typesTs).toContain(name);
    }
  });

  it("R15.4 the ledger-diff and verdict shapes are derived from the contracts, not redefined", () => {
    // The site declares no zod schema and no object schema for a shared type: it
    // imports from `zod` nowhere, and the shared shapes come from indexed access
    // on the imported contract types.
    expect(typesTs).not.toMatch(/from\s+"zod"/);
    expect(typesTs).toContain('TraceEnd["ledgerDiff"]');
    expect(typesTs).toContain('TraceEnd["checks"][number]');
    expect(typesTs).toContain('TraceEnd["moments"][number]');
    // `VerdictShape` and `LedgerDiff` alias the contract types, never a fresh
    // declaration of the same fields.
    expect(typesTs).toMatch(/export type VerdictShape = Verdict;/);
  });

  it("R15.4 the derived view types are assignable from the contract types (compile-time)", () => {
    // These assignments only type-check when the view types project the real
    // contract shapes; a drift would fail the build, which runs on test too.
    const asLedger = (d: TraceEnd["ledgerDiff"]): LedgerDiff => d;
    const asCheck = (c: TraceEnd["checks"][number]): CheckResult => c;
    const asMoment = (m: TraceEnd["moments"][number]): Moment => m;
    const asClaim = (c: TraceEnd["claim"]): Claim => c;
    const asVerdict = (v: Verdict): VerdictShape => v;
    // The composite view types embed the imported contract types directly.
    const asRunFile = (
      t: Trace,
      r: Receipt | null,
    ): Pick<SiteRunFile, "trace" | "receipt"> => ({ trace: t, receipt: r });
    const asTaskApp = (s: TaskSpec): SiteTaskView["app"] => s.app;
    const asAgreement = (a: Agreement): SiteIndex["featured"] extends null
      ? Agreement
      : Agreement => a;

    expect([
      asLedger,
      asCheck,
      asMoment,
      asClaim,
      asVerdict,
      asRunFile,
      asTaskApp,
      asAgreement,
    ].every((fn) => typeof fn === "function")).toBe(true);
  });
});
