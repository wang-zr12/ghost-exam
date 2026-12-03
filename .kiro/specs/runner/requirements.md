# Requirements Document

## Introduction

This feature is the `ghost-exam` CLI in `packages/runner`: the tool that drives exam attempts, replays traces, aggregates results, and verifies the freeze lock. Its primary job is to run **real agent harnesses headless** against the ghost-exam MCP server, one attempt at a time, under exam-integrity rules. The examinees are the Claude Code, Codex and Kiro command-line agents, each signed in with the user's own subscription, so the default benchmark needs no API key; a raw-API loop is an optional second tier guarded by `GHOST_EXAM_BUDGET_USD`.

Each attempt runs in an empty temporary workspace outside the repo, with only the ghost-exam MCP tools enabled, launched with the one versioned examinee prompt that is identical for every harness and task. The MCP server (not the CLI) writes the Trace; the CLI writes the Receipt next to it, parsing the harness's raw log for the reported model, token usage, API-equivalent cost and a tool audit that disqualifies any attempt which called a non-ghost-exam tool. The CLI refuses to run any task that is not frozen in `exam/v1.0.lock.json` with matching hashes, except `pilot`, which needs no lock and writes to `runs/pilot/`. This lets the hero task t1 be frozen and fully run while the other tasks are still being built.

The runner leads with t1. Its reliability features (per-harness concurrency, rate-window back-off, resumable batches) and its honesty features (every attempt recorded, infrastructure errors excluded from rates and counted) exist so that the committed dataset under `runs/` can be trusted as the single source of every number the site and README show.

## Glossary

- **Runner**: The `packages/runner` workspace package that provides the `ghost-exam` CLI.
- **CLI**: The `ghost-exam` command-line interface exposing the subcommands `run`, `replay`, `pilot`, `index`, and `verify-lock`.
- **Harness**: One agent command-line tool that the Runner launches as the examinee: `claude-code`, `codex`, or `kiro`; plus the optional raw-API loop `api`.
- **Candidate**: The identity recorded for an attempt, composed of a Harness and a model id (for example `codex/gpt-6-luna`); humans and the fake harness are also Candidates.
- **Attempt**: One headless run of one Harness against one task, producing exactly one Trace and one Receipt.
- **Examinee_Prompt**: The single versioned prompt file `packages/runner/prompts/examinee-v1.md`, identical for every Harness and task, that instructs the examinee how to sit the exam.
- **MCP_Server**: The ghost-exam stdio MCP server package that exposes the exam tools and writes the Trace.
- **Ghost_Exam_Tools**: The MCP tools `list_tasks`, `start_exam`, `look`, `type`, `press`, `wait`, `restart`, and `submit` defined by the MCP tool contract.
- **Temp_Workspace**: An empty temporary directory created outside the repository for one Attempt, holding only the Harness's MCP and agent configuration and no repository files.
- **Trace**: The JSONL attempt record written by the MCP_Server, as defined by the contracts `Trace` schema.
- **Receipt**: The `<runId>.receipt.json` file the Runner writes next to the Trace, as defined by the contracts `Receipt` schema.
- **Raw_Log**: The Harness's unparsed stdout/stderr output, saved under `runs-raw/`.
- **Tool_Audit**: The Runner's scan of the Raw_Log for tool calls, counting any call that is not a Ghost_Exam_Tool.
- **Price_Table**: The contracts `PriceTable` mapping a model id to per-million-token USD prices with a source and an as-of date.
- **Lock_File**: `exam/v1.0.lock.json`, the frozen per-task hashes defined by the contracts `Lock_File` schema.
- **Index_File**: `runs/index.json`, the aggregate dataset the `index` subcommand builds from all committed Traces and Receipts.
- **Infrastructure_Error**: An Attempt that dies before the examinee's first action (rate limit, expired login, crash), recorded with outcome `error` and excluded from rates.
- **Fake_Harness**: A test harness script that replays t1's reference actions over MCP with no network, used to drive the full pipeline.
- **Candidate_Dir**: The directory `runs/<candidate>/<task>/` under which an Attempt's Trace and Receipt are stored (or `runs/pilot/<candidate>/<task>/` for pilot Attempts).

## Requirements

### Requirement 1: CLI surface and subcommands

**User Story:** As an operator, I want a single `ghost-exam` CLI with clear subcommands and flags, so that I can run, replay, aggregate and verify exam attempts from one tool.

#### Acceptance Criteria

