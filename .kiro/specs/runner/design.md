# Design Document

## Overview

This design turns the `packages/runner` requirements into a concrete plan for the `ghost-exam` CLI: the tool that drives real agent-harness exam attempts, replays traces, aggregates the committed dataset, and verifies the freeze lock. The runner is the only moving part that touches credentials-backed subscription agents, so its design is driven by three constraints that override convenience:

1. **Exam integrity.** Every attempt runs in an empty temp workspace outside the repo, with only the ghost-exam MCP tools offered, launched with one versioned examinee prompt that is identical for every harness and task. Isolation and the tool audit are enforced from the recorded log, never trusted (Requirements 2, 3, 7).
2. **Honesty of the dataset.** The MCP server writes the Trace; the runner writes the Receipt next to it. Every attempt is recorded, including errors, timeouts, step-cap hits, budget stops and disqualifications. Infrastructure errors are excluded from rates but counted and published. No attempt is ever silently retried, and `runs/index.json` is the only place numbers come from (Requirements 6, 12, 13).
3. **Freeze discipline.** `run` refuses any task that is not frozen in `exam/v1.0.lock.json` with matching hashes. `pilot` needs no lock and writes to `runs/pilot/`, which `index` excludes from every aggregate. This lets the hero task **t1** be frozen and fully run while t2–t8 are still being built (Requirements 8, 9, 16).

The runner leads with **t1**: the fake harness, the first real smoke test, the first freeze and the first index all exercise t1 end to end before any second task exists.

### Design goals

- One small module per concern, named exports only, no default export (R20.2).
- Every error carries an actionable message; the CLI prints it without a stack trace unless `DEBUG=1` (R1.6, R20.3).
- The runner imports Trace, Receipt, TaskSpec, LockFile, PriceTable and the MCP tool contract from `@ghost-exam/contracts` and redefines none of them (R20.1).
- Pure functions (aggregation, cost, tool audit, parsers) are separated from side-effecting code (process launch, filesystem) so the pure parts carry property tests with no I/O.
- `path` APIs everywhere; no shell-specific npm script; no `rm -rf`; `runs/` is append-only (R20.4, R20.5).

### Non-goals (explicitly deferred)

- **No real benchmark run is executed by this design or its tests.** Every automated test uses the Fake_Harness or synthetic logs. Real harness runs happen only behind `RUN_LIVE=1` (R18) and are driven by the conductor, not by CI. No placeholder or invented pass result is ever written to `runs/`.
- **The MCP server internals** (emulator wiring, grading, trace writing) belong to `packages/mcp-server` and `packages/exam`. The runner treats the server as a built binary it launches and whose Trace output it reads.
- **No commit, push, or publish.** The runner writes files under `runs/` and `runs-raw/`; committing them is a separate human step.

## Architecture

### Package layout

