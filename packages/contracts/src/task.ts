import { z } from "zod";
import { Action } from "./action.js";

// The application under test for a task (R4.2, R4.10). `mixed` covers tasks that
// span more than one tool.
export const TaskApp = z.enum(["acme", "dos", "edit", "vim", "mixed"]);
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type TaskApp = z.infer<typeof TaskApp>;

// The kinds of grader check a task can declare (R4.6, R4.10). Each kind names a
// pure grading rule implemented in `exam`; contracts only pins the allowed set.
export const CheckKind = z.enum([
  "record-exists",
  "record-absent",
  "file-equals",
  "file-lines-set",
  "number-close",
  "screen-at-prompt",
  "unchanged-except",
]);
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type CheckKind = z.infer<typeof CheckKind>;

// One public grader check (R4.5). `description` is plain English shown on the
// Rule column of the Verdict screen; `params` carries kind-specific inputs that
// the grader in `exam` interprets.
const Check = z.object({
  id: z.string(),
  description: z.string(),
  weight: z.number(),
  required: z.boolean(),
  kind: CheckKind,
  params: z.record(z.string(), z.unknown()).optional(),
});

// The B: disk fixture (R4.3): either explicit file contents or named generator
// ids resolved by the disk builder in `exam`.
const DiskFixture = z.discriminatedUnion("kind", [
  // Explicit contents: `text` is written CRLF for DOS text, `base64` for binary.
  z.object({
    kind: z.literal("files"),
    label: z.string().optional(),
    files: z.array(
      z.object({
        path: z.string(),
        text: z.string().optional(),
        base64: z.string().optional(),
      }),
    ),
  }),
  // Named generator ids resolved by `exam`.
  z.object({
    kind: z.literal("generators"),
    label: z.string().optional(),
    ids: z.array(z.string()),
  }),
]);

// The run limits for a task (R4.4), with defaults 40 actions / 600 seconds /
// 1 restart applied when the whole object is omitted.
const Limits = z
  .object({
    maxActions: z.number().int().default(40),
    maxSeconds: z.number().int().default(600),
    maxRestarts: z.number().int().default(1),
  })
  .default({ maxActions: 40, maxSeconds: 600, maxRestarts: 1 });

// TaskSpec (R4): the single definition of one exam task, validated and consumed
// identically by the loader, graders, and site.
export const TaskSpec = z.object({
  id: z.string(),
  title: z.string(),
  version: z.string(),
  app: TaskApp,
  // The night manager's memo text shown to the examinee (R4.1).
  memo: z.string(),
  disk: DiskFixture,
  limits: Limits,
  checks: z.array(Check),
  // The reference solution as a list of Action values (R4.7), reusing action.ts.
  referenceSolution: z.array(Action),
  // Optional human par time in seconds (R4.8).
  humanParSeconds: z.number().optional(),
});

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type TaskSpec = z.infer<typeof TaskSpec>;
