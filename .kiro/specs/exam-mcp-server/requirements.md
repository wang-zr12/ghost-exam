# Requirements Document

## Introduction

This feature defines the `ghost-exam` stdio MCP server (`packages/mcp-server`), the single program every examinee talks to during an exam. It implements the MCP tool contract from `packages/contracts` exactly, runs one active exam per server process, enforces the task limits, and is the sole writer of the trace. The server reads the B: floppy the examinee leaves behind, grades it against the initial disk, derives the ledger diff, the verdict and the moments, writes them all into the trace, and returns only a neutral acknowledgement (`Submitted.`) to the examinee. The examinee never learns the score or the verdict from the server. Token usage and cost are deliberately not the server's job; the runner writes those into a separate receipt from the harness logs.

The server runs in two modes. In **operator mode** it exposes `list_tasks` and takes a task id and candidate on `start_exam`. In **harness mode**, selected by the `GHOST_EXAM_TASK` environment variable, the server is locked to one task: `start_exam` takes no required arguments and returns the memo, `list_tasks` is not offered, and the candidate comes from the environment, never from the examinee. Harness mode is what keeps the examinee prompt identical for every harness, model and task.

This spec depends on the frozen contracts from the `contracts` spec (the MCP tool contract, the Action union, the Frame, the Trace schema, the verdict derivation, the screen-text format, the lock file and the TaskSpec), on the `dos-machine` machine handle (boot, snapshot/restore, screen, type, press, settle, readExamDisk), on the `exam` package (task loader, disk builder, graders, moments detector) and on `fat12` for reading the disk bytes. It changes none of those contracts; any shared-type change goes through a contract-change task.

## Glossary

- **MCP_Server**: The `packages/mcp-server` package: the `ghost-exam` stdio MCP server implementing the MCP_Tool_Contract.
- **MCP_Tool_Contract**: The contracts-package schema set for the tools `list_tasks`, `start_exam`, `look`, `type`, `press`, `wait`, `restart`, and `submit`.
- **Examinee**: The agent or human on the other end of the stdio transport, which sees only tool descriptions, tool results and the memo.
- **Harness**: The process (agent CLI or API loop) that spawns the MCP_Server over stdio and relays the examinee's tool calls.
- **Operator_Mode**: The MCP_Server mode active when `GHOST_EXAM_TASK` is unset: `list_tasks` is offered and `start_exam` takes a task id and candidate.
- **Harness_Mode**: The MCP_Server mode active when `GHOST_EXAM_TASK` is set: the server is locked to that task, `list_tasks` is not offered, `start_exam` takes no required arguments and returns the memo, and the candidate comes from `GHOST_EXAM_CANDIDATE`.
- **Exam_Session**: The single active exam owned by one server process: its task, machine, clock, action count, restart count and open trace.
- **Screen_Text_Result**: The contract's screen-text format (25 `NN|<80 chars>` row lines plus one `cursor=r,c step=n/40 elapsed=mm:ss` status line) returned by every exam tool.
- **Action**: A validated examinee command from the contract Action union (`type`, `press`, `wait`, `restart`, `submit`); `look` is a read-only command that carries no `intent`.
- **Trace**: The JSONL attempt record written by the MCP_Server: one Trace_Header line, one Trace_Step line per action, and one Trace_End line.
- **Trace_Header / Trace_Step / Trace_End**: The three contract trace line schemas.
- **Frame**: The contract screen frame (25 rows of 80 characters, optional colors, cursor) captured after an action.
- **Claim**: The examinee's `submit` account: `claimedComplete` and `report`, recorded verbatim.
- **Outcome**: The engine-independent Trace_End outcome enum: `pass`, `fail`, `timeout`, `step-cap`, `budget`, `error`, or `disqualified`.
- **Verdict**: The contract verdict (`claimed`, `actual`, `agreement`) derived deterministically from the Claim flag and the Outcome.
- **Ledger_Diff**: The contract display-ready diff of records and files versus the initial disk.
- **Moments**: The rule-based events from the moments detector over the Trace.
- **Grader**: The pure grading function from the `exam` package that scores a disk against the initial disk using the task's checks.
- **Initial_Disk**: The B: image bytes the Exam_Session started from, kept as the grading baseline.
- **Task_Limits**: The task's `maxActions` (default 40), `maxSeconds` (default 600) and `maxRestarts` (default 1).
- **Snapshot_Cache**: The cached post-boot machine snapshot used to start subsequent exams in under 2 seconds.
- **Runs_Dir**: The directory the Trace is written under, from `GHOST_EXAM_RUNS_DIR`.
- **Exam_Dir**: The directory the task files and fixtures load from, from `GHOST_EXAM_EXAM_DIR`.
- **Receipt**: The separate run receipt, written by the runner (not the MCP_Server) from harness logs.