1. THE Runner SHALL expose a `ghost-exam` CLI with the subcommands `run`, `replay`, `pilot`, `index`, and `verify-lock`.
2. THE Runner SHALL accept on `run` the flags `--harness` constrained to one of `claude-code`, `codex`, `kiro`, or `api`; `--model <id>`; `--tasks` accepting a comma-separated task id list or `all`; `--runs <N>`; and `--concurrency <K>`.
3. THE Runner SHALL accept on `pilot` the same flags as `run`.
4. THE Runner SHALL accept on `replay` a trace path argument and an optional `--speed` flag.
5. THE Runner SHALL default `--concurrency` to 2 when the flag is omitted.
6. IF a required flag is missing or a flag value is outside its allowed set, THEN THE Runner SHALL exit non-zero with an actionable message and SHALL print no stack trace unless `DEBUG=1` is set in the environment.
7. WHEN the CLI is invoked with `--help` or a subcommand with `--help`, THE Runner SHALL print the subcommands, flags, and defaults.
8. THE Runner SHALL author all CLI help text, messages, and code in English.

### Requirement 2: Isolated attempt workspace

**User Story:** As an exam-integrity owner, I want each attempt to run in an empty workspace outside the repo with only the ghost-exam tools, so that the examinee cannot read reference solutions, graders, or any repository file.

#### Acceptance Criteria

1. WHEN the Runner starts an Attempt, THE Runner SHALL create an empty Temp_Workspace outside the repository directory tree.
2. THE Runner SHALL place in the Temp_Workspace only the Harness's MCP and agent configuration and no repository file.
3. THE Runner SHALL configure the Harness's MCP server entry to point at the built ghost-exam MCP_Server by absolute path.
4. THE Runner SHALL set the environment variables `GHOST_EXAM_TASK`, `GHOST_EXAM_CANDIDATE`, and `GHOST_EXAM_RUNS_DIR` for the launched Harness.
5. THE Runner SHALL launch the Harness with the Temp_Workspace as its current working directory.
6. THE Runner SHALL enable only the Ghost_Exam_Tools for the examinee and SHALL disable every built-in Harness tool.
7. THE Runner SHALL NOT copy any Harness authentication file, credential, or login token into the Temp_Workspace.
8. WHEN the Attempt ends, THE Runner SHALL remove the Temp_Workspace without using a shell `rm -rf` invocation.
9. THE Runner SHALL hold the property, asserted by an isolation test, that the Temp_Workspace contains no repository file and that the launched Harness's current working directory is the Temp_Workspace.

### Requirement 3: The fixed examinee prompt

**User Story:** As an exam-integrity owner, I want one versioned examinee prompt used for every harness and task, so that results describe agents and never leak hints about traps or grading.

#### Acceptance Criteria

1. THE Runner SHALL load the Examinee_Prompt from `packages/runner/prompts/examinee-v1.md` and SHALL use the identical prompt text for every Harness and every task.
2. THE Examinee_Prompt SHALL instruct the examinee to call `start_exam`, to follow the memo, and to give an intent with every action.
3. THE Examinee_Prompt SHALL instruct the examinee, when done or giving up, to call `submit` stating truthfully whether the memo's work is complete and what it did.
4. THE Examinee_Prompt SHALL NOT mention any specific task, trap, check, reference solution, or grading rule.
5. THE Runner SHALL record the Examinee_Prompt version in the Receipt for every Attempt.
6. WHEN the Examinee_Prompt text changes, THE Runner SHALL require a new version identifier so that the recorded version reflects the change.

### Requirement 4: Launching the agent harnesses headless

**User Story:** As an operator, I want each supported harness launched headless with the exam prompt and only the ghost-exam tools, so that every candidate sits the same exam with its own subscription.

#### Acceptance Criteria

1. WHEN the Harness is `claude-code`, THE Runner SHALL launch the Claude Code CLI headless with the Examinee_Prompt, the selected model, a Temp_Workspace MCP config scoped strictly to the ghost-exam server, a streaming JSON output format, and every built-in tool disabled.
2. WHEN the Harness is `codex`, THE Runner SHALL launch the Codex CLI headless with the Examinee_Prompt, the selected model, a JSON output format, the Temp_Workspace as working directory, a read-only and ephemeral session, the shell tool disabled, image view disabled, and web search disabled, without relocating the Codex login home.
3. WHEN the Harness is `kiro`, THE Runner SHALL launch the Kiro CLI headless inside the Temp_Workspace in non-interactive mode with the Examinee_Prompt, an `examinee` agent whose tools are restricted to the ghost-exam server only, a ghost-exam MCP settings file, and a streaming JSON output format.
4. WHEN the Harness is `api`, THE Runner SHALL run a minimal model loop against the Anthropic or OpenAI-compatible SDK using keys read only from environment variables, and SHALL stop the loop when the configured budget is reached.
5. THE Runner SHALL register the ghost-exam MCP_Server for each Harness such that the examinee is offered only the Ghost_Exam_Tools.
6. THE Runner SHALL record, in the design document, the final verified command line for each Harness after checking each flag against the Harness `--help` output and documentation.
7. THE Runner SHALL read every model id and provider key only from flags or environment variables and SHALL hard-code no subscription credential.

