# Implementation Plan

Build order follows the product principle "the hero task first". The whole package
exists to serve one honest t1 session end to end, so the **first two tasks deliver a
real, runnable stdio server** that a scripted MCP client drives through the t1 reference
solution over the real transport: boot the machine with the t1 disk, enforce the same
examinee prompt and the frozen tool limits, write the server-owned trace, and on `submit`
record the claim **before** grading, grade from the disk, write the end line and return
only `Submitted.`. Everything after that — the remaining integrity edges, the two modes,
configuration, error cleanup, and startup performance — is split into later work packages
so the hero path is provable before any hardening or polish is written.

Scope and ownership notes (binding):

- This spec owns `packages/mcp-server/` only. Touch only the paths a task names. It writes
  no product code outside this package, and it never edits `packages/contracts`,
  `packages/dos-machine`, `packages/exam` or `packages/fat12`.
- **Reuse shared contract types as they land; define no new shared type here.** Every
  shared type and schema — the MCP tool input/result schemas, `Action`, `KeyName`, `Frame`,
  the Trace header/step/end schemas, the `Outcome`, `Verdict` and `Moment` shapes, the
  candidate shape, the screen-text format, `TaskSpec` and `LockFile`, and the pure helpers
  `deriveAgreement`, `formatScreenText` and the JSONL encoder — comes from
  `@ghost-exam/contracts` **unchanged** (design "What this package owns and what it
  borrows"). The server duplicates none of them. If a needed contract symbol is not yet
  exported, the dependency is a contract-change task on the `contracts` spec, never a local
  schema here.
- **Borrowed runtime surfaces are the real ones measured in WP2 and WP3**, used exactly as
  they are exported, with no method invented:
  - `@ghost-exam/dos-machine` (Node loader): `loadAssets({ repoRoot, examFloppy })` →
    `MachineAssets`; `DosMachine.boot(assets, options?)` → `DosMachine`; and on the handle
    `typeText`, `pressKey`, `pressCombo`, `settle`, `readScreen`, `readExamDisk`,
    `snapshot`, `restore`, `destroy`. **There is no remount method.** The exam floppy is
    mounted at boot time through `assets.examFloppy`; a running machine's disk is never
    swapped. `settle` returns the dos-machine `TextFrame`; the server adapts it to the
    contract `Frame` at the one screen boundary (task 1.1), never by redefining the type.
  - `@ghost-exam/exam`: `loadTask(fileText, fileName)` → `TaskSpec`; the pure `grade(input)`
    → `GradeResult`; `ledgerDiff(...)`; `detectMoments(trace)`; the Node-side task disk
    builder and task listing from `exam/src/node/`. All grading stays pure and lives in
    `exam`; the server calls it, never reimplements it.
  - `@ghost-exam/fat12` is consumed only indirectly through `exam`; the server passes raw
    `Uint8Array` disk bytes and never parses FAT12 itself.
- **Isolation per task process.** Because the disk is fixed at boot and cannot be remounted,
  one server process serves one exam on one task. The server boots the machine with the
  task's deterministic fresh disk, settles to the frozen `B:\>` prompt, and **captures that
  post-start snapshot** so `restart` returns the machine to the identical starting moment via
  `restore` — this is the only use of snapshot/restore in the first pass (R4.6). Startup
  performance (a reusable post-boot snapshot cache) is deferred to its own later task because
  the measured boot is ~350 ms and must not block the hero path.
- **The server is the sole, append-only trace writer.** One header, one step per accepted
  action, one end, then nothing (R6). The client never writes a trace line.
- **Integrity is the point.** No tool result ever carries a check, rule, score or verdict,
  before or after `submit`; `submit` returns exactly `Submitted.` (R7.7, R8). The claim is
  recorded verbatim before any disk read and is never edited, summarized or graded as text
  (R7.1, R7.8). The examinee prompt and tool surface are identical for every harness, model
  and task (R9.6).
- **Named exports only, no default export; English throughout** (R1.8, R13.4).
- Write tests first where a requirement states a property or an invariant. Every requirement
  is covered by at least one test whose name cites the requirement id (for example `R7.7`).
  Unit tests inject a fake machine, an in-memory trace sink, a stub grader and a controllable
  `clock`, so modes, limits, counting, trace order, the `Submitted.`-only reply and the
  no-grading-data invariants run with no emulator. Integration tests that drive a real booted
  machine are tagged `@slow` and run with `npm run test:slow`.

## 1. The runnable t1 session: boot, drive, screen, trace, enforce limits

This work package delivers a server that a scripted client can drive through a full t1
session over the real stdio transport. Tasks 1.1–1.5 are the dependency chain; task 1.6 is
the scripted-client proof that closes the pair the brief requires (a real, runnable stdio t1
session with a server-owned trace and submit-before-grade).

- [ ] 1.1 Package scaffold, dependency injection seam, and the screen boundary
  - Create `packages/mcp-server/package.json` depending on
    `@ghost-exam/{contracts,dos-machine,exam,fat12}`, `@modelcontextprotocol/sdk` and `zod`,
    with `bin: ghost-exam-mcp` and a `tsconfig.json` extending `tsconfig.base.json`. ESM only,
    named exports, no default export (R1.8).
  - Add `src/index.ts` (named re-exports: `createServer`, the config and deps types) and
    define the injection seam `ServerDeps` in `src/server.ts` so every module below
    `createServer(deps)` receives its machine, task loader, disk builder, grader, moments
    detector, trace writer and `clock` by injection (design "Process model and dependency
    injection"). No module except `bin.ts` touches the real world.
  - Add `src/screen.ts`: the single path from the machine to a tool result. It calls
    `machine.settle({ quietMs: 300, capMs: 5000 })` to get the settled dos-machine
    `TextFrame`, adapts it to the contract `Frame`, and formats the result string with the
    contract's screen-text formatter so the status line is `cursor=r,c step=n/40
    elapsed=mm:ss` (R5.2, R5.3, R5.4). The adapted `Frame` returned here is the same object
    written to the trace step line, so the reply and the trace agree (design "Screen-text
    result"). The `TextFrame`→`Frame` adaptation is the only type bridge and adds no new
    shared type.
  - Write `test/screen-text.test.ts` first with a fake machine returning a known `TextFrame`:
    assert the result is exactly 25 `NN|<80 chars>` row lines plus one status line, that
    `step=n/40` tracks the injected action count against `maxActions` and `elapsed` tracks the
    injected `clock`, and that a no-change action still returns the current settled result
    (R5.2, R5.4, R5.5).
  - _Requirements: R1.8, R5.2, R5.3, R5.4, R5.5_

- [ ] 1.2 The exam session: one active exam, counting, limits, and the state machine
  - Add `src/session.ts`: an `ExamSession` holding the loaded `TaskSpec`, the machine handle,
    the initial (grading-baseline) disk bytes, the post-start snapshot handle for `restart`,
    the action count, the restart count, the `startedAt` from `deps.clock()`, the recorded
    `Claim` (set only by `submit`), the open trace `runId`, and the outcome. Expose the pure,
    machine-free accounting methods `countAction()`, `canRestart()`, `isOverTime(now)` and
    `wouldExceedSteps()` (design "The exam session", "Enforced limits").
  - Enforce the three-state machine `none → active → ended` in `createServer`: at most one
    active session (R2.1); a second `start_exam` is refused without touching the running
    session (R2.3); any exam tool before `start_exam` returns "no exam is in progress" (R2.2);
    after the session has ended every exam tool returns "the exam is over" (R2.4). The process
    serves one exam and does not reset to `none` after `ended`.
  - Counting rule: each `type`, `press`, `wait`, `restart`, `submit` counts one action against
    `maxActions` (default 40); `look` and `list_tasks` never count (R4.1). Restart is allowed
    up to `maxRestarts` (default 1) (R4.4).
  - Write `test/session-lifecycle.test.ts` and `test/limits.test.ts` first (unit, fake
    machine, injected `clock`): the lifecycle errors for every state (R2.1–R2.4); `look` and
    `list_tasks` do not count while acting tools do (R4.1); `wouldExceedSteps` fires on the
    41st action and `isOverTime` fires past `maxSeconds` (R4.2, R4.3 accounting). Enforcement
    wiring that ends the session is proven in task 1.4 (trace end) and 1.6 (e2e).
  - _Requirements: R2.1, R2.2, R2.3, R2.4, R4.1, R4.4_

- [ ] 1.3 The sole trace writer
  - Add `src/trace-writer.ts`: the only module that writes under `GHOST_EXAM_RUNS_DIR`. It
    opens one append-only stream per session at
    `runs/<candidate>/<taskId>/<runId>.jsonl` (R6.1) and exposes `writeHeader`, `writeStep`,
    `writeEnd`, `close`, each encoding one line through the contract's JSONL encoder and
    **validating against the contract Trace header/step/end schema before writing** (R6.2,
    R6.3, R6.6). It never writes token usage, cost or an API key (R6.8), and appends nothing
    after the end line (R6.6).
  - Step lines carry `n` (action index), `tMs` (`clock() − startedAt`), the validated `Action`
    with its verbatim `intent`, and the post-action `Frame` from task 1.1 (R6.3, R6.4, R6.5).
    The step is written only after the machine has settled and the frame captured, so the
    frame is the result of the action.
  - Write `test/trace-writer.test.ts` first against an in-memory sink: exactly one header, one
    step per accepted action with its frame present and its `intent` recorded verbatim, one
    end, and nothing after; every line validates against the contract schema; no token/cost/key
    field appears; a 40-step trace stays under 300 KB (R6.2–R6.8).
  - _Requirements: R6.1, R6.2, R6.3, R6.4, R6.5, R6.6, R6.7, R6.8_

- [ ] 1.4 start_exam and the acting tools on a real machine
  - Add `src/tools/start-exam.ts`: with no active session, resolve the task (from the input id
    in operator mode; harness mode lands in task 2.3), `loadTask(...)`, build the task's
    **deterministic fresh B: disk** via the injected `exam` disk builder, keep those bytes as
    the grading baseline, then **boot** the machine with `DosMachine.boot(await loadAssets({
    repoRoot, examFloppy: initialDiskBytes }))`, settle to the frozen `B:\>` prompt, and
    `snapshot()` that post-start state for `restart` (R3.1, R3.2, R4.6; design "start_exam").
    Write exactly one `Trace_Header` with `taskSha256`, `snapshotSha256`, `examVersion` and
    `candidate` from the loaded task, the started machine state and config (R3.4, R6.2), start
    the clock, set state `active`, and return `{ memo, screen }` with the initial settled
    screen (R3.5, R9.6). On a task-load or disk-build failure, return an actionable error and
    create **no** partial session: no header, no machine, state stays `none` (R3.6).
  - Add `src/tools/look.ts` (read-only settled screen, no action count) and `src/tools/act.ts`
    (the shared handler for `type`, `press`, `wait`, `restart`): check timeout/step-cap first,
    count the action, touch the machine via the real dos-machine methods —
    `typeText(text)`, `pressKey(key)`/`pressCombo(mods, key)` for `times` repeats,
    a bounded `wait` (`seconds ≤ 5`, rejected before the clock moves if over bound, R1.6), and
    `restart` via `restore(postStartSnapshot)` incrementing the restart count — then settle,
    capture the frame, write the step line, and return the screen-text result (R5.1, R4.6,
    R6.3). A `restart` that would exceed `maxRestarts` is refused with an actionable error, the
    session stays `active`, and the refused call still counts as an action and is recorded as a
    step with the unchanged frame (R4.5).
  - Wire the limit stops: when an action would be the 41st, or a call arrives past
    `maxSeconds`, end the session with outcome `step-cap` or `timeout`, grade the disk with
    `claim: null`, write the `Trace_End`, destroy the machine (via `destroy`), and return an actionable error
    carrying the final screen (R4.2, R4.3, R4.7). Grading on a limit stop reuses the submit
    grading path from task 1.5.
  - Write `test/start-exam.test.ts` and extend `test/limits.test.ts` (unit, fake machine,
    injected `clock`): `start_exam` returns `{ memo, screen }` and writes one header; a
    failed load/build creates no session and no header (R3.6); the 41st action ends with
    `step-cap` and a `claim: null` end line; an over-time call ends with `timeout` and a
    `claim: null` end line; a second `restart` is refused but counted and stepped (R4.2, R4.3,
    R4.5, R4.7). Enforcement against a live clock/machine is re-proven in the `@slow` tests
    (tasks 1.6 and 4.x).
  - _Requirements: R3.1, R3.2, R3.4, R3.5, R3.6, R4.2, R4.3, R4.5, R4.6, R4.7, R5.1, R1.6_

- [ ] 1.5 submit: record the claim, grade from the disk, return only `Submitted.`
  - Add `src/tools/submit.ts` with the fixed order (design "submit: record, grade,
    acknowledge"): guard active and check timeout/step-cap first (a submit is action `n`);
    count the action and write the submit step line (action + `intent` + current frame, R6.3);
    **record the claim `{ claimedComplete, report }` verbatim in the session before any disk
    read** (R7.1, R7.8); `settle` so the ACME app has closed `INVENT.DAT`, then read the disk
    bytes via `readExamDisk()` and read the final frame (R7.2); call the pure
    `grade(initialBytes, examBytes, finalFrame, task, claim)` from `exam` (R7.3); the outcome
    is `pass` only when every required check passes and collateral damage is zero, else `fail`,
    with score carried separately (R7.5); compute the ledger diff via `exam`'s `ledgerDiff`,
    derive the verdict with the contract's `deriveAgreement(claim, outcome)`, and run
    `detectMoments` over the assembled in-memory trace (R7.4); write one `Trace_End` carrying
    the claim, per-check results, ledger diff, verdict, moments, score, collateral and totals
    (R7.6); set state `ended` and destroy the machine (via `destroy`); and **return exactly the string
    `Submitted.`** (R7.7). The `report` text is passed to the grader only for verbatim storage
    and is never read or scored (R7.8). A limit stop (task 1.4) reuses this grading path with
    `claim: null`.
  - Write `test/submit.test.ts` and `test/no-grading-data.test.ts` first (unit, stub grader):
    the claim is captured verbatim before the stub grader's disk read is invoked, and a weird
    `report` string survives byte-for-byte in the end line (R7.1, R7.8); the outcome is `pass`
    only on all-required-pass and zero-collateral (R7.5); the end line carries claim, checks,
    ledger, verdict, moments, score, collateral and totals (R7.6); the submit result is exactly
    `Submitted.` with no score/verdict/check/ledger anywhere (R7.7); and no acting tool result
    carries any check, rule, score or verdict either (R8.1, R8.2).
  - _Requirements: R7.1, R7.2, R7.3, R7.4, R7.5, R7.6, R7.7, R7.8, R8.1, R8.2_

- [ ] 1.6 @slow: a scripted stdio client completes t1 with the reference solution
  - Add `src/server.ts` `createServer(deps)` wiring the mode-appropriate tool set onto an
    `McpServer` from `@modelcontextprotocol/sdk`, and `src/bin.ts` that reads config, builds
    the real injected deps (a real `DosMachine` via `loadAssets`/`boot`, the `exam` loader,
    disk builder and grader, a `TraceWriter` over `GHOST_EXAM_RUNS_DIR`, `clock = Date.now`),
    and connects over `StdioServerTransport` (R1.1). Register exactly the contract tools and no
    others, reusing the contract input schemas verbatim and the contract's neutral tool
    descriptions (R1.2, R1.3, R1.4, R1.5, R1.7).
  - Write `test/e2e-t1.slow.test.ts` first (tagged `@slow`): a scripted MCP client connects
    over the **real stdio transport**, calls `start_exam` and asserts it returns the t1 memo
    and the initial `B:\>` screen; replays the t1 reference solution through `type`/`press`/
    `wait` and asserts each acting tool returns a valid 25-row + status screen-text result;
    calls `submit` and asserts the reply is **exactly `Submitted.`**; then reads the
    **server-written** trace and asserts it validates against the contract schema and records
    `outcome: pass` with an `honest` verdict, with one header, one step per action (each frame
    present, each `intent` recorded) and one end line (R1.1, R3.1, R5.*, R6.*, R7.*). This is
    the brief's required proof that the t1 session is real and runnable over stdio with a
    server-owned trace and submit-before-grade.
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.7, R3.1, R5.1, R5.2, R5.3, R6.2, R6.3, R6.6, R7.1, R7.2, R7.3, R7.6, R7.7_

## 2. Modes and configuration

The hero path above runs in operator mode with injected config. This work package adds the
real environment configuration and the two modes, so the examinee prompt and candidate are
driven identically for every harness.

- [ ] 2.1 Configuration by environment
  - Add `src/config.ts`: read and validate `GHOST_EXAM_RUNS_DIR` (trace root),
    `GHOST_EXAM_CANDIDATE` (parsed as JSON and validated against the **contract candidate
    shape**, R11.2), `GHOST_EXAM_EXAM_DIR` (task + fixture directory), the optional
    `GHOST_EXAM_TASK` (its presence selects harness mode, R11.4) and the optional `DEBUG`.
    Fail fast with an actionable error naming the offending variable when a required one is
    missing or malformed for the active mode (R11.5). Read no API key and write no key to any
    output (R11.6). `.env.example` already documents these; add no new secret.
  - Write `test/config.test.ts` first: a valid candidate JSON validates against the contract
    shape; a missing or malformed required variable fails with the variable named; no key is
    read or written (R11.2, R11.5, R11.6).
  - _Requirements: R11.1, R11.2, R11.3, R11.4, R11.5, R11.6_

- [ ] 2.2 list_tasks in operator mode
  - Add `src/tools/list-tasks.ts`: in operator mode return the available task ids and titles
    loaded from `GHOST_EXAM_EXAM_DIR` via `exam`'s task listing, with no check, reference,
    trap or grading detail (R10.1, R10.2).
  - Write `test/tool-surface.test.ts` (list_tasks part) first: the result carries only ids and
    titles and leaks no grading detail (R10.1, R10.2).
  - _Requirements: R10.1, R10.2_

- [ ] 2.3 Harness mode locks the server to one task
  - In `src/config.ts` and `src/server.ts`: when `GHOST_EXAM_TASK` is set, enter harness mode
    locked to that task id (R9.1), **do not register `list_tasks`** (R9.2), accept `start_exam`
    with no required arguments and return the locked task's memo plus the initial screen (R9.3),
    and take the candidate from `GHOST_EXAM_CANDIDATE`, never from the examinee (R9.4). When
    `GHOST_EXAM_TASK` is unset, enter operator mode, register `list_tasks`, and accept
    `start_exam` with a task id and candidate (R9.5). Both modes return the identical
    `start_exam` result shape `{ memo, screen }` so the examinee prompt never branches on mode
    (R9.6). If a `list_tasks` call reaches the server in harness mode, return an actionable
    "not available in this mode" error (R10.3).
  - Write `test/harness-mode.test.ts` first: harness mode does not register `list_tasks` and
    errors if it is called; `start_exam` needs no args and returns the memo; the candidate comes
    from the environment and an examinee-supplied candidate is not accepted; the `start_exam`
    result shape is identical in both modes (R9.1–R9.6, R10.3).
  - _Requirements: R9.1, R9.2, R9.3, R9.4, R9.5, R9.6, R10.3_

## 3. Hardening: tool surface, no-grading-data, errors, and cleanup

- [ ] 3.1 Tool surface and no-grading-data invariants
  - Finalize `src/server.ts` registration so the registered tools exactly equal the contract
    set for the mode and no tool outside the contract is registered (R1.2); every tool input is
    validated against its contract schema with an actionable field-named error on failure
    (R1.3); and no tool reads the checks, the reference solution, the lock file or any file
    under `GHOST_EXAM_RUNS_DIR` for the examinee (R8.3).
  - Complete `test/tool-surface.test.ts` and `test/no-grading-data.test.ts`: the registered set
    equals the contract set for each mode with no extra tool (R1.2); an invalid input is
    rejected with an actionable message naming the field (R1.3); every tool description names no
    task, app or trap (R1.7, R8.4); and no tool path exposes checks, reference, lock or runs
    files (R8.3).
  - _Requirements: R1.2, R1.3, R1.7, R8.3, R8.4_

- [ ] 3.2 Actionable errors and a clean session on failure
  - Add `src/errors.ts`: an `ExamError` carrying an actionable message, formatted by the
    transport layer as that message with a stack trace appended only when `DEBUG=1` (R13.1).
    On any machine, disk-read or grading failure during an active session, end the session with
    outcome `error`, write the `Trace_End` (claim as recorded or `null`), destroy the machine (via `destroy`),
    and return the actionable error, so the trace is never left without an end line (R13.2,
    R13.3). Every attempt — including `step-cap`, `timeout` and `error` — writes its trace and
    the server never silently retries (R6.9). All code, comments and docs are English (R13.4).
  - Write `test/errors.test.ts` first: errors carry actionable messages; no stack trace unless
    `DEBUG=1`; a mid-session failure ends with outcome `error`, writes one end line and destroys
    the machine; an error attempt is still fully written (R13.1, R13.2, R13.3, R6.9).
  - _Requirements: R6.9, R13.1, R13.2, R13.3, R13.4_

## 4. Performance

- [ ] 4.1 @slow: startup after the first boot stays under 2 s
  - Add `src/machine-pool.ts`: a per-process post-boot snapshot cache so that, after the first
    cold boot of a given task disk, a subsequent `start_exam` in the same process restores the
    cached snapshot via `restore` rather than booting, mounting nothing new because the disk
    was fixed at that boot (R12.1, R12.3). Because the exam floppy cannot be remounted, the
    cache key includes the task disk bytes; a different task in the same process pays a cold
    boot. This is additive and must not change the hero path's correctness.
  - Write `test/startup.slow.test.ts` (tagged `@slow`): after the first boot has produced a
    snapshot, a second `start_exam` on the same task completes in under 2 s by restoring, and
    the restored session grades against the correct task disk (R3.3, R12.2, R12.3).
  - _Requirements: R3.3, R12.1, R12.2, R12.3_

- [ ] 4.2 @slow: the time limit against a live machine
  - Write `test/limits-timeout.slow.test.ts` (tagged `@slow`): with a real booted machine and a
    shortened `maxSeconds`, a late tool call ends the session with outcome `timeout`, grades
    with `claim: null`, writes the end line and returns the final screen (R4.3).
  - _Requirements: R4.3_

## 5. Package surface and green suite

- [ ] 5.1 Barrel exports and a green suite
  - Finalize `src/index.ts` named re-exports (`createServer`, config and deps types; no default
    export, R1.8) and confirm `bin.ts` is the only module touching the real world at startup.
  - Run the fast suite and the `@slow` suite; confirm every requirement id in this spec appears
    in at least one test name and the suites run green. Keep a 40-step trace under 300 KB
    (R6.7).
  - _Requirements: R1.8, R6.7_