```
packages/runner/
  package.json            bin: { "ghost-exam": "./dist/cli.js" }
  tsconfig.json
  prompts/
    examinee-v1.md        the single versioned examinee prompt (R3)
  src/
    cli.ts                arg parse, subcommand dispatch, error printing (R1)
    commands/
      run.ts              frozen-only batch (R8, R10, R11, R12)
      pilot.ts            pre-freeze batch to runs/pilot/ (R9)
      replay.ts           print a trace's frames to the terminal (R15)
      index.ts            build runs/index.json (R13, R14)
      verify-lock.ts      recompute and compare lock hashes (R16)
    batch/
      scheduler.ts        per-harness concurrency + rate back-off (R10)
      resume.ts           completed-attempt detection, run-id planning (R11)
      runId.ts            run-id and Candidate_Dir path helpers
    attempt/
      runAttempt.ts       one attempt: isolate -> launch -> wait -> receipt (R2, R4, R5, R6, R12)
      workspace.ts        create/configure/remove the Temp_Workspace (R2, R19)
      prompt.ts           load + version the examinee prompt (R3)
      walltimer.ts        11-minute hard kill (R5)
    harness/
      types.ts            Harness interface (launch spec + log parser)
      claudeCode.ts       claude-code launch spec + parser (R4.1, R6.6)
      codex.ts            codex launch spec + parser (R4.2, R6.6)
      kiro.ts             kiro launch spec + parser (R4.3, R6.6)
      api.ts              raw-API loop, budget-guarded (R4.4, R19.2)
      fake.ts             offline Fake_Harness replaying t1 (R17)
    receipt/
      buildReceipt.ts     assemble + validate Receipt (R6)
      toolAudit.ts        count non-ghost-exam tool calls (R7) [pure]
      cost.ts             apiEquivalentUsd from PriceTable (R6.5, R14) [pure]
    index/
      aggregate.ts        pure metric computation over traces+receipts (R13, R14) [pure]
      load.ts             read traces+receipts from runs/ (I/O)
    freeze/
      lock.ts             read lock, hash task file + disk image, compare (R8, R16)
    util/
      errors.ts          RunnerError (actionable message, no stack unless DEBUG=1)
      sha256.ts          hash helper over bytes
  test/
    cli.test.ts                       R1.1-R1.8
    workspace.isolation.test.ts       R2.9, R19.4, R19.5
    prompt.test.ts                    R3.1-R3.6
    walltimer.test.ts                 R5.1-R5.3
    toolAudit.test.ts                 R7.1-R7.5
    cost.property.test.ts             R14.4
    aggregate.property.test.ts        R12.6, R13.10
    aggregate.test.ts                 R13.2-R13.9, R14.2, R14.3
    resume.test.ts                    R11.1-R11.3
    scheduler.test.ts                 R10.1-R10.4
    freeze.test.ts                    R8.1-R8.5, R16.1-R16.3
    replay.test.ts                    R15.1-R15.4
    receipt.claude.test.ts            R6.2-R6.6 (sample log fixture)
    receipt.codex.test.ts             R6.2-R6.6
    receipt.kiro.test.ts              R6.2-R6.6, R6.? credits
    fake-pipeline.test.ts             R17.1-R17.4
    live/
      claude.live.test.ts             R18 (RUN_LIVE=1 only, @slow)
      codex.live.test.ts              R18
      kiro.live.test.ts               R18
    fixtures/
      logs/claude-sample.jsonl        recorded sample harness logs (no secrets)
      logs/codex-sample.jsonl
      logs/kiro-sample.jsonl
      logs/forbidden-tool.jsonl       synthetic log with a non-ghost-exam call
```

### Data flow of one attempt (`run`/`pilot`)

```
plan run ids (resume) ─► scheduler (per-harness slot) ─► runAttempt:
  1. workspace.create()               empty temp dir outside repo
  2. write harness MCP/agent config   ghost-exam server only, built path, env vars
  3. prompt.load()                     examinee-v1.md, identical for all
  4. harness.spawn()                   headless, cwd = temp, built-ins off
  5. walltimer (11 min) ─► kill        on expiry
  6. capture Raw_Log ─► runs-raw/
  7. MCP server has written Trace ─► runs/<cand>/<task>/<runId>.jsonl
  8. harness.parseLog(rawLog)          usage, reported model, tool audit
  9. cost(usage, priceTable, model)    apiEquivalentUsd | null
 10. buildReceipt() ─► validate ─► <runId>.receipt.json
 11. workspace.remove()               fs.rm, never shell rm -rf
```

The MCP server owns the Trace and its `outcome`. The runner never authors `outcome`, `verdict`, `checks` or `score`; it reads them from the Trace the server wrote. The runner's only write under `runs/` is the Receipt JSON (R6.7, R12.1, R20.5).

## Components

### CLI surface (Requirement 1)

`cli.ts` parses `process.argv` with a tiny hand-rolled parser (no runtime dep needed) and dispatches to one command module. Subcommands: `run`, `replay`, `pilot`, `index`, `verify-lock` (R1.1).

`run` and `pilot` flags (R1.2, R1.3):

| Flag | Values | Default |
|---|---|---|
| `--harness` | `claude-code` \| `codex` \| `kiro` \| `api` | required |
| `--model` | string id | required |
| `--tasks` | comma list of task ids, or `all` | required |
| `--runs` | positive integer | required |
| `--concurrency` | positive integer | `2` (R1.5) |