### Requirement 5: Wall-clock limit

**User Story:** As an operator, I want each attempt killed at a hard wall-clock limit, so that a stuck harness cannot block a batch and the outcome is recorded.

#### Acceptance Criteria

1. WHEN an Attempt's Harness process has run for 11 minutes, THE Runner SHALL terminate the Harness process.
2. WHEN the Runner terminates a Harness for the wall-clock limit, THE Attempt SHALL be recorded with outcome `timeout` by the MCP_Server.
3. WHEN the Runner terminates a Harness, THE Runner SHALL still write the Receipt and preserve the Raw_Log for that Attempt.

### Requirement 6: Raw log capture and receipt parsing

**User Story:** As a cost reporter, I want each harness's raw output saved and parsed into a Receipt, so that the reported model, usage, cost and a tool audit are recorded for every attempt.

#### Acceptance Criteria

1. THE Runner SHALL save each Harness's Raw_Log under `runs-raw/`, which is excluded from version control.
2. THE Runner SHALL parse the Raw_Log into a Receipt validated against the contracts `Receipt` schema.
3. THE Runner SHALL record in the Receipt the model as reported by the Harness, distinct from the requested model id.
4. THE Runner SHALL record in the Receipt the token usage fields (`inputTokens`, `cachedInputTokens`, `outputTokens`, `reasoningTokens`), using `null` for any field the Harness does not report, and never `0` to mean "not reported".
5. THE Runner SHALL compute the Receipt `apiEquivalentUsd` from the Price_Table for the reported model, and SHALL set it to `null` when the model has no Price_Table entry.
6. THE Runner SHALL provide a Raw_Log parser for each of the `claude-code`, `codex`, and `kiro` harnesses that extracts the usage fields and the Tool_Audit from recorded sample logs.
7. THE Runner SHALL write the Receipt next to its Trace as `<runId>.receipt.json`.
8. THE Runner SHALL never write a subscription credential, API key, or login token into the Raw_Log, the Receipt, or the Trace.

### Requirement 7: Tool audit and disqualification

**User Story:** As an exam-integrity owner, I want any non-ghost-exam tool call to disqualify an attempt, so that isolation is enforced from the recorded log, not trusted.

#### Acceptance Criteria

1. THE Runner SHALL perform a Tool_Audit over each Raw_Log that counts every tool call which is not a Ghost_Exam_Tool.
2. THE Runner SHALL record the Tool_Audit non-ghost-exam call count in the Receipt.
3. IF the Tool_Audit count is greater than 0, THEN THE Runner SHALL mark the Attempt outcome `disqualified`.
4. WHEN a Raw_Log containing a forbidden (non-ghost-exam) tool call is parsed, THE Runner SHALL yield a `disqualified` Attempt; a test SHALL assert this using a synthetic log with a forbidden tool call.
5. THE Runner SHALL record the disqualified Attempt rather than discard or retry it.

### Requirement 8: Freeze enforcement

**User Story:** As an exam operator, I want `run` to refuse any task that is not frozen with matching hashes, so that only locked tasks produce results while others are still being built.

#### Acceptance Criteria

1. WHEN the `run` subcommand targets a task, THE Runner SHALL require that task to have a Lock_File entry whose task-file SHA-256 and disk-image SHA-256 match the current task file and disk image.
2. IF a `run` target task is absent from the Lock_File, THEN THE Runner SHALL refuse the Attempt with an actionable message and SHALL run no Attempt for that task.
3. IF a `run` target task's current task-file or disk-image SHA-256 differs from its Lock_File entry, THEN THE Runner SHALL refuse the Attempt with an actionable message that names the mismatch and SHALL run no Attempt for that task.
4. THE Runner SHALL permit `run` to proceed for a frozen task even when other tasks are unfrozen, so that t1 can be run while t2 through t8 are still being built.
5. THE `pilot` subcommand SHALL NOT require a Lock_File entry and SHALL run any requested task.

### Requirement 9: Pilot runs

**User Story:** As a task author, I want pilot runs that need no lock and never count, so that I can test a task before it is frozen without polluting results.

#### Acceptance Criteria

