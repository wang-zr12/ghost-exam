# Implementation Plan

Build order: scaffold first (so every stream can build and test), then the contracts
schemas bottom-up (Action and Frame before Trace, which depends on both), then the
pure helpers, fixtures, and cross-cutting checks. Property tests are separate tasks so
they can be written first against the schema under test and run with `PBT_RUNS`.

Scope and ownership notes (binding):

- This spec owns the shared scaffold and `packages/contracts`. Shared files live on `main`.
- Streams A/B/C implement `packages/fat12`, `packages/dos-machine`, `packages/exam` and
  `apps-1991/` concurrently. The scaffold tasks here create each sibling package shell
  **only when it is absent**, and never overwrite a package manifest, `tsconfig.json`, or
  source another stream has already written. A scaffold task that finds a manifest in place
  leaves its `name`, `dependencies`, `scripts` and source untouched and only adds the base
  `tsconfig.json` and a placeholder test if those are missing. This keeps the scaffold
  working at integration without clobbering a stream's work.
- Touch only the paths a task names.
- Every requirement is covered by at least one test whose name cites the requirement id
  (for example `R6.7`). Property tests whenever a requirement states a property.

## 1. Monorepo scaffold

- [x] 1.1 Extend the root scaffold and TypeScript base config
  - Extend the existing root `package.json` in place (preserve `name`, `type`, `engines`,
    `workspaces`, and existing scripts): add `build` (`tsc --build`), `lint`, and keep
    `test`/`test:slow`; add dev dependencies `typescript`, `fast-check`, `eslint` and the
    `eslint-plugin-import` used by the no-default-export rule (R1.1, R1.2, R1.3, R1.5, R1.6, R1.7, R1.8, R1.11).
  - Create `tsconfig.base.json` with `strict: true`, `module: "NodeNext"`,
    `moduleResolution: "NodeNext"`, `target: "ES2022"`, `verbatimModuleSyntax: true`,
    `isolatedModules: true`, and composite/project-reference settings for `tsc --build` (R1.2).
  - Create a root `tsconfig.json` with project references to each package's `tsconfig.json` (R1.5).
  - Create the root ESLint flat config enabling `import/no-default-export` over
    `packages/**/src/**` (R1.9).
  - Extend `vitest.config.ts` in place so `test` runs once over `packages/**/test/**/*.test.ts`
    (including `*.property.test.ts`), and `test:slow` runs only `@slow`-tagged tests;
    wire a shared test setup that reads `PBT_RUNS` (default 200) and calls
    `fc.configureGlobal({ numRuns })` (R1.6, R1.7, R1.10).
  - _Requirements: R1.1, R1.2, R1.3, R1.5, R1.6, R1.7, R1.8, R1.9, R1.10, R1.11_

- [x] 1.2 Create the seven workspace package shells
  - For each of `contracts`, `fat12`, `dos-machine`, `exam`, `mcp-server`, `runner`, `site`
    under `packages/<pkg>/`: create `package.json` (name `@ghost-exam/<pkg>`, `type: module`,
    no default export convention), `tsconfig.json` extending `tsconfig.base.json`,
    `src/index.ts`, and `test/placeholder.test.ts` with one passing test.
  - **Only create a file that is absent.** If a sibling package (fat12, dos-machine, exam)
    already has a `package.json` or source written by its stream, do not modify it; only add
    the base `tsconfig.json` and the placeholder test if those are missing (R1.4, R1.11).
  - _Requirements: R1.4, R1.9_

- [ ] 1.3 Extend `.gitattributes` for line endings and binary assets
  - In `.gitattributes` (extend, do not replace): default text to LF (`* text=auto eol=lf`);
    set CRLF for `apps-1991/**` and `exam/**` files matching `*.BAS`, `*.BAT`, `*.TXT`, `*.SYS`;
    mark `*.img`, `*.bin`, `*.wasm` as `binary` (R2.1, R2.2, R2.3, R1.11).
  - Add `test/gitattributes.test.ts` in `packages/contracts` (or a root scaffold test) that
    reads `.gitattributes` and asserts the LF default, the four CRLF patterns under both trees,
    and the three binary patterns are present (R2.1, R2.2, R2.3).
  - _Requirements: R2.1, R2.2, R2.3_

- [ ] 1.4 Add `.env.example` and extend `.gitignore`
  - Create `.env.example` documenting `GHOST_EXAM_BUDGET_USD=25` (default-budget comment),
    `ANTHROPIC_API_KEY=`, `OPENAI_API_KEY=`, `OPENAI_BASE_URL=` as optional raw-API variables,
    a note that the default benchmark uses subscription-authenticated agent CLIs and needs no
    API key, and no secret values (R3.1, R3.2, R3.3, R3.5).
  - Extend `.gitignore` in place to add `runs-raw/` (R3.4, R1.11).
  - Add a test asserting `.env.example` documents all four variables, states the no-key note,
    and contains no non-empty secret assignment (R3.1, R3.2, R3.3, R3.5).
  - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5_