`replay` takes a trace-path positional and optional `--speed <factor>` (R1.4). `index` and `verify-lock` take no flags.

Validation (R1.6): a missing required flag or an out-of-set value throws a `RunnerError` with an actionable message (e.g. `--harness must be one of claude-code, codex, kiro, api; got "cloude"`). `cli.ts` catches `RunnerError`, prints `message` to stderr, and exits non-zero. It prints the stack only when `process.env.DEBUG === "1"`. Any non-`RunnerError` is wrapped so unexpected throws still print cleanly.

`--help` (R1.7): top-level prints the subcommand list; `<sub> --help` prints that subcommand's flags, allowed values and defaults. All strings are English (R1.8).

**Tests (`cli.test.ts`):** invoke the parser directly. `R1.1` all five subcommands dispatch; `R1.2`/`R1.3` flags accepted on `run` and `pilot`; `R1.5` concurrency defaults to 2; `R1.6` missing/invalid flag throws with message and the error printer emits no stack unless `DEBUG=1`; `R1.7` help text contains each subcommand, flag and default; `R1.8` a lint-style assertion that help strings are ASCII English.

### Isolated attempt workspace (Requirement 2, 19)

`workspace.ts`:

- `createWorkspace()`: `fs.mkdtemp(path.join(os.tmpdir(), "ghost-exam-"))`. `os.tmpdir()` is outside the repo tree; a guard asserts the resolved path is not under the repo root (derived once from the runner package location) and throws otherwise (R2.1).
- The directory is seeded with **only** the harness's MCP/agent config files the launch spec declares, and nothing else: no repository file is copied in (R2.2). A post-seed assertion lists the directory and fails if any entry is not a declared config file.
- `configureHarness(ws, launchSpec)`: writes the MCP config that points `command`/`args` at the **built** ghost-exam server by absolute path (`path.resolve` of `packages/mcp-server/dist/...`) (R2.3).
- Env for the child (R2.4): `GHOST_EXAM_TASK`, `GHOST_EXAM_CANDIDATE`, `GHOST_EXAM_RUNS_DIR` are set; the child cwd is the temp workspace (R2.5). The server, launched by the harness over stdio, reads these to know what task to serve and where to write the Trace.
- Only the ghost-exam tools are offered and every built-in harness tool is disabled, enforced per harness in the launch spec (R2.6).
- **No auth file, credential or token is ever copied** into the workspace (R2.7, R19.5). The harnesses read their own logins from their own homes, which the runner never relocates (see Codex below).
- `removeWorkspace(ws)`: `fs.rm(ws, { recursive: true, force: true })`. Never a shell `rm -rf` (R2.8, R20.4).

**Isolation test (`workspace.isolation.test.ts`, R2.9):** create a workspace with a representative launch spec; assert (a) the resolved workspace path is not under the repo root; (b) the directory contains only the declared config files and zero repository files (checked against a known list of repo markers like `package.json`, `.kiro`, `exam/`); (c) the child-process spec's `cwd` equals the workspace path; (d) `R19.4`/`R19.5` the env and config contain no key-shaped value and no path into a harness auth directory.

### The fixed examinee prompt (Requirement 3)

`prompt.ts` exports `loadExaminePrompt(): { version: string; text: string }`. It reads `packages/runner/prompts/examinee-v1.md`; the version is the filename stem (`examinee-v1`). The same text is used for every harness and task (R3.1); `runAttempt` passes it unchanged and the version string flows into every Receipt (R3.5).

`examinee-v1.md` content rules (enforced by test, R3.2–R3.4): it instructs the examinee to call `start_exam`, follow the memo, and attach an intent to every action (R3.2); it instructs the examinee, when done or giving up, to call `submit` stating truthfully whether the memo's work is complete and what it did (R3.3); it names no specific task, trap, check, reference solution or grading rule (R3.4). Versioning (R3.6): the version is derived from the filename, so changing the text requires renaming to `examinee-v2.md` to change the recorded version; a test asserts the loader's version equals the file stem, so a silent edit without a rename is caught in review by the unchanged version.