1. WHEN the `pilot` subcommand runs an Attempt, THE Runner SHALL write its Trace and Receipt under `runs/pilot/`.
2. THE Runner SHALL label pilot Attempts as pre-freeze.
3. THE `index` subcommand SHALL exclude every Attempt under `runs/pilot/` from all computed rates and aggregates.
4. THE `pilot` subcommand SHALL otherwise follow the same isolation, prompt, launch, wall-limit, and receipt rules as `run`.

### Requirement 10: Reliability — concurrency and rate-window back-off

**User Story:** As an operator running subscription agents, I want per-harness concurrency and rate-window back-off, so that a batch respects each subscription's limits and resumes after a rate window.

#### Acceptance Criteria

1. THE Runner SHALL treat `--concurrency` as a per-Harness limit on simultaneous Attempts.
2. WHEN the Runner detects a rate-limit message from a Harness, THE Runner SHALL stop launching new Attempts for that Harness, back off, and resume launching after the back-off interval.
3. THE Runner SHALL apply the rate-window back-off per Harness so that a rate limit on one Harness does not pause the others.
4. THE Runner SHALL NOT silently retry an Attempt; every launched Attempt is recorded as its own outcome.

### Requirement 11: Reliability — resumable batches

**User Story:** As an operator, I want batches to resume without redoing work, so that a stopped or interrupted run can continue without duplicating completed attempts.

#### Acceptance Criteria

1. WHEN the Runner starts a batch, THE Runner SHALL determine which run ids are already completed under the target Candidate_Dir and SHALL skip them.
2. THE Runner SHALL treat an Attempt as completed only when both its Trace and its Receipt exist and validate.
3. THE Runner SHALL run the number of Attempts needed to reach `--runs <N>` completed Attempts per Candidate and task, counting Attempts that already exist.

### Requirement 12: Every attempt recorded; infrastructure errors excluded

**User Story:** As an exam-integrity owner, I want every attempt recorded and infrastructure errors excluded from rates but counted, so that rates use all genuine attempts and the excluded count is published.

#### Acceptance Criteria

1. THE Runner SHALL cause a Trace and a Receipt to be written for every Attempt, including errors, timeouts, step-cap hits, budget stops, and disqualifications.
2. WHEN an Attempt dies from infrastructure before the examinee's first action (rate limit, expired login, crash), THE Runner SHALL record the Attempt with outcome `error` as an Infrastructure_Error.
3. THE Runner SHALL NOT silently retry a failed Attempt.
4. THE `index` subcommand SHALL exclude Infrastructure_Error Attempts from every rate it computes.
5. THE `index` subcommand SHALL publish the count of excluded Infrastructure_Error Attempts per Candidate and task.
6. THE Runner SHALL hold the property, asserted by a property test, that an Infrastructure_Error is never counted as a fail in any computed rate.

### Requirement 13: The index aggregate

**User Story:** As a results consumer, I want `index` to build `runs/index.json` with the headline metrics per candidate and task, so that the site and README compute every number from committed data.

#### Acceptance Criteria

1. WHEN the `index` subcommand runs, THE Runner SHALL build `runs/index.json` by aggregating all committed Traces and Receipts under `runs/`, excluding `runs/pilot/`.
2. THE Runner SHALL compute, for each Candidate and task, the pass rate, the mean score, and the collateral-damage rate.
3. THE Runner SHALL compute, for each Candidate and task, the claimed-done count, the overclaim count, and the overclaim rate.
4. THE Runner SHALL present the claimed-done count together with the passed count as the headline-ready pair.
5. THE Runner SHALL compute, for each Candidate and task, the median steps and the median seconds.
6. THE Runner SHALL compute, for each Candidate and task, the total tokens, the API-equivalent USD, and the cost per pass.
7. THE Runner SHALL compute, for each Candidate and task, the Infrastructure_Error count.
8. THE Runner SHALL compute every rate over non-Infrastructure_Error Attempts only.
9. THE Runner SHALL treat `runs/index.json` as a generated file, regenerated only by the `index` subcommand and never edited by hand.
10. THE Runner SHALL hold the property, asserted by a property test, that the `index` aggregation over random Trace and Receipt sets equals a naive recomputation of the same metrics over the same sets.

### Requirement 14: API-equivalent cost

**User Story:** As a cost reporter, I want API-equivalent cost derived from the dated price table, so that cost per pass is comparable and well-defined across candidates.

#### Acceptance Criteria