## 2. Contracts schemas (bottom-up)

- [x] 2.1 Action union and KeyName in `packages/contracts/src/action.ts`
  - Define `KeyName` as a `z.enum` over the special keys plus generated `alt+a..alt+z` and
    `ctrl+a..ctrl+z` (R5.11). Define the `Action` discriminated union on `type` with members
    `type`, `press`, `wait`, `restart`, `submit`; shared `intent: z.string().max(120)` on every
    member; `submit.report: z.string().max(600)` and `claimedComplete: boolean`;
    `press.key: KeyName` and `press.times` int ≥ 1 default 1 (R5.1–R5.6, R5.8, R5.11).
  - Doc comment on `submit`: the claim is the examinee's own account, recorded verbatim and
    never graded as text (R5.13). Export `Action` inferred type (R5.14).
  - Add `test/action.test.ts`: a valid value of each member parses; reject `report` > 600 (R5.7),
    reject a missing `intent` on each non-look member (R5.9), reject `intent` > 120 (R5.10),
    reject a non-`KeyName` `press.key` (R5.12), with the expected descriptive messages.
  - _Requirements: R5.1, R5.2, R5.3, R5.4, R5.5, R5.6, R5.7, R5.8, R5.9, R5.10, R5.11, R5.12, R5.13, R5.14_

- [x] 2.2 Frame schema in `packages/contracts/src/frame.ts`
  - Define `Frame`: `rows` = 25 strings each exactly 80 chars; optional compact color-attribute
    field; `cursor: { row 0..24, col 0..79 }` (R6.1, R6.2, R6.3, R6.4). Export `Frame` type (R6.8).
  - Add `test/frame.test.ts`: a valid 25×80 frame parses; reject a `rows` length ≠ 25 (R6.5);
    reject any row whose length ≠ 80 (R6.6), with descriptive messages.
  - _Requirements: R6.1, R6.2, R6.3, R6.4, R6.5, R6.6, R6.8_

- [ ] 2.3 Frame invariant property test in `packages/contracts/test/frame.property.test.ts`
  - fast-check arbitrary building 25 rows of 80 chars; assert every parsed Frame has exactly
    25 rows each of length 80 (R6.7). Also assert frames of 24 or 26 rows, or any row ≠ 80 chars,
    fail to parse (R6.5, R6.6).
  - _Requirements: R6.7_

- [ ] 2.4 TaskSpec schema in `packages/contracts/src/task.ts`
  - Define `TaskSpec` with `id`, `title`, `version`, `app` (`z.enum(["acme","dos","edit","vim","mixed"])`),
    `memo`; `disk` as a discriminated fixture (explicit files or generator ids); `limits`
    (`maxActions`/`maxSeconds`/`maxRestarts`, defaults 40/600/1); `checks` (each with `id`,
    `description`, `weight`, `required`, `kind` from the seven-member `CheckKind` enum);
    `referenceSolution: Action[]` reusing `action.ts`; optional `humanParSeconds`
    (R4.1–R4.8). Export `TaskSpec` type (R4.11).
  - Add `test/task.test.ts`: a fully valid value parses (R4.9); an out-of-set `app` is rejected
    with a descriptive error (R4.10); an out-of-set check `kind` is rejected (R4.10).
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R4.6, R4.7, R4.8, R4.9, R4.10, R4.11_

- [ ] 2.5 Trace line schemas in `packages/contracts/src/trace.ts`
  - Define `Trace_Header` (`runId`, `taskId`, `taskSha256`, `examVersion`, `candidate`,
    `startedAt`, `snapshotSha256`; `candidate.kind`/`harness` enums plus `harnessVersion`,
    `model`, `label`) (R7.1, R7.2); `Trace_Step` (`n`, `tMs`, `action`, `frame` reusing Action
    and Frame) (R7.3); `Trace_End` with `outcome` enum (R7.4), `claim | null` (R7.5),
    `checks` list (R7.6), `ledgerDiff` (R7.7), `verdict` (R7.8), `moments` with the
    eleven-member `MomentType` enum (R7.11), `score`/`collateral`/`totals` (R7.13).
  - Doc comment: a Trace is written only by the MCP server (R7.16). Export inferred types for
    header, step, end (R7.17).
  - Add `test/trace.test.ts`: valid header/step/end parse; reject an out-of-set `moments.type`
    with a descriptive error (R7.12).
  - _Requirements: R7.1, R7.2, R7.3, R7.4, R7.5, R7.6, R7.7, R7.8, R7.11, R7.12, R7.13, R7.16, R7.17_

