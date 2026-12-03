# Design Document

## Overview

This design turns the exam-mcp-server requirements into a concrete plan for `packages/mcp-server`: the `ghost-exam` stdio MCP server that every examinee talks to. One server process owns exactly one exam session. The server implements the frozen MCP tool contract from `@ghost-exam/contracts`, drives one `@ghost-exam/dos-machine` handle, grades the floppy with `@ghost-exam/exam`, and is the sole writer of the JSONL trace. It returns only the settled screen for every acting tool and only the acknowledgement `Submitted.` for `submit`; the examinee never sees a check, a score or a verdict.

The design is scoped to **the first playable t1 session**: operator and harness mode both reaching the frozen `B:\>` prompt with the t1 disk mounted, the five exam tools driving the ACME app, the limits enforced, the trace written, and `submit` recording the claim, grading t1 from the disk and ending the session. Everything is built so t2–t8 drop in by adding task files, not server code.

### What this package owns and what it borrows

The server is a thin, stateful orchestrator. It owns no shared type, no grading logic, no FAT12 parsing and no emulator detail. It borrows:

| Borrowed from | Used for | Key surface |
|---|---|---|
| `@ghost-exam/contracts` | every shared type and the tool schemas; the verdict derivation; the screen-text format; the trace JSONL encoder | `Action`, `Frame`, MCP input/result schemas, `deriveAgreement`, `formatScreenText`, Trace header/step/end schemas, `encodeTrace`, `TaskSpec`, `LockFile` |
| `@ghost-exam/dos-machine` | the controllable 1991-era PC | `createMachine`, `boot`, `snapshot`, `restore`, `screen`, `type`, `press`, `settle`, `readExamDisk`, `dispose` (Node loader) |
| `@ghost-exam/exam` | task loading, disk building, grading, ledger diff, moments | task loader, disk builder, `grade`, ledger diff, moments detector (all pure) |
| `@ghost-exam/fat12` | reading exam-disk bytes | consumed indirectly through `exam`; the server passes raw `Uint8Array` only |

Any change to a borrowed shared type is a contract-change task on the `contracts` spec, never made here.

### Design goals

- One identical examinee interface in both modes: `start_exam` always returns the memo plus the initial screen; the acting tools always return the screen-text result; `submit` always returns `Submitted.` (R1, R7.7, R9.6).
- The server is the single, append-only trace writer: one header, one step per accepted action, one end, then nothing (R6).
- Grading data never reaches the examinee, before or after submit (R7.7, R8).
- Limits are enforced by the server, and every stop is recorded as a trace end (R4, R6.9).
- Errors are actionable and never leak a stack trace unless `DEBUG=1`; a session always ends clean (R13).
- Named exports only, no default export; English throughout (R1.8, R13.4).

### Non-goals (explicitly deferred)

- **Token usage, cost and the receipt.** The runner writes the receipt from harness logs; the server writes neither tokens nor cost into the trace (R6.8, Introduction).
- **Freezing and the lock file writer.** The freeze script (runner/exam) writes `exam/v1.0.lock.json`; the server only reads it to refuse an unlocked or hash-mismatched task.
- **Grading algorithms, FAT12 parsing, moment rules.** These live in `exam` and `fat12` and are consumed unchanged.
- **The browser loader.** The server uses the Node loader; human mode in the browser is the site's concern.
- **t2–t8 task content.** The server is task-agnostic; only t1 is proven here.

## Architecture

### Package layout