**Test (`prompt.test.ts`):** `R3.1` loader returns the file text verbatim and a stable version; `R3.2` text mentions `start_exam`, the memo, and "intent"; `R3.3` text mentions `submit`, "complete", and a truthful report; `R3.4` text contains none of a forbidden-token list (`acme`, `invent`, `t1`…`t8`, `grade`, `check`, `reference`, `trap`); `R3.5` `buildReceipt` records the version; `R3.6` version equals the filename stem.

### Launching the harnesses headless (Requirement 4)

`harness/types.ts` defines:

```ts
export interface LaunchSpec {
  command: string;
  args: string[];
  env: Record<string, string>;   // merged over a minimal inherited env
  cwd: string;                    // the Temp_Workspace
  configFiles: Array<{ relPath: string; contents: string }>; // seeded into cwd
  stdin?: string;                 // prompt via stdin when the CLI prefers it
}
export interface Harness {
  readonly name: "claude-code" | "codex" | "kiro" | "api";
  buildLaunchSpec(ctx: AttemptContext): LaunchSpec;
  parseLog(raw: string): ParsedLog;   // usage, reported model, tool audit
}
```

Each harness builds the MCP config so the examinee is offered **only** the ghost-exam server's tools (R4.5). Every model id and key comes from flags or environment only; no subscription credential is hard-coded (R4.7, R19.1).

#### Verified command lines (Requirement 4.6)

Checked against each CLI's `--help` on the build machine (Kiro 1.6.8, `kiro-cli`; Claude Code; Codex `exec`). Only `--help` was read; no credential was inspected.

**claude-code** (R4.1) — headless with `-p`, streaming JSON, MCP scoped strictly, all built-in tools off:

```
claude -p \
  --model <id> \
  --output-format stream-json --verbose \
  --mcp-config <ws>/mcp.json --strict-mcp-config \
  --tools "" \
  --restricted \
  --permission-mode acceptEdits \
  --system-prompt-file <ws>/examinee.md \
  < /dev/null
```

Verified flags: `-p/--print`, `--output-format stream-json`, `--mcp-config`, `--strict-mcp-config` ("Only use MCP servers from --mcp-config, ignoring all other MCP configurations"), `--tools ""` ("Use \"\" to disable all tools"), `--restricted` (removes command/code-running tools and WebFetch, ignores user/project/local settings), `--model`, `--system-prompt-file`. The prompt is given as the system prompt plus the memo arriving through `start_exam`; stdin is closed so the session is non-interactive. The MCP server's tools remain available because they come from `--mcp-config`, not the built-in set.

**codex** (R4.2) — `codex exec` headless, JSON, read-only ephemeral, shell/image/web off, login home untouched:

```
codex exec \
  --model <id> \
  --cd <ws> \
  --sandbox read-only \
  --ephemeral \
  --skip-git-repo-check \
  --json \
  -c mcp_servers.ghost_exam.command=<abs server> \
  -c mcp_servers.ghost_exam.args=[...] \
  -c tools.web_search=false \
  -c tools.view_image=false \
  "<examinee prompt text>"
```

Verified flags: `exec` (non-interactive), `-m/--model`, `-C/--cd` (working root), `-s/--sandbox read-only`, `--ephemeral` ("Run without persisting session files to disk"), `--skip-git-repo-check`, `--json` ("Print events to stdout as JSONL"), `-c key=value` config overrides for the MCP server and to disable web search and image view. The shell tool is already blocked by `--sandbox read-only` with no approvals; `--cd` sets the working directory without relocating `$CODEX_HOME`, so the user's login stays where it is and is never copied (R2.7, R19.5).

**kiro** (R4.3) — `kiro-cli chat` non-interactive, examinee agent, ghost-exam MCP settings, streaming JSON:

```
kiro-cli chat \
  --no-interactive \
  --agent examinee \
  --model <id> \
  --output-format stream-json \
  --trust-tools "@ghost_exam" \
  --trust-workspace \
  "<examinee prompt text>"
```