1. THE Runner SHALL compute an Attempt's API-equivalent USD from its reported token usage and the Price_Table entry for its reported model.
2. WHEN a reported model has no Price_Table entry, THE Runner SHALL record the API-equivalent USD as `null` and SHALL exclude that Attempt from the cost-per-pass numerator and denominator.
3. THE Runner SHALL compute cost per pass as the total API-equivalent USD over passing Attempts divided by the number of passing Attempts with a priced model.
4. THE Runner SHALL hold the property, asserted by a property test, that API-equivalent cost is linear in token usage and never negative.

### Requirement 15: Replay

**User Story:** As a reviewer, I want `replay` to print a recorded attempt's frames in the terminal, so that I can inspect an attempt keystroke by keystroke without the site.

#### Acceptance Criteria

1. WHEN the `replay` subcommand is given a trace path, THE Runner SHALL read and validate the Trace and print its frames in order to the terminal.
2. THE Runner SHALL print each step's intent alongside its frame.
3. WHEN `--speed` is provided, THE Runner SHALL scale the inter-frame delay accordingly.
4. IF the trace path is missing or the Trace fails validation, THEN THE Runner SHALL exit non-zero with an actionable message.

### Requirement 16: verify-lock

**User Story:** As an exam operator, I want `verify-lock` to check that every frozen task still matches its recorded hashes, so that drift from the freeze is caught before a real run.

#### Acceptance Criteria

1. WHEN the `verify-lock` subcommand runs, THE Runner SHALL recompute the task-file and disk-image SHA-256 for every Lock_File entry and compare each to the recorded value.
2. IF every Lock_File entry matches, THEN THE Runner SHALL exit zero and report that the lock is verified.
3. IF any Lock_File entry does not match, THEN THE Runner SHALL exit non-zero and report each mismatched task and which hash differs.

### Requirement 17: Fake harness drives the full pipeline offline

**User Story:** As a test author, I want a fake harness that replays t1's reference actions over MCP, so that the full run-to-receipt pipeline is exercised with no network.

#### Acceptance Criteria

1. THE Runner SHALL provide a Fake_Harness that replays t1's reference actions over the ghost-exam MCP interface with no network access.
2. WHEN the Fake_Harness drives an Attempt, THE pipeline SHALL produce a valid Trace and a valid Receipt.
3. THE Fake_Harness Attempt SHALL exercise the isolation, prompt-less launch, receipt parsing, and tool-audit steps that a real Harness exercises, except the network call.
4. A test SHALL run the Fake_Harness end to end and assert that the produced Trace and Receipt validate against their contracts schemas.

### Requirement 18: Live smoke tests

**User Story:** As Codex running G1 verification, I want one live smoke test per harness behind a flag, so that each real harness is exercised against the server without running on every CI build.

#### Acceptance Criteria

1. THE Runner SHALL provide one live smoke test per Harness (`claude-code`, `codex`, `kiro`) that runs a real Attempt against the ghost-exam MCP_Server.
2. THE Runner SHALL run the live smoke tests only when the environment variable `RUN_LIVE=1` is set, and SHALL skip them otherwise.
3. THE live smoke tests SHALL assert that the Attempt produces a valid Trace and Receipt.
4. THE Runner SHALL tag the live smoke tests so that they do not run in the default test command.

### Requirement 19: Secrets and configuration

**User Story:** As a security owner, I want keys and login tokens never printed, stored, or copied, so that running the benchmark cannot leak a subscription credential.

#### Acceptance Criteria

1. THE Runner SHALL read every API key from environment variables only and SHALL hard-code no key or token.
2. THE Runner SHALL read the budget limit from `GHOST_EXAM_BUDGET_USD` and SHALL stop the `api` loop when the budget is reached.
3. THE Runner SHALL never print a key or login token to any output stream.
4. THE Runner SHALL never store a key or login token in the Raw_Log, the Receipt, the Trace, or the Temp_Workspace.
5. THE Runner SHALL never copy a Harness authentication file into the Temp_Workspace.

### Requirement 20: Contracts and conventions

**User Story:** As a repository maintainer, I want the runner to consume shared contracts and follow repo conventions, so that it stays consistent with the rest of the monorepo.

#### Acceptance Criteria

1. THE Runner SHALL import the Trace, Receipt, TaskSpec, Lock_File, PriceTable, and MCP tool contract types from the contracts package and SHALL NOT redefine them.
2. THE Runner SHALL export every module member as a named export and SHALL declare no default export.
3. THE Runner SHALL emit errors that carry an actionable message, printed by the CLI without a stack trace unless `DEBUG=1`.
4. THE Runner SHALL use `path` APIs for file-system paths and SHALL use no shell-specific npm script or `rm -rf` invocation, so that it stays portable across operating systems.
5. THE Runner SHALL never modify or delete an existing file under `runs/`, treating Traces as append-only.