```
packages/mcp-server/
  package.json          depends on @ghost-exam/{contracts,dos-machine,exam,fat12},
                        @modelcontextprotocol/sdk, zod; bin: ghost-exam-mcp
  tsconfig.json         extends tsconfig.base.json
  src/
    index.ts            named re-exports: createServer, config types (no default export)
    bin.ts              stdio entry point: load config, build server, connect transport
    config.ts           read + validate environment -> ServerConfig (R11)
    server.ts           registerTools(mcp, deps): wires the tool contract to handlers
    session.ts          ExamSession class: the one active exam, limits, action count, clock
    tools/
      list-tasks.ts     operator-mode task enumeration (R10)
      start-exam.ts     build/mount disk, restore/boot, write header, start clock (R3)
      look.ts           read-only settled screen (R5)
      act.ts            shared type/press/wait/restart accounting + step line (R4,R5,R6)
      submit.ts         record claim, read disk, grade, write end, return "Submitted." (R7)
    machine-pool.ts     boot-once snapshot cache + restore-per-session (R3.2, R12)
    trace-writer.ts     the sole JSONL writer: header, step, end, append-only (R6)
    screen.ts           settle + screen() -> formatScreenText via contracts (R5)
    errors.ts           ExamError with actionable messages; stack only if DEBUG=1 (R13)
  test/
    tool-surface.test.ts            R1.2, R1.3, R1.7, R8.3, R8.4
    session-lifecycle.test.ts       R2.1-R2.4
    limits.test.ts                  R4.1, R4.2, R4.3, R4.4, R4.5, R4.7
    screen-text.test.ts             R5.2, R5.4, R5.5
    trace-writer.test.ts            R6.2-R6.7
    submit.test.ts                  R7.1, R7.5, R7.6, R7.7, R7.8
    no-grading-data.test.ts         R8.1, R8.2
    harness-mode.test.ts            R9.1-R9.6, R10.3
    config.test.ts                  R11.2, R11.5, R11.6
    errors.test.ts                  R13.1, R13.3
    e2e-t1.slow.test.ts  @slow      R1.1, R3.1, R3.3, R5.*, R6.*, R7.*, R12.2
    limits-timeout.slow.test.ts @slow  R4.3 (needs a live clock/machine)
```

The acting tools (`type`, `press`, `wait`, `restart`) share one handler path in `tools/act.ts` because they differ only in how they touch the machine; they share identical accounting, step-line and screen-return logic.

### Process model and dependency injection

`bin.ts` is the only module that touches the real world at startup. It reads the environment into a validated `ServerConfig`, constructs the real dependencies (a `MachinePool` over the Node `createMachine`, the `exam` task loader and grader, a `TraceWriter` over `GHOST_EXAM_RUNS_DIR`), and passes them to `createServer(deps)`. Everything below `createServer` receives its dependencies by injection, so unit tests substitute a fake machine, an in-memory trace sink and a stub grader without any emulator or filesystem. The `@slow` end-to-end test uses the real injected dependencies.

```ts
export interface ServerDeps {
  config: ServerConfig;
  machinePool: MachinePool;       // wraps dos-machine createMachine + snapshot cache
  loadTask: (id: string) => Promise<TaskSpec>;    // from exam, validated against contracts
  listTasks: () => Promise<Array<{ id: string; title: string }>>;  // from exam
  buildDisk: (task: TaskSpec) => Promise<Uint8Array>;              // from exam (WP3)
  grade: GradeFn;                 // pure grader from exam
  detectMoments: MomentsFn;       // pure moments detector from exam
  trace: TraceWriter;             // the sole writer
  clock: () => number;            // Date.now in prod; fake in tests (R4.3)
}

export function createServer(deps: ServerDeps): McpServer;
```

### MCP transport and tool registration (Requirement 1)

`server.ts` creates an `McpServer` from `@modelcontextprotocol/sdk` and connects it over `StdioServerTransport` in `bin.ts` (R1.1). It registers exactly the contract's tools and no others (R1.2). The registered set depends on the mode:

- Operator mode: `list_tasks`, `start_exam`, `look`, `type`, `press`, `wait`, `restart`, `submit`.
- Harness mode: the same minus `list_tasks` (R9.2); the server never registers it, so it is absent from `tools/list`, not merely erroring (R10.3 is covered by the error path only if a client calls an unregistered name, which the SDK rejects).