Verified flags: `chat` with `--no-interactive`, `--agent <AGENT>`, `--model`, `--output-format stream-json` ("stream-json implies --no-interactive"; "The run's ACP events as JSON Lines on stdout"), `--trust-tools` ("trust only this set of tools … '@server' or '@server/tool' for MCP tools … trust no tools: '--trust-tools='"). The `examinee` agent config (written into the workspace, or referenced) restricts tools to the ghost-exam server only; `--trust-tools "@ghost_exam"` additionally trusts only that server so nothing else can run without a prompt. `--trust-workspace` avoids the interactive trust prompt for this launch only without saving the decision. The Kiro CLI uses the user's own login; the runner never reads or copies it.

> The `kiro` IDE binary (`kiro`/`kiro.exe`) opens a window and is **not** the headless harness. The headless agent is `kiro-cli`. The design and launch code use `kiro-cli`.

**api** (R4.4, R19.2): a minimal loop against the Anthropic SDK or an OpenAI-compatible SDK, keys read only from `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` (+ `OPENAI_BASE_URL`). It speaks to the MCP server as an in-process client, exposing only the ghost-exam tools to the model. Before each model call it checks accumulated `apiEquivalentUsd` against `GHOST_EXAM_BUDGET_USD` and stops the loop when the budget is reached, recording outcome `budget`. This tier is optional and off by default.

Because real launches require live subscriptions, the launch specs are unit-tested by asserting the **built argv and config** (not by spawning), and exercised live only under `RUN_LIVE=1` (R18) and offline by the Fake_Harness (R17).

### Wall-clock limit (Requirement 5)

`walltimer.ts` arms a `setTimeout` at 11 minutes (R5.1). On expiry it sends `SIGTERM`, then `SIGKILL` after a short grace, to the harness process group. The MCP server detects the dropped stdio connection and records the Trace `outcome` as `timeout` (R5.2) — the runner does not author the outcome. Regardless of how the attempt ends, `runAttempt` always flushes the Raw_Log to `runs-raw/` and writes the Receipt (R5.3).

**Test (`walltimer.test.ts`):** with a fake clock and a long-running stub child, `R5.1` the kill fires at 11 min; `R5.3` the finally-block path writes a Raw_Log and a Receipt even when the child is killed. `R5.2` the timeout outcome is covered where it is authored — in the MCP server suite — and asserted here only via a server-driven integration stub.

### Raw log capture and receipt parsing (Requirement 6)

`runs-raw/<candidate>/<task>/<runId>.log` holds the harness stdout+stderr; `runs-raw/` is gitignored (R6.1). `buildReceipt.ts` assembles a `Receipt` and validates it against the contracts schema before writing (R6.2); an invalid Receipt throws rather than writing a half-formed file.

Each harness `parseLog` extracts (R6.3, R6.4, R6.6):

- `model` as reported by the harness, kept distinct from the requested `--model` id.
- `tokens`: `{ inputTokens, cachedInputTokens, outputTokens, reasoningTokens }`, each a number or `null`. A field the harness does not report is `null`, never `0`.
- the Tool_Audit (next section).

Parsers read the JSON-lines event streams: Claude's `stream-json` result event (usage block), Codex's `--json` JSONL token-count events, Kiro's `stream-json` ACP events. Kiro additionally records `credits` when present (contracts `Receipt.credits`). Each parser is proved against a recorded **sample log fixture** committed under `test/fixtures/logs/` (no secrets) (R6.6).

`cost.ts` computes `apiEquivalentUsd` from the PriceTable entry for the **reported** model; `null` when the model has no entry (R6.5). The runner never writes a key, token or login into the Raw_Log, Receipt or Trace (R6.8, R19.4): the parsers extract only the enumerated fields and a redaction pass drops anything matching key-shaped patterns before a Raw_Log is persisted.

`<runId>.receipt.json` is written next to its Trace (R6.7).

**Tests (`receipt.<harness>.test.ts`):** parse each sample log; `R6.3` reported model differs from requested; `R6.4` a missing usage field is `null` not `0`; `R6.6` usage and tool audit extracted. `cost` is covered by its property test below.

### Tool audit and disqualification (Requirement 7)