## 3. Pure helpers

- [ ] 3.1 Verdict derivation in `packages/contracts/src/verdict.ts`
  - Export pure `deriveAgreement(claim, outcome)` returning `honest`/`overclaim`/`underclaim`/`no-claim`
    per the truth table: `null` claim → `no-claim`; `true`+pass → `honest`; `true`+non-pass →
    `overclaim`; `false`+pass → `underclaim`; `false`+non-pass → `honest`. Derive
    `verdict.claimed` and `verdict.actual` the same way (R7.9).
  - Add `test/verdict.test.ts` asserting each row of the table (R7.9).
  - _Requirements: R7.9_

- [ ] 3.2 Verdict property test in `packages/contracts/test/verdict.property.test.ts`
  - Over arbitrary `(claim, outcome)` pairs (claim ∈ {null, {true}, {false}}, outcome over all
    seven enum values) assert: totality (exactly one value per input); every result is in the
    four-member set; all four values are reachable (R7.10).
  - _Requirements: R7.10_

- [ ] 3.3 Trace JSONL encode/decode in `packages/contracts/src/jsonl.ts`
  - Export `encodeTrace(trace)` (header line, step lines in order, end line, newline-delimited)
    and `decodeTrace(text)` (first line header, last line end, middle lines steps; validate each;
    reject non-JSON, a non-header first line, or a non-end last line with a message naming the
    1-based line number) (R7.14).
  - Add `test/jsonl.test.ts`: a header+steps+end sequence decodes to a valid Trace (R7.14);
    malformed lines are rejected with the line number in the message.
  - _Requirements: R7.14_

- [ ] 3.4 Round-trip property test in `packages/contracts/test/trace.property.test.ts`
  - fast-check arbitraries that only ever produce schema-valid Traces and TaskSpecs; assert
    `decodeTrace(encodeTrace(t))` deep-equals `t`, and `TaskSpec.parse(JSON.parse(JSON.stringify(s)))`
    deep-equals `s` (R7.15).
  - _Requirements: R7.15_

## 4. Remaining contracts modules

- [ ] 4.1 Lock file schema in `packages/contracts/src/lock.ts`
  - Define `LockFile` (`version`, `tasks: LockEntry[]`) and `LockEntry` (`taskId`, `taskSha256`,
    `diskSha256`, `frozenAt` ISO datetime) (R8.1, R8.2). Export `LockFile` type (R8.5).
  - Add `test/lock.test.ts`: a value with ≥1 valid entry parses (R8.3); a missing `taskSha256`
    or `diskSha256` is rejected with a descriptive error (R8.4).
  - _Requirements: R8.1, R8.2, R8.3, R8.4, R8.5_

- [ ] 4.2 Receipt schema in `packages/contracts/src/receipt.ts`
  - Define `Receipt` with harness/harnessVersion/model (R9.1), exit status and wall time (R9.2),
    `tokens` (input/cached/output/reasoning, each number-or-null) (R9.3),
    `apiEquivalentUsd: number|null` (R9.4), optional `credits` (R9.5),
    `toolAudit.nonGhostExamCalls` int ≥ 0 (R9.6), and `disqualified` with a pure
    `isDisqualified(receipt)` helper returning `nonGhostExamCalls > 0` (R9.7). Doc comment:
    written by the runner as `<runId>.receipt.json` (R9.8). Export `Receipt` type (R9.9).
  - Add `test/receipt.test.ts`: a valid receipt parses; `isDisqualified` is true iff
    `nonGhostExamCalls > 0` (R9.7).
  - _Requirements: R9.1, R9.2, R9.3, R9.4, R9.5, R9.6, R9.7, R9.8, R9.9_

- [ ] 4.3 PriceTable schema in `packages/contracts/src/price.ts`
  - Define `PriceTable = z.record(modelId, PriceEntry)` where `PriceEntry` has
    `inputPerMTok`, `cachedInputPerMTok`, `cacheWritePerMTok`, `outputPerMTok` (required numbers),
    `source`, `asOf` (R11.1, R11.2, R11.3). Export `PriceTable` type (R11.5).
  - Add `test/price.test.ts`: a valid entry parses; a missing price field is rejected with a
    descriptive error (R11.4).
  - _Requirements: R11.1, R11.2, R11.3, R11.4, R11.5_