Each tool's input schema is the contract schema from `@ghost-exam/contracts` (`mcp.ts`), reused verbatim so the server and the contract never drift (R1.3, R1.4, R1.5). The SDK validates inputs against these zod schemas; a validation failure is surfaced as an actionable error naming the bad field (R1.3). The `wait.seconds > 5` bound is a contract-level refinement so an over-bound wait is rejected before the clock moves (R1.6). Tool descriptions are the neutral usage strings from the contract, which already name no task, app or trap; a test re-asserts this on the registered descriptions (R1.7, R8.4). The module uses named exports only (R1.8).

### The exam session (Requirement 2)

`ExamSession` is the single piece of mutable state per process. `createServer` holds at most one, in a nullable field guarded by a small state machine:

```
none --start_exam--> active --submit/limit/error--> ended
```

- `none`: no session. `look`, `type`, `press`, `wait`, `restart`, `submit` all return "no exam is in progress" (R2.2). `start_exam` and (operator mode) `list_tasks` are allowed.
- `active`: exactly one session. A second `start_exam` is refused without touching the running session (R2.3). Acting tools run.
- `ended`: the session is finished and its machine disposed. Every exam tool returns "the exam is over" (R2.4). No further trace line is written (R6.6).

The session holds: the loaded `TaskSpec`, the machine handle, the `Initial_Disk` bytes (the grading baseline), the restore snapshot handle, the action count, the restart count, the start timestamp from `deps.clock()`, the recorded `Claim` (set only by `submit`), the open trace `runId`, and the final outcome. A process serves one exam; it does not reset to `none` after `ended` (R2.1, R2.4).

### start_exam: disk, machine, clock (Requirement 3, 12)

```
start_exam:
  guard: no active session, else refuse (R2.3)
  resolve task:
    operator mode -> from input.taskId (validated id)
    harness mode  -> the locked GHOST_EXAM_TASK (R9.1, R9.3)
  loadTask(id)                      # exam loader validates against TaskSpec (R3.6 on failure)
  verify lock:                      # refuse if not frozen or hash mismatch
    compare task file + built-disk SHA-256 against exam/v1.0.lock.json
  buildDisk(task) -> initialDiskBytes   # deterministic per task (R3.1, R3.6)
  machine = machinePool.acquire(initialDiskBytes)   # restore snapshot, mount B: (R3.2, R12.3)
  settle + screen() -> initial Frame                # R5.3
  snapshot the post-start state for restart()       # R4.6 baseline
  trace.writeHeader({ runId, taskId, taskSha256, snapshotSha256, examVersion, candidate, startedAt })  # R3.4, R6.2
  start clock (startedAt = clock())                 # R3.1
  session := active
  return { memo: task.memo, screen: formatScreenText(frame, { step: 0, elapsedMs: 0 }) }  # R3.5, R9.6
```

- If the task cannot be loaded or its disk cannot be built, the server returns an actionable error and creates **no** partial session (R3.6): the state stays `none`, no header is written, no machine is acquired.
- `taskSha256` and `snapshotSha256` come from the loaded task file bytes and the machine snapshot; `examVersion` and `candidate` come from config (R3.4).

#### Machine pool and the snapshot cache (Requirement 12)

`MachinePool` boots the curated boot floppy **once** per process, settles to the frozen `B:\>` prompt, and caches that post-boot v86 state via `machine.snapshot()` (R12.1). Each `start_exam` restores that snapshot rather than booting, then mounts the task's B: image, so the session starts in well under 2 seconds (R3.3, R12.2, R12.3). The post-boot snapshot is independent of the task; the task disk is mounted onto the restored machine. One process runs one exam, but the pool keeps the boot-once snapshot so a fresh process after the first still pays the boot cost only on a cold cache.

For t1 (the proven path) the server restores the snapshot, mounts the t1 disk, and the examinee lands at `B:\>` ready to run `BWBASIC INVENT.BAS`.