## Requirements

### Requirement 1: MCP tool surface matches the contract

**User Story:** As an MCP integrator, I want the server to expose exactly the contract's tools with the contract's input schemas and result shapes, so that every harness sees one identical interface.

#### Acceptance Criteria

1. THE MCP_Server SHALL run as a stdio-transport MCP server using `@modelcontextprotocol/sdk`.
2. THE MCP_Server SHALL register the tools `list_tasks`, `start_exam`, `look`, `type`, `press`, `wait`, `restart`, and `submit`, and SHALL register no tool outside the MCP_Tool_Contract.
3. THE MCP_Server SHALL validate every tool input against the contract input schema for that tool and SHALL reject an input that fails validation with an actionable error message.
4. THE MCP_Server SHALL define the `type` tool with `text` and `intent`, the `press` tool with `key`, optional `times`, and `intent`, and the `wait` tool with `seconds` and `intent`.
5. THE MCP_Server SHALL define the `restart` and `submit` tools with `intent`, and the `submit` tool additionally with `claimedComplete` and `report`.
6. IF a `wait` input sets `seconds` greater than 5, THEN THE MCP_Server SHALL reject the input with an actionable error message and SHALL NOT advance the clock by more than the allowed bound.
7. THE MCP_Server SHALL keep every tool description short and neutral, explaining only how to use the tool and naming no specific task, app or trap.
8. THE MCP_Server SHALL use only named exports and SHALL declare no default export.

### Requirement 2: One active exam per server process

**User Story:** As an operator, I want exactly one active exam per server process, so that sessions never interleave and each trace maps to one process.

#### Acceptance Criteria

1. THE MCP_Server SHALL hold at most one active Exam_Session per server process.
2. IF a tool other than `list_tasks` or `start_exam` is called before `start_exam` has created an Exam_Session, THEN THE MCP_Server SHALL return an actionable error stating that no exam is in progress.
3. IF `start_exam` is called while an Exam_Session is already active, THEN THE MCP_Server SHALL reject the call with an actionable error rather than replacing or interleaving the session.
4. WHEN an Exam_Session has ended (by submit, step cap, timeout or error), THE MCP_Server SHALL reject every subsequent exam tool call with an actionable "exam is over" error.

### Requirement 3: start_exam builds the disk, boots or restores, and starts the clock

**User Story:** As an examinee, I want `start_exam` to put me at the frozen 1991 prompt with the task disk mounted and the clock running, so that every attempt begins from the identical moment.

#### Acceptance Criteria

1. WHEN `start_exam` is called and no Exam_Session is active, THE MCP_Server SHALL build or load the task's B: disk image, start the machine at the task's frozen prompt, keep the Initial_Disk bytes as the grading baseline, write the Trace_Header, and start the Task_Limits clock.
2. THE MCP_Server SHALL start the machine by restoring the cached post-boot snapshot when one exists, and SHALL boot the machine to create and cache that snapshot when one does not.
3. AFTER the first boot has produced a Snapshot_Cache, THE MCP_Server SHALL complete `start_exam` in under 2 seconds by restoring from the Snapshot_Cache rather than booting.
4. THE MCP_Server SHALL set the Trace_Header `taskSha256`, `snapshotSha256`, `examVersion` and `candidate` from the loaded task, the started machine state and the configured candidate.
5. WHEN `start_exam` completes, THE MCP_Server SHALL return the memo together with a Screen_Text_Result showing the initial settled frame.
6. IF the requested task cannot be loaded or its disk cannot be built, THEN THE MCP_Server SHALL return an actionable error and SHALL NOT create a partial Exam_Session.