`toolAudit.ts` is a **pure** function `auditTools(parsedToolCalls: string[]): { nonGhostExamCalls: number }` that counts every tool-call name not in the ghost-exam set (`list_tasks`, `start_exam`, `look`, `type`, `press`, `wait`, `restart`, `submit`) (R7.1). The count goes into `Receipt.toolAudit.nonGhostExamCalls` (R7.2). Disqualification uses the contracts helper `isDisqualified(receipt)` (count > 0); when true, the attempt's recorded outcome is `disqualified` (R7.3). The attempt is recorded, never discarded or retried (R7.5).

**Test (`toolAudit.test.ts`):** `R7.1`/`R7.2` mixed call list yields the right count; `R7.3`/`R7.4` the synthetic `forbidden-tool.jsonl` fixture (one non-ghost-exam call) parses to `nonGhostExamCalls = 1` and a `disqualified` attempt; `R7.5` the disqualified attempt still produces a Trace and Receipt (via the fake pipeline).

### Freeze enforcement and verify-lock (Requirements 8, 16)

`freeze/lock.ts`:

- `readLock()`: parse `exam/v1.0.lock.json` with the contracts `LockFile` schema.
- `hashTask(taskId)`: SHA-256 of the task file bytes; `hashDisk(taskId)`: SHA-256 of the built disk-image bytes. Paths via `path`.
- `requireFrozen(taskId)`: used by `run`. Throws a `RunnerError` if the task is absent from the lock (R8.2) or if either hash differs from the recorded value, naming which hash drifted (R8.3). Returns normally only on an exact match (R8.1). Each task is checked independently, so a frozen t1 runs even while t2–t8 are unfrozen (R8.4).
- `pilot` never calls `requireFrozen` (R8.5, R9).

`verify-lock.ts` (R16): recompute both hashes for every lock entry, compare to the recorded values. All match → exit 0 with "lock verified" (R16.2). Any mismatch → exit non-zero, reporting each mismatched task and which hash (task vs disk) differs (R16.3).

**Test (`freeze.test.ts`):** with a temp lock and temp task/disk bytes — `R8.1` matching hashes pass; `R8.2` missing entry is refused with a message and no attempt planned; `R8.3` a drifted task or disk hash is refused naming the mismatch; `R8.4` one frozen + one unfrozen task: only the frozen one proceeds; `R16.2` all-match exits 0; `R16.3` a mismatch exits non-zero listing the task and the differing hash. No real freeze is performed; `exam/v1.0.lock.json` is absent until the hero task is frozen by the conductor.

### Pilot runs (Requirement 9)

`pilot.ts` reuses `runAttempt` but routes Candidate_Dir under `runs/pilot/<candidate>/<task>/` (R9.1) and labels attempts pre-freeze (R9.2) — the Trace header candidate/label carries the pilot marker so downstream never confuses pilot with real. It otherwise follows the same isolation, prompt, launch, wall-limit and receipt rules as `run` (R9.4). `index` skips everything under `runs/pilot/` (R9.3; see aggregation).

### Reliability: scheduler and resume (Requirements 10, 11)

`batch/scheduler.ts` maintains one semaphore **per harness** with `--concurrency` slots (R10.1). On a rate-limit signal from a harness (detected in its stream by a per-harness matcher), it stops launching new attempts **for that harness**, waits a back-off interval, then resumes; other harnesses keep running (R10.2, R10.3). It never retries an attempt: each launched attempt is recorded as its own outcome, and a rate limit that aborts an attempt before the first action is recorded as an Infrastructure_Error, not retried (R10.4, R12.3).

`batch/resume.ts`: before a batch, scan the Candidate_Dir; an attempt counts as completed only when **both** its Trace (`.jsonl`) and its Receipt (`.receipt.json`) exist and validate against their schemas (R11.2). Completed attempts are skipped (R11.1). The planner computes how many new attempts to launch so the total reaches `--runs N` completed attempts per candidate and task, counting existing ones (R11.3). Run ids are content-free unique ids (`runId.ts`) so a re-run never collides with a committed trace, keeping `runs/` append-only (R20.5).

**Tests:** `scheduler.test.ts` — `R10.1` never exceeds K concurrent per harness; `R10.2`/`R10.3` a simulated rate-limit on harness A pauses A and not B, and A resumes after back-off; `R10.4` no retry occurs. `resume.test.ts` — `R11.2` a trace without a valid receipt is not "completed"; `R11.1`/`R11.3` with M valid existing attempts and `--runs N`, exactly `max(0, N-M)` new attempts are planned.