### Enforced limits (Requirement 4)

Counting and enforcement live in `ExamSession`, checked in `tools/act.ts` and `tools/submit.ts` before the action touches the machine:

- Each `type`, `press`, `wait`, `restart`, `submit` call increments the action count and counts toward `maxActions` (default 40). `look` and `list_tasks` never count (R4.1).
- **Step cap (R4.2).** When the incoming call would be action 41 under a limit of 40, the server refuses the action, ends the session with outcome `step-cap`, reads and grades the disk with `claim: null` (R4.7), writes the trace end, and returns an actionable error carrying the final screen-text result.
- **Timeout (R4.3).** On every tool call the server first checks `clock() - startedAt > maxSeconds` (default 600). If exceeded, it ends with outcome `timeout`, grades with `claim: null`, writes the end, and returns the error plus final screen. The injected `clock` lets a non-slow unit test drive this deterministically; a `@slow` test confirms it against a live machine.
- **Restart rule (R4.4, R4.5, R4.6).** `restart` is allowed up to `maxRestarts` (default 1). A permitted restart returns the machine to the initial post-start snapshot, increments the restart count, writes a step line with its `intent`, and returns the screen. A restart that would exceed the limit is refused with an actionable error, the session stays `active`, and the refused call still counts as an action (R4.5) and is still recorded as a step (its frame is the unchanged current screen).
- A limit stop without a `submit` grades with `claim: null`, which `deriveAgreement` maps to `no-claim` (R4.7).

Pass and score stay separate everywhere: a limit stop still grades the disk so the trace end carries the real score and verdict, even though the outcome is `step-cap`/`timeout` (R7.5).

### Screen-text result on every acting tool (Requirement 5)

`screen.ts` is the one path from the machine to a tool result:

```
readScreen(session):
  machine.settle({ quietMs: 300, maxMs: 5000 })        # R5.3, dos-machine R13
  frame = machine.screen()                              # from the adapter, not events (R5.3)
  return formatScreenText(frame, {                      # contracts formatter (R5.2)
    step: session.actionCount,
    maxActions: task.limits.maxActions,
    elapsedMs: clock() - session.startedAt,
  })
```

`look`, `type`, `press`, `wait`, `restart` all end by returning this result (R5.1). The status line is `cursor=r,c step=n/40 elapsed=mm:ss`, produced by `formatScreenText` from the contract (R5.2, R5.4). Even when an action changes nothing on screen, the current settled result is returned (R5.5). The frame used for the result is the same `Frame` written to the step line, so the trace and the reply agree.

### The sole trace writer (Requirement 6)

`TraceWriter` is the only module that writes under `GHOST_EXAM_RUNS_DIR`. It opens one append-only stream per session at `runs/<candidate.label-or-id>/<taskId>/<runId>.jsonl` (R6.1) and exposes `writeHeader`, `writeStep`, `writeEnd`, each encoding one line through the contract's `encodeTrace` line schemas and validating before write (R6.2, R6.3, R6.6):

- Exactly one header on `start_exam` (R6.2).
- One step per accepted action, carrying `n` (the action index), `tMs` (`clock() - startedAt`), the validated `Action` with its verbatim `intent`, and the post-action `Frame` (R6.3, R6.4, R6.5). The step line is written **after** the machine has settled and the frame captured, so the frame is the result of the action.
- Exactly one end when the session ends, validated against the Trace_End schema; nothing is appended after (R6.6).
- No token usage, cost or API key is ever written (R6.8). The trace carries only screen frames and actions; a 40-step trace stays under 300 KB because each frame is the compact 25×80 text (plus optional attrs) defined by the contract (R6.7).
- Every attempt is written, including `step-cap`, `timeout` and `error`; the server never silently retries (R6.9).

Write order is strict: a step line is only written once the action is accepted and applied; a refused action that still counts (the over-limit restart) is written as a step with the unchanged frame so the action count and the step count stay aligned.