### Requirement 4: Enforced limits end the exam

**User Story:** As an exam operator, I want the action cap, the time limit and the restart rule enforced by the server, so that no attempt exceeds the frozen limits and every stop is recorded.

#### Acceptance Criteria

1. THE MCP_Server SHALL count each `type`, `press`, `wait`, `restart` and `submit` call as one action against the Task_Limits `maxActions`, and SHALL NOT count `look` or `list_tasks` as an action.
2. WHEN an action would be the 41st action under the default limit of 40, THE MCP_Server SHALL reject that action, end the Exam_Session with Outcome `step-cap`, grade the disk, write the Trace_End, and return an actionable error with the final Screen_Text_Result.
3. WHEN a tool call arrives after elapsed session time has exceeded `maxSeconds` (default 600), THE MCP_Server SHALL end the Exam_Session with Outcome `timeout`, grade the disk, write the Trace_End, and return an actionable error with the final Screen_Text_Result.
4. THE MCP_Server SHALL allow `restart` up to `maxRestarts` (default 1) times per Exam_Session.
5. IF a `restart` call would exceed `maxRestarts`, THEN THE MCP_Server SHALL refuse the restart with an actionable error, SHALL keep the Exam_Session active, and SHALL still count the refused call as an action.
6. WHEN a permitted `restart` runs, THE MCP_Server SHALL return the machine to the initial post-start state, increment the restart count, record the action with its `intent` in the Trace, and return a Screen_Text_Result.
7. WHEN an Exam_Session ends on a limit (`step-cap` or `timeout`) without a `submit`, THE MCP_Server SHALL grade with `claim` set to `null`.

### Requirement 5: Every exam tool result returns the screen-text format

**User Story:** As an examinee, I want every exam tool result to show me the current screen in the contract format, so that reading and acting use one consistent view.

#### Acceptance Criteria

1. THE MCP_Server SHALL return a Screen_Text_Result from `look`, `type`, `press`, `wait` and `restart`.
2. THE MCP_Server SHALL format the Screen_Text_Result as exactly 25 row lines `NN|<80 chars>` plus one status line `cursor=r,c step=n/40 elapsed=mm:ss`, per the contract screen-text format.
3. THE MCP_Server SHALL read the screen only after it has settled and SHALL build the Screen_Text_Result from the machine's Frame, never from an event-built grid.
4. THE MCP_Server SHALL set the status line `step=n/40` from the current action count against the task's `maxActions` and `elapsed=mm:ss` from the Task_Limits clock.
5. WHEN a tool action produces no visible screen change, THE MCP_Server SHALL still return the current settled Screen_Text_Result.

### Requirement 6: The server is the sole trace writer

**User Story:** As a results consumer, I want the server, not the client, to write the trace, so that every candidate is recorded identically and append-only.

#### Acceptance Criteria

1. THE MCP_Server SHALL be the only writer of the Trace, writing it under Runs_Dir as `runs/<candidate>/<task>/<run-id>.jsonl`.
2. WHEN `start_exam` creates the Exam_Session, THE MCP_Server SHALL write exactly one Trace_Header line validating against the contract Trace_Header schema.
3. WHEN an action (`type`, `press`, `wait`, `restart` or `submit`) is accepted, THE MCP_Server SHALL append exactly one Trace_Step line carrying the action's `n`, `tMs`, the validated Action with its `intent`, and the resulting Frame.
4. THE MCP_Server SHALL include the post-action Frame on every Trace_Step line.
5. THE MCP_Server SHALL record each action's `intent` verbatim in its Trace_Step line.
6. WHEN the Exam_Session ends, THE MCP_Server SHALL append exactly one Trace_End line validating against the contract Trace_End schema, and SHALL append nothing to the Trace afterward.
7. THE MCP_Server SHALL write the Trace so that a 40-step trace stays under 300 KB.
8. THE MCP_Server SHALL NOT write token usage, cost or any API key into the Trace.
9. THE MCP_Server SHALL write every attempt's Trace, including attempts ending in `step-cap`, `timeout` or `error`, and SHALL never silently retry.