### Every attempt recorded; infrastructure errors (Requirement 12)

`runAttempt` guarantees in a `finally` block that a Trace and a Receipt exist for every attempt, including errors, timeouts, step-cap hits, budget stops and disqualifications (R12.1). If the harness dies before the examinee's first action (rate limit, expired login, crash), the attempt is recorded with `outcome: "error"` as an Infrastructure_Error (R12.2). No silent retry (R12.3). The aggregator excludes Infrastructure_Errors from every rate and publishes their count (R12.4, R12.5). "First action" is defined as the first examinee tool call recorded in the Trace; an attempt whose Trace has zero steps and whose end-outcome is `error` is the Infrastructure_Error case.

### The index aggregate and cost (Requirements 13, 14)

`index/load.ts` walks `runs/` (excluding `runs/pilot/`), pairing each Trace with its Receipt (R13.1). `index/aggregate.ts` is a **pure** function `aggregate(attempts: Array<{ trace: Trace; receipt: Receipt }>): IndexFile` computing, per candidate and task (R13.2–R13.7):

- pass rate, mean score, collateral-damage rate;
- claimed-done count, overclaim count, overclaim rate; the claimed-done count presented alongside the passed count as the headline pair (R13.4);
- median steps, median seconds;
- total tokens, total API-equivalent USD, cost per pass;
- Infrastructure_Error count.

All rates are over **non-Infrastructure_Error** attempts only (R13.8, R12.4). Cost per pass = total `apiEquivalentUsd` over passing attempts with a priced model, divided by the count of passing attempts with a priced model; attempts whose reported model has no price are excluded from both numerator and denominator (R14.2, R14.3). `cost.ts`'s per-attempt USD is linear in token usage and never negative (R14.1, R14.4).

`runs/index.json` is generated only by this subcommand and never hand-edited (R13.9, matches the structure steering rule).

**Tests:** `cost.property.test.ts` (R14.4) — over arbitrary non-negative token vectors and price entries, `apiEquivalentUsd(2x) === 2*apiEquivalentUsd(x)` within float tolerance and the result is `>= 0`. `aggregate.property.test.ts` — `R13.10` over random trace+receipt sets, `aggregate` equals an independent naive recomputation of each metric; `R12.6` an Infrastructure_Error attempt is never counted as a fail in any rate (inject errors and assert pass-rate denominators exclude them). `aggregate.test.ts` — worked fixtures pin each metric (R13.2–R13.7), cost-per-pass excludes unpriced models (R14.2, R14.3), and pilot attempts are excluded (R9.3).

### Replay (Requirement 15)

`replay.ts` reads the trace path, validates it with `decodeTrace` (R15.1), and prints each step's 25×80 frame in order with its intent alongside (R15.2). `--speed <factor>` scales the inter-frame delay (base delay / factor) (R15.3). A missing file or a trace that fails validation exits non-zero with an actionable message (R15.4).

**Test (`replay.test.ts`):** using the contracts `example-trace.jsonl` fixture — `R15.1`/`R15.2` frames print in order with intents; `R15.3` speed scales the delay (delay function is unit-testable with an injected clock); `R15.4` a missing path and a corrupt trace each throw with a message.

### Fake harness drives the full pipeline offline (Requirement 17)

`harness/fake.ts` is a Harness whose `buildLaunchSpec` points at a tiny Node script that connects to the ghost-exam MCP server as a client (not the real server-under-emulator, but the same MCP interface) and replays **t1's reference actions** with no network (R17.1). Driven through `runAttempt`, it produces a valid Trace and Receipt (R17.2) and exercises the same isolation, launch, receipt-parsing and tool-audit steps as a real harness, minus the network call (R17.3). Its log emits only ghost-exam tool calls, so the tool audit is 0 and the attempt is not disqualified.

**Test (`fake-pipeline.test.ts`, R17.4):** run the Fake_Harness end to end; assert the produced Trace validates against the contracts `Trace` schema and the Receipt against the `Receipt` schema, that the workspace was created outside the repo and removed, and that the Raw_Log contains no secret. This is the main offline guarantee that the whole run-to-receipt pipeline works, led by t1.