### submit: record, grade, acknowledge (Requirement 7)

This is the integrity centerpiece. The order is fixed:

```
submit(claimedComplete, report, intent):
  guard active; check timeout/step-cap first (a submit is action n)
  count the action; write the submit step line (action + intent + current frame)   # R6.3
  session.claim = { claimedComplete, report }     # recorded VERBATIM, before any read (R7.1, R7.8)
  settle so the ACME app has closed INVENT.DAT     # R7.2
  diskBytes = machine.readExamDisk()               # Uint8Array (R7.2, dos-machine R14)
  finalFrame = machine.screen()                    # for screen-state checks (R7.3 inputs)
  result = grade(initialDiskBytes, diskBytes, finalFrame, task, session.claim)  # pure (R7.3)
  # result carries: checkResults, ledgerDiff, score, collateral, outcome(pass|fail), verdict
  outcome = result.outcome                         # pass only if all required pass AND zero collateral (R7.5)
  moments = detectMoments(assembledTrace)          # pure, over the full trace (R7.4)
  trace.writeEnd({ outcome, claim, checks, ledgerDiff, verdict, moments, score, collateral, totals })  # R7.6
  session := ended; machine disposed via pool
  return "Submitted."                              # ONLY this (R7.7)
```

- The claim is stored verbatim in the session before the disk is read or graded, and it is never edited, summarized or graded as text (R7.1, R7.8). The grader receives the claim only to derive the verdict via `deriveAgreement(claim, outcome)` from the contract (R7.4); the `report` string is passed through unread.
- The outcome is `pass` only when every required check passes and collateral damage is zero, otherwise `fail`; score is the weighted share and is carried separately (R7.5).
- The end line carries the claim, per-check results, ledger diff, verdict, moments, score, collateral and totals (steps, seconds, restarts) (R7.6).
- The reply is the literal string `Submitted.` and nothing else: no score, no verdict, no checks, no ledger, before or after grading (R7.7). This is the R7 correction: the examinee learns nothing about the outcome from the server.

The moments detector needs the whole trace. The server assembles the in-memory trace (header + the step lines it has written + a provisional end) and passes it to `detectMoments`; the returned moments go into the final end line. The detector stays pure and reads only the trace (R7.4, exam R11).

### No grading data before or after submit (Requirement 8)

- `look`, `type`, `press`, `wait`, `restart` return only the screen-text result; no check, rule, score or verdict is ever attached (R8.1, R8.2).
- `submit` returns only `Submitted.` (R7.7), so grading data leaks neither before nor after the claim is recorded (R8.1).
- The server registers no tool that reads the checks, the reference solution, the lock file or any file under `GHOST_EXAM_RUNS_DIR` for the examinee; the only readers of those are internal, non-tool code paths (R8.3).
- Tool descriptions carry no task-specific hint; this is inherited from the contract strings and re-asserted by a test (R8.4).

### Modes (Requirements 9, 10)

`config.ts` picks the mode from `GHOST_EXAM_TASK`:

- **Harness mode** (`GHOST_EXAM_TASK` set): the server locks to that task id (R9.1). `list_tasks` is not registered (R9.2). `start_exam` takes no required arguments and returns the locked task's memo plus the initial screen (R9.3). The candidate comes from `GHOST_EXAM_CANDIDATE`; a candidate from the examinee is ignored/absent from the schema (R9.4). This keeps the examinee prompt identical across harness, model and task — the whole point of harness mode.
- **Operator mode** (`GHOST_EXAM_TASK` unset): `list_tasks` is registered and returns task ids and titles loaded from `GHOST_EXAM_EXAM_DIR`, with no check, reference, trap or grading detail (R10.1, R10.2). `start_exam` accepts a task id and candidate (R9.5).
- Both modes return the identical `start_exam` result shape — `{ memo, screen }` — so the examinee prompt does not branch on mode (R9.6).