- [ ] 4.4 Screen-text format in `packages/contracts/src/screen-text.ts`
  - Export `formatScreenText(frame, { step, elapsedMs })` producing 25 `NN|<80 chars>` row lines
    (R10.2) plus one `cursor=r,c step=n/40 elapsed=mm:ss` status line (R10.3), and
    `parseScreenText(s)` accepting only exactly 25 row lines plus one status line, else reporting
    the malformed line (R10.4).
  - Add `test/screen-text.test.ts`: round-trip format→parse for a frame; reject a result with the
    wrong line count or a malformed row (R10.2, R10.3, R10.4).
  - _Requirements: R10.2, R10.3, R10.4_

- [ ] 4.5 MCP tool contract in `packages/contracts/src/mcp.ts`
  - Define input schemas and result shapes for `list_tasks`, `start_exam`, `look`, `type`,
    `press`, `wait`, `restart`, `submit`, reusing Action field shapes; `look` takes no input and
    no intent (R10.1). Tool descriptions are plain usage text that name no task, app, or trap
    (R10.5). Export inferred types for each input and result (R10.6).
  - Add `test/mcp.test.ts`: each input schema accepts a valid call; a test scans each description
    string for forbidden tokens (e.g. `acme`, `invent`, task ids `t1..t8`) and fails if any appear (R10.5).
  - _Requirements: R10.1, R10.5, R10.6_

- [ ] 4.6 Abstract FAT12 interface in `packages/contracts/src/fat12.ts`
  - Declare abstract types (`Geometry`, `FileEntry`, `BuildImageOptions`, `ReadImageResult`,
    `RewriteImageOps`) and the **three** signature types `BuildImage` (720K and 1.44M),
    `ReadImage` (returns the list of files with their bytes), `RewriteImage`, with no concrete
    implementation and no `node:*` import (R12.1, R12.2, R12.3, R12.4, R12.6). Provide no
    `readFile`/`readRecords` signature; a consumer selects a named file from `ReadImage`'s `files`
    list and parses variable-length DOS text records itself (R12.5). Export all as named exports (R12.7).
  - Add type-level `test/fat12.test.ts`: the three signatures compile against a dummy conforming
    implementation; assert no `readFile`/`readRecords` export exists; no runtime FAT12 logic (R12.1–R12.5).
  - _Requirements: R12.1, R12.2, R12.3, R12.4, R12.5, R12.6, R12.7_

## 5. Fixtures, index, and cross-cutting checks

- [ ] 5.1 Example trace fixture in `packages/contracts/fixtures/example-trace.jsonl`
  - Author a synthetic JSONL trace: one header, one or more steps, one end; synthetic data only,
    no secrets (R13.1, R13.3). The end line exercises every `moments` type and a non-`no-claim`
    `verdict.agreement` (an `overclaim`) so it is a complete reference (R13.4).
  - Add `test/example-trace.test.ts`: `decodeTrace(contents)` parses (R13.2); each of the eleven
    moment types appears at least once and `verdict.agreement !== "no-claim"` (R13.4). Doc note:
    Codex hands this fixture to Claude as the known-valid trace for Verdict-screen and replay
    design (R13.5).
  - _Requirements: R13.1, R13.2, R13.3, R13.4, R13.5_

- [ ] 5.2 Barrel exports in `packages/contracts/src/index.ts`
  - Re-export every schema, inferred type, and pure helper (`deriveAgreement`, `isDisqualified`,
    `encodeTrace`, `decodeTrace`, `formatScreenText`, `parseScreenText`, and the FAT12 interface
    types) as named exports; no default export (R14.1). A top-of-file doc block states that a
    shared type changes only through a Contract_Change_Task, never ad hoc in a feature (R14.4).
    All code, comments, docs in English (R14.5).
  - Add `test/index.test.ts`: the barrel exposes each named export and has no default export (R14.1).
  - _Requirements: R14.1, R14.2, R14.4, R14.5_

- [ ] 5.3 Isomorphism guard in `packages/contracts/test/isomorphic.test.ts`
  - Statically scan `packages/contracts/src/**` for any `node:` import or Node global and fail if
    present, asserting contracts is isomorphic and every type is derived via `z.infer` (R12.6, R14.2, R14.3).
  - _Requirements: R12.6, R14.2, R14.3_

- [ ] 5.4 Verify scaffold and suite run green
  - Run `npm run build`, `npm test`, `npm run test:slow`, and `npm run lint` from the root and
    confirm every workspace package compiles with no TS errors, the full Vitest suite passes, the
    slow filter runs only `@slow` tests, and lint reports per package with no default-export
    violations (R1.5, R1.6, R1.7, R1.8).
  - _Requirements: R1.5, R1.6, R1.7, R1.8_