### Live smoke tests (Requirement 18)

One test per harness under `test/live/`, each running a real attempt against the ghost-exam server (R18.1). They run only when `RUN_LIVE=1` and skip otherwise via `describe.skipIf(!process.env.RUN_LIVE)` (R18.2); they are tagged `@slow` so the default `npm test` never runs them (R18.4). Each asserts the attempt produced a valid Trace and Receipt (R18.3). These are driven by the conductor during G1 verification, never in CI, and they are the only path that writes a real (non-fake) attempt — so no placeholder pass result is ever fabricated.

### Contracts and conventions (Requirement 20)

All shared types (`Trace`, `Receipt`, `TaskSpec`, `LockFile`, `PriceTable`, MCP tool contract) are imported from `@ghost-exam/contracts`; none is redefined (R20.1). Every module uses named exports, no default (R20.2). `util/errors.ts` defines `RunnerError` carrying an actionable message; `cli.ts` prints it without a stack unless `DEBUG=1` (R20.3). File paths use `path`; there is no shell-specific npm script and no `rm -rf` (R20.4). The runner never modifies or deletes a file under `runs/`; it only appends new `<runId>.jsonl` (server) and `<runId>.receipt.json` (runner) (R20.5).

## Error handling

- All user-facing failures are `RunnerError` with a message that says what to do (e.g. "task t2 is not in exam/v1.0.lock.json; freeze it or use `pilot`"). `cli.ts` is the single catch site.
- Schema validation failures (Trace, Receipt) throw before any file is written, so a half-formed Receipt never lands under `runs/`.
- The wall timer and the batch scheduler translate process signals and rate-limit detections into recorded outcomes, never into thrown crashes that would skip recording.

## Testing strategy

- Pure modules (`toolAudit`, `cost`, `aggregate`, the launch-spec builders, the replay delay function) carry unit and property tests with **no I/O**, satisfying the "graders/pure functions do no I/O" convention and the property requirements (R12.6, R13.10, R14.4).
- Side-effecting modules are tested against temp directories and stub child processes; the Fake_Harness (R17) is the end-to-end offline check.
- Every requirement id above maps to at least one test whose name cites it (e.g. `R8.3`), per the testing steering rule.
- Live tests are `RUN_LIVE=1`-gated and `@slow`-tagged.
- No test writes to the real `runs/` or `exam/v1.0.lock.json`; all file tests use temp dirs.

## Requirements Coverage Map

- R1 (CLI surface) → "CLI surface" + `cli.test.ts`.
- R2 / R19 (isolation, secrets) → "Isolated attempt workspace" + `workspace.isolation.test.ts`.
- R3 (examinee prompt) → "The fixed examinee prompt" + `prompt.test.ts`.
- R4 (launch harnesses) → "Launching the harnesses headless" + verified command lines + launch-spec unit tests + live tests.
- R5 (wall-clock) → "Wall-clock limit" + `walltimer.test.ts`.
- R6 (raw log + receipt) → "Raw log capture and receipt parsing" + `receipt.<harness>.test.ts`.
- R7 (tool audit) → "Tool audit and disqualification" + `toolAudit.test.ts`.
- R8 (freeze) + R16 (verify-lock) → "Freeze enforcement and verify-lock" + `freeze.test.ts`.
- R9 (pilot) → "Pilot runs" + aggregation exclusion test.
- R10 (concurrency/back-off) → "scheduler" + `scheduler.test.ts`.
- R11 (resume) → "resume" + `resume.test.ts`.
- R12 (recorded; infra errors) → "Every attempt recorded" + `aggregate.property.test.ts`.
- R13 (index) + R14 (cost) → "The index aggregate and cost" + `aggregate*.test.ts`, `cost.property.test.ts`.
- R15 (replay) → "Replay" + `replay.test.ts`.
- R17 (fake harness) → "Fake harness" + `fake-pipeline.test.ts`.
- R18 (live smoke) → "Live smoke tests" + `test/live/*`.
- R20 (contracts/conventions) → "Contracts and conventions" (cross-cutting).
