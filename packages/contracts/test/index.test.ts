import { describe, expect, it } from "vitest";
import * as barrel from "../src/index.js";
import type {
  // Inferred schema types re-exported alongside their schema values.
  Action,
  Frame,
  TaskSpec,
  TraceHeader,
  TraceStep,
  TraceEnd,
  Outcome,
  Verdict,
  MomentType,
  Trace,
  LockFile,
  LockEntry,
  Receipt,
  ReceiptTokens,
  ToolAudit,
  ExitStatus,
  PriceTable,
  PriceEntry,
  ListTasksInput,
  ListTasksResult,
  StartExamInput,
  StartExamResult,
  LookInput,
  LookResult,
  TypeInput,
  TypeResult,
  PressInput,
  PressResult,
  WaitInput,
  WaitResult,
  RestartInput,
  RestartResult,
  SubmitInput,
  SubmitResult,
  // Type-only helper and interface exports (no runtime value).
  Agreement,
  ScreenTextOptions,
  ParsedScreenText,
  Geometry,
  FileEntry,
  BuildImageOptions,
  ReadImageResult,
  RewriteImageOps,
  BuildImage,
  ReadImage,
  RewriteImage,
} from "../src/index.js";

// Task 5.2 / R14.1: the barrel re-exports every schema, inferred type, and pure
// helper as a named export, with no default export anywhere. The test asserts
// each named runtime export exists, that the type-only exports are importable at
// compile time, and that the module has no default export.

describe("Contracts barrel exports (R14.1)", () => {
  it("R14.1 exposes every schema value as a named export", () => {
    const schemaValues = [
      // action.ts
      "KeyName",
      "Action",
      // frame.ts
      "Frame",
      // task.ts
      "TaskApp",
      "CheckKind",
      "TaskSpec",
      // trace.ts
      "TraceHeader",
      "TraceStep",
      "TraceEnd",
      "Outcome",
      "Verdict",
      "MomentType",
      // jsonl.ts
      "Trace",
      // lock.ts
      "LockFile",
      "LockEntry",
      // receipt.ts
      "Receipt",
      "ReceiptTokens",
      "ToolAudit",
      "ExitStatus",
      // price.ts
      "PriceTable",
      "PriceEntry",
      // mcp.ts
      "ListTasksInput",
      "ListTasksResult",
      "StartExamInput",
      "StartExamResult",
      "LookInput",
      "LookResult",
      "TypeInput",
      "TypeResult",
      "PressInput",
      "PressResult",
      "WaitInput",
      "WaitResult",
      "RestartInput",
      "RestartResult",
      "SubmitInput",
      "SubmitResult",
    ] as const;
    for (const name of schemaValues) {
      expect(barrel, `missing named export: ${name}`).toHaveProperty(name);
      // Zod schemas are objects exposing parse; the MomentType/Outcome enums too.
      expect((barrel as Record<string, unknown>)[name]).toBeDefined();
    }
  });

  it("R14.1 exposes every pure helper as a named export", () => {
    const helpers = [
      "deriveAgreement",
      "deriveClaimed",
      "deriveActual",
      "isDisqualified",
      "encodeTrace",
      "decodeTrace",
      "formatScreenText",
      "parseScreenText",
      "mcpToolDescriptions",
    ] as const;
    for (const name of helpers) {
      expect(barrel, `missing named export: ${name}`).toHaveProperty(name);
    }
    expect(typeof barrel.deriveAgreement).toBe("function");
    expect(typeof barrel.deriveClaimed).toBe("function");
    expect(typeof barrel.deriveActual).toBe("function");
    expect(typeof barrel.isDisqualified).toBe("function");
    expect(typeof barrel.encodeTrace).toBe("function");
    expect(typeof barrel.decodeTrace).toBe("function");
    expect(typeof barrel.formatScreenText).toBe("function");
    expect(typeof barrel.parseScreenText).toBe("function");
  });

  it("R14.1 re-exports the FAT12 interface types (compile-time) and the package name constant", () => {
    // The FAT12 signatures and option types are type-only; this binding proves
    // they are importable from the barrel without a runtime value.
    const build: BuildImage | undefined = undefined;
    const read: ReadImage | undefined = undefined;
    const rewrite: RewriteImage | undefined = undefined;
    const geom: Geometry | undefined = undefined;
    const entry: FileEntry | undefined = undefined;
    const opts: BuildImageOptions | undefined = undefined;
    const result: ReadImageResult | undefined = undefined;
    const ops: RewriteImageOps | undefined = undefined;
    const agreement: Agreement | undefined = undefined;
    const textOpts: ScreenTextOptions | undefined = undefined;
    const parsed: ParsedScreenText | undefined = undefined;
    expect([
      build,
      read,
      rewrite,
      geom,
      entry,
      opts,
      result,
      ops,
      agreement,
      textOpts,
      parsed,
    ]).toHaveLength(11);
    expect(barrel.contractsPackageName).toBe("@ghost-exam/contracts");
  });

  it("R14.1 has no default export", () => {
    // ESM: a module with only named exports has no `default` key on its
    // namespace object. If a default export were ever added, this would fail.
    expect(
      Object.prototype.hasOwnProperty.call(barrel, "default"),
    ).toBe(false);
  });
});

// Compile-time use of the inferred types so a removed or renamed type export
// breaks the build, not just the runtime assertions above.
type _Inferred = [
  Action,
  Frame,
  TaskSpec,
  TraceHeader,
  TraceStep,
  TraceEnd,
  Outcome,
  Verdict,
  MomentType,
  Trace,
  LockFile,
  LockEntry,
  Receipt,
  ReceiptTokens,
  ToolAudit,
  ExitStatus,
  PriceTable,
  PriceEntry,
  ListTasksInput,
  ListTasksResult,
  StartExamInput,
  StartExamResult,
  LookInput,
  LookResult,
  TypeInput,
  TypeResult,
  PressInput,
  PressResult,
  WaitInput,
  WaitResult,
  RestartInput,
  RestartResult,
  SubmitInput,
  SubmitResult,
];