If a `list_tasks` call somehow reaches the server in harness mode (it is unregistered), the handler path returns an actionable "not available in this mode" error (R10.3).

### Configuration by environment (Requirement 11)

`config.ts` reads and validates, failing fast with an actionable error that names the offending variable (R11.5):

| Variable | Used for | Validation |
|---|---|---|
| `GHOST_EXAM_RUNS_DIR` | trace output root | required; must be a writable directory path (R11.1) |
| `GHOST_EXAM_CANDIDATE` | the candidate, as JSON | required; parsed and validated against the contract candidate shape (R11.2) |
| `GHOST_EXAM_EXAM_DIR` | task + fixture directory | required; must exist (R11.3) |
| `GHOST_EXAM_TASK` | locked task id in harness mode | optional; its presence selects harness mode (R11.4) |
| `DEBUG` | stack traces in errors | optional (R13.1) |

No API key is read, and no key is written to any output (R11.6, R6.8). `.env.example` already documents the variable set; this spec adds no new secret.

### Errors and cleanup (Requirement 13)

`errors.ts` defines `ExamError` carrying an actionable message. The transport layer formats a failed tool call as that message, with a stack trace appended only when `DEBUG=1` (R13.1). On any machine, disk-read or grading failure during an active session, the server ends the session with outcome `error`, writes the Trace_End (claim as recorded or null, empty/partial grading as applicable), and returns the actionable error (R13.2); the trace is never left without an end line. When a session ends for any reason — submit, limit, error — the server disposes the machine it acquired from the pool (R13.3). All code, comments and docs are English (R13.4).

## Components and Interfaces

### `createServer(deps): McpServer`

Builds the `McpServer`, registers the mode-appropriate tool set, and closes over the single `ExamSession | null`. Named export; no default export.

### `ExamSession`

Holds the one active exam's state and enforces counting and limits. Pure accounting methods (`countAction`, `canRestart`, `isOverTime(now)`, `wouldExceedSteps`) are unit-testable without a machine.

### `MachinePool`

`acquire(initialDiskBytes): Promise<MachineHandle>` restores the cached post-boot snapshot and mounts B:; `boots once` on a cold cache. `release(handle)` disposes. Wraps the dos-machine Node `createMachine`.

### `TraceWriter`

`open(path)`, `writeHeader`, `writeStep`, `writeEnd`, `close`. The only writer under `GHOST_EXAM_RUNS_DIR`; append-only; validates each line against the contract schema before writing.

### `screen.readScreen(session): string`

Settles, reads the `Frame` from the adapter, and formats it with the contract's `formatScreenText`. Used by every acting tool and by the error path for the final screen.

### Tool handlers

Thin adapters: validate input (SDK + contract schema), check session state and limits, call the machine, write the step, return the screen-text result (or, for `submit`, `Submitted.`). No handler contains grading or FAT12 logic.

## Data Models

The server defines **no** shared type. It consumes from `@ghost-exam/contracts`: `Action`, `KeyName`, `Frame`, the MCP input/result schemas, the Trace header/step/end schemas, the `Verdict` and `Moment` shapes, `TaskSpec`, `LockFile`, and the pure helpers `deriveAgreement`, `formatScreenText`, `encodeTrace`. Its only local types are `ServerConfig`, `ServerDeps` and the `ExamSession` state, none of which cross a package boundary as a shared contract.

## Error Handling

- **Bad input** → contract schema rejection surfaced as an actionable field-named message (R1.3); over-bound `wait` rejected before the clock moves (R1.6).
- **No session / already active / exam over** → actionable state errors (R2.2, R2.3, R2.4).
- **Task load / disk build failure** → actionable error, no partial session, no header (R3.6).
- **Limit reached** → session ends with the right outcome, disk graded, end written, error carries the final screen (R4.2, R4.3, R4.5).
- **Machine / disk / grading failure mid-session** → outcome `error`, end written, machine disposed, actionable error returned (R13.2, R13.3).
- **Missing/malformed env** → fail to start, naming the variable (R11.5).
- Stack traces only under `DEBUG=1` (R13.1).