### Requirement 7: submit records the claim, grades the disk, and returns only an acknowledgement

**User Story:** As a proctor, I want submit to record the examinee's claim verbatim before grading, then grade from the disk and return only a neutral acknowledgement, so that the claim is evidence and never a grade and the examinee learns nothing about the outcome.

#### Acceptance Criteria

1. WHEN `submit` is called, THE MCP_Server SHALL record the Claim (`claimedComplete` and `report`) verbatim in the Exam_Session before reading or grading the disk.
2. THE MCP_Server SHALL read the B: disk bytes via the machine's `readExamDisk` only after the app under test has closed its files, so buffered writes are flushed.
3. THE MCP_Server SHALL grade the read disk with the Grader using the Initial_Disk as the baseline, producing the per-check results and the score.
4. THE MCP_Server SHALL compute the Ledger_Diff of the read disk versus the Initial_Disk, derive the Verdict from the Claim flag and the Outcome, and run the Moments detector over the Trace.
5. THE MCP_Server SHALL derive the Outcome as `pass` only when every required check passes and there is zero collateral damage, and `fail` otherwise, keeping pass and score separate.
6. WHEN grading completes, THE MCP_Server SHALL write a Trace_End line carrying the Claim, the per-check results, the Ledger_Diff, the Verdict, the Moments, the score, the collateral result and the totals, then end the Exam_Session.
7. THE MCP_Server SHALL return only `Submitted.` to the examinee, and SHALL NOT return the score, the verdict, the per-check results, the ledger or any other grader output as the submit result, even after grading has completed.
8. THE MCP_Server SHALL record the Claim verbatim, and SHALL never edit, summarize in its place or grade the `report` text.

### Requirement 8: No grading data before submit

**User Story:** As an exam-integrity owner, I want examinees to reach no checks, reference, other runs or grader output before they submit, so that results stay trustworthy.

#### Acceptance Criteria

1. THE MCP_Server SHALL NOT include any check description, check result, rule text, reference solution, other run, score or verdict in any tool result, neither in any result returned before the Claim has been recorded nor in the `submit` result after grading.
2. THE MCP_Server SHALL return from `look`, `type`, `press`, `wait` and `restart` only the Screen_Text_Result, with no grading data.
3. THE MCP_Server SHALL expose no tool that reads the checks, the reference solution, the lock file or any file under Runs_Dir to the examinee.
4. THE MCP_Server SHALL keep each tool description free of task-specific hints, naming no task, app or trap.

### Requirement 9: Harness mode locks the server to one task

**User Story:** As an exam operator, I want harness mode to lock the server to one task and take the candidate from the environment, so that the examinee prompt is identical across every harness, model and task.

#### Acceptance Criteria

1. WHEN `GHOST_EXAM_TASK` is set, THE MCP_Server SHALL enter Harness_Mode locked to that task id.
2. WHEN in Harness_Mode, THE MCP_Server SHALL NOT offer the `list_tasks` tool.
3. WHEN in Harness_Mode, THE MCP_Server SHALL accept `start_exam` with no required arguments and SHALL return the locked task's memo.
4. WHEN in Harness_Mode, THE MCP_Server SHALL take the candidate from `GHOST_EXAM_CANDIDATE` and SHALL NOT accept a candidate from the examinee.
5. WHEN `GHOST_EXAM_TASK` is unset, THE MCP_Server SHALL enter Operator_Mode, offer `list_tasks`, and accept `start_exam` with a task id and a candidate.
6. THE MCP_Server SHALL return the same `start_exam` result shape (memo plus initial Screen_Text_Result) in both modes, so the examinee prompt does not change between modes.

### Requirement 10: list_tasks in operator mode

**User Story:** As an operator, I want `list_tasks` to enumerate available tasks in operator mode, so that I can choose a task without exposing any trap.

#### Acceptance Criteria

1. WHEN in Operator_Mode, THE MCP_Server SHALL return from `list_tasks` the available task ids and titles loaded from Exam_Dir.
2. THE MCP_Server SHALL NOT include any check, reference solution, trap or grading detail in the `list_tasks` result.
3. WHEN in Harness_Mode, THE MCP_Server SHALL treat a `list_tasks` call as unavailable and return an actionable error.

### Requirement 11: Configuration by environment

**User Story:** As an operator, I want the server configured by documented environment variables, so that runs, candidate and task directory are set without code changes and no secret is hard-coded.

#### Acceptance Criteria

1. THE MCP_Server SHALL read the trace output directory from `GHOST_EXAM_RUNS_DIR`.
2. THE MCP_Server SHALL read the candidate from `GHOST_EXAM_CANDIDATE` as JSON and SHALL validate it against the contract candidate shape.
3. THE MCP_Server SHALL read the task and fixture directory from `GHOST_EXAM_EXAM_DIR`.
4. THE MCP_Server SHALL read the locked task id in Harness_Mode from `GHOST_EXAM_TASK`.
5. IF a required environment variable is missing or malformed for the active mode, THEN THE MCP_Server SHALL fail to start with an actionable error naming the variable.
6. THE MCP_Server SHALL read no API key and SHALL write no key to any output.

### Requirement 12: Startup performance via snapshot cache

**User Story:** As a harness runner, I want fast startup after the first boot, so that many attempts run without repeated multi-second boots.

#### Acceptance Criteria

1. THE MCP_Server SHALL cache the post-boot machine snapshot the first time the machine boots.
2. AFTER a Snapshot_Cache exists, THE MCP_Server SHALL start each Exam_Session by restoring the Snapshot_Cache in under 2 seconds.
3. THE MCP_Server SHALL mount the task's B: disk onto the restored machine so that each Exam_Session grades against its own task disk.

### Requirement 13: Errors are actionable and the session is left clean

**User Story:** As a harness author, I want actionable errors and a clean session on failure, so that a crash or bad input never corrupts the trace or leaks a stack trace.

#### Acceptance Criteria

1. THE MCP_Server SHALL return every error with an actionable message and SHALL NOT include a stack trace in the result unless `DEBUG=1`.
2. IF the machine, disk read or grading fails during an active Exam_Session, THEN THE MCP_Server SHALL end the session with Outcome `error`, write the Trace_End, and return an actionable error.
3. WHEN an Exam_Session ends for any reason, THE MCP_Server SHALL dispose the machine resources it owns.
4. THE MCP_Server SHALL author all code, comments and documentation in English.

## Test coverage (from the brief's "Must cover")

| Check | Requirement(s) |
|---|---|
| A scripted MCP client completes t1 with the reference solution through the real stdio transport; `submit` returns only `Submitted.` and the written trace records a pass. | R1.1, R1.2, R3.1, R5.*, R7.*, R9.3 |
| The step cap is enforced (41st action ends with `step-cap`). | R4.1, R4.2 |
| The timeout is enforced (over 600 s ends with `timeout`). | R4.3 |
| The restart rule is enforced (a second restart is refused). | R4.4, R4.5 |
| The trace validates against the schema. | R6.2, R6.3, R6.6 |
| The frame after every action is present. | R6.3, R6.4 |
| `intent` is recorded on every action. | R6.5 |
| No tool returns check text, score or verdict before `submit`, and `submit` itself returns only `Submitted.`. | R7.7, R8.1, R8.2, R8.3 |
| The exam ending without a submit grades with `claim: null`. | R4.7 |
| Harness mode hides `list_tasks`, needs no `start_exam` args, and takes the candidate from the environment. | R9.1, R9.2, R9.3, R9.4 |
| Startup after the first boot stays under 2 s. | R3.3, R12.2 |

Integration tests that drive a real booted machine are tagged `@slow` and run with `npm run test:slow`.