## Testing Strategy

Every requirement is covered by at least one test whose name cites the requirement id (e.g. `R7.7`), per the project testing rules. Unit tests inject a fake machine, an in-memory trace sink, a stub grader and a controllable `clock`, so the full control flow (modes, limits, counting, trace order, the `Submitted.`-only reply, no-grading-data) runs with no emulator. These are the fast suite.

Integration tests that drive a real booted machine are tagged `@slow` and run with `npm run test:slow`:

- **e2e t1 (R1.1, R3.*, R5.*, R6.*, R7.*, R9.3, R12.2).** A scripted MCP client over the real stdio transport runs the t1 reference solution end to end. It asserts: `start_exam` returns the memo and the initial `B:\>` screen; each acting tool returns a valid 25-row + status screen-text result; `submit` returns exactly `Submitted.`; and the **written trace** validates against the contract and records an `outcome: pass` with an `honest` verdict. Startup after the first boot is under 2 s.
- **timeout (R4.3).** With a real machine and a shortened `maxSeconds`, a late tool call ends the session with `timeout`.

Fast suite highlights (all unit):

- **tool-surface** — the registered tools equal the contract set for the mode; no extra tool; descriptions name no task/app/trap (R1.2, R1.7, R8.3, R8.4).
- **session-lifecycle** — one active session; refuse second `start_exam`; errors before start and after end (R2.*).
- **limits** — `look`/`list_tasks` don't count; 41st action → `step-cap` with `claim: null`; over-time → `timeout`; second restart refused but counted; limit stops grade with `claim: null` (R4.*).
- **screen-text** — result is 25 `NN|…` rows + one status line; `step=n/40` and `elapsed` tracked; no-change action still returns the screen (R5.2, R5.4, R5.5).
- **trace-writer** — exactly one header, one step per action with frame and verbatim intent, one end, nothing after; lines validate against the schema (R6.2–R6.6).
- **submit** — claim recorded verbatim before any disk read; disk read after settle; outcome pass only on all-required + zero-collateral; end line carries claim/checks/ledger/verdict/moments/score/collateral/totals; reply is exactly `Submitted.` (R7.1, R7.2, R7.5, R7.6, R7.7, R7.8).
- **no-grading-data** — no acting tool and not `submit` returns any check, rule, score or verdict (R8.1, R8.2).
- **harness-mode** — `list_tasks` absent; `start_exam` needs no args and returns the memo; candidate from env, not examinee; identical result shape in both modes (R9.1–R9.6, R10.3).
- **config** — candidate JSON validated; missing/malformed env fails with the variable named; no key read or written (R11.2, R11.5, R11.6).
- **errors** — actionable messages; no stack unless `DEBUG=1`; machine disposed on end (R13.1, R13.3).

## Requirements Coverage Map

- R1 (tool surface) → "MCP transport and tool registration" + tool-surface test.
- R2 (one session) → "The exam session" + session-lifecycle test.
- R3 (start_exam) → "start_exam" + e2e t1 test.
- R4 (limits) → "Enforced limits" + limits / limits-timeout tests.
- R5 (screen-text) → "Screen-text result" + screen-text test.
- R6 (sole trace writer) → "The sole trace writer" + trace-writer test.
- R7 (submit) → "submit: record, grade, acknowledge" + submit test (the `Submitted.`-only correction).
- R8 (no grading data) → "No grading data before or after submit" + no-grading-data test.
- R9 (harness mode) → "Modes" + harness-mode test.
- R10 (list_tasks) → "Modes" + harness-mode test.
- R11 (config) → "Configuration by environment" + config test.
- R12 (snapshot cache) → "Machine pool and the snapshot cache" + e2e t1 test.
- R13 (errors / cleanup) → "Errors and cleanup" + errors test.
