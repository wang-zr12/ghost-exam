# Implementation Plan

Build order mirrors the ranked launch before anything depends on it. First the operator
task-list/choice fix unblocks any honest local start (release blocker). Then the repository
agents (`examinee`, `proctor`) are written as a static mirror of `Runner_Launch` and proven
against it. Then the workspace MCP config and the installable Power. Validation and the
no-private-path guard close the feature.

Scope and ownership notes (binding):

- This spec owns `.kiro/agents/examinee.json`, `.kiro/agents/proctor.json`,
  `.kiro/settings/mcp.json`, `power/ghost-exam/**`, the operator-mode fix in
  `packages/mcp-server/src/{session.ts,task-resolve.ts}` and its tests, and the README /
  "Bring your own agent" install docs. Touch only the paths a task names.
- `Runner_Launch` (`packages/runner/src/harness/kiro.ts`: `buildExamineeAgentConfig`,
  `buildKiroLaunch`) is the single source of truth for runtime isolation. Mirror it; never
  redefine it. The tracked configs launch the installed `scripts/ghost-exam-practice` command
  on `PATH` (no published npm package, no npx download, no env interpolation). The
  `Examinee_Prompt` (`packages/runner/prompts/examinee-v1.md`) and the MCP tool interface are
  byte-for-byte unchanged (Out-of-scope 2).
- The operator fix touches **operator mode only**. Harness mode keeps its locked single-task
  behaviour (task id from `GHOST_EXAM_TASK`, seven tools, no `list_tasks`), so the ranked
  protocol is unchanged.
- No config, Power or fix handles a credential, reads `.env`, or references a key env var
  (R4.4, Out-of-scope 1). No tracked config under `.kiro/` or `power/` carries a private
  absolute path (Portability).
- The `Disk_Builder` is unchanged and documented as unchanged (R2.4). No ranked input, task
  content, snapshot or lock changes.
- Write tests first where the design lists behaviour to assert. Every test name cites the
  requirement id (for example `R1.3`, `R5.2`).

## 1. Operator task list/choice fix (release blocker)

- [x] 1.1 `list_tasks` returns real data in operator mode
  - Write `packages/mcp-server/test/operator-list-tasks.test.ts` first: in operator mode
    `list_tasks` returns every validated `exam/v1` task's `id`, `title` and `limits`, loaded
    purely through the `@ghost-exam/exam` task loader; in harness mode the tool stays
    unregistered and absent from `tools/list`.
  - In `packages/mcp-server/src/session.ts`, replace the blanket
    `"list_tasks is not available in this mode"` with a real operator-mode handler that
    enumerates `exam/v1` and returns `{ id, title, limits }` per task. Harness mode still
    returns the not-available error. No new task content; pure read of frozen files.
  - _Requirements: design "Operator task list/choice fix"; R3.1, R3.3_

- [x] 1.2 No silent `t1` / `unknown` default; operator chooses the task
  - Extend the test first: an operator `start_exam` with a chosen task id other than t1
    (use **t6**) builds t6's disk, restores t6's snapshot, and names the trace folder `t6`;
    an operator start with no resolvable task choice errors with an actionable message naming
    `list_tasks`, rather than booting t1 or writing to `"unknown"`.
  - In `session.ts`, remove the `config.taskId ?? "t1"` and `config.taskId ?? "unknown"`
    fallbacks for operator mode: flow a validated chosen task id through `start_exam` so the
    session builds that task's disk, restores that task's snapshot, and writes the trace under
    that id. Keep the examinee-facing `start_exam` shape (memo + initial screen) unchanged.
  - Validate the chosen id only through `task-resolve.ts` (`t` + digits, single-file match in
    `exam/v1`), so the list and the choice can only name real frozen task files.
  - _Requirements: design "Operator task list/choice fix"; R3.1, R3.3_

- [x] 1.3 Harness mode unchanged
  - Write a test asserting harness mode still omits `list_tasks`, exposes the seven
    `Examinee_Tools`, and serves the single locked task from `GHOST_EXAM_TASK`. Run the
    existing mcp-server suite green to confirm no ranked-path regression.
  - _Requirements: R1.2; Out-of-scope 2_

## 2. Repository agents

- [x] 2.1 Examinee agent `.kiro/agents/examinee.json`
  - Author the config as a static mirror of `buildExamineeAgentConfig`'s output:
    `tools: ["@ghost_exam"]` only (no built-in tool name); `mcpServers.ghost_exam` launched by
    the installed Practice_Command (`command: "ghost-exam-practice"`, `args: ["kiro",
    "--assigned"]`; no private absolute path, no npx, no env interpolation);
    `permissions.rules` = `allow mcp ghost_exam/*`, `deny fs_read **`, `deny fs_write **`,
    `deny shell *` (fail closed); `resources: []`, `hooks: {}`, `prompt: ""`. Add a comment
    pointer to `packages/runner/src/harness/kiro.ts` as the source of truth. Handle no
    credential.
  - _Requirements: R1.1–R1.7, R5.1, R5.3_

- [x] 2.2 Proctor agent `.kiro/agents/proctor.json`
  - Author a separate config from the examinee: holds the ghost-exam tools in **operator mode**
    (`@ghost_exam` via `ghost-exam-practice kiro`, without `--assigned`) to explore reference
    steps, never as a locked ranked examinee; `fs_read`/`fs_write`/`shell` granted only to the
    explicit, scoped paths and commands the operator needs to build disks and run
    `npm run exam:prepare`, never `**` / `*`, with fail-closed deny rules after; carries the
    workspace integrity guard hook (`scripts/hooks/guard.mjs` PreToolUse for shell/write/read,
    as the builder config relies on). The examinee carries no proctor capability.
  - _Requirements: R2.1–R2.3_

- [x] 2.3 Agent-config format and isolation tests
  - Write `packages/mcp-server/test/kiro-agents.test.ts` (or the spec-owned test location):
    assert `examinee.json` and `proctor.json` parse and match their expected shape; assert
    `examinee.json` is structurally equivalent to `buildExamineeAgentConfig`'s output (seven
    tools via `@ghost_exam`, fail-closed permissions, empty `resources`/`hooks`/`prompt`);
    assert the examinee lists no built-in tool and no second MCP server, so it sees only the
    `Examinee_Tools` and no repository file.
  - _Requirements: R1.2, R1.5, R5.1, R5.3_

## 3. Workspace MCP config

- [x] 3.1 `.kiro/settings/mcp.json` for the local operator
  - Declare the `ghost_exam` server for local operator use by the installed Practice_Command
    (`command: "ghost-exam-practice"`, `args: ["kiro"]`, operator mode). The wrapper mints a
    unique run id and directs the trace to an `External_Run_Dir` outside the repository tree on
    its own; the config carries no task id, no env interpolation and no npx download, and
    alters no ranked input or MCP tool interface.
  - _Requirements: R3.1–R3.3_

## 4. Installable local Ghost Exam Power

- [x] 4.1 Power bundle under `power/ghost-exam/`
  - Create `plugin.json` (Kiro plugin manifest: `$schema`
    `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`, `name`, `version`,
    `description`, `author` `{ "name": "Ghost Exam contributors" }`, `keywords`
    `["dos","legacy","terminal","exam"]`; no invented `mcp`/`steering`/`instructions` keys);
    `mcp.json` (standard `$schema` ending `mcp.schema.json`, `ghost_exam` with `type: "stdio"`
    launched by `ghost-exam-practice kiro --assigned`, so the examinee sees only the seven
    `Examinee_Tools`; `list_tasks` is operator-only); `dev.kiro/INSTRUCTIONS.md` (how an
    operator starts a local practice exam, reads the `start_exam` memo, and submits);
    `dev.kiro/steering/operating-dos.md` (the DOS-machine operating facts the operator needs —
    screen-only + keyboard, chunked typing — copied from the steering doc).
  - Run in an `External_Run_Dir` from a built checkout with `ghost-exam-practice` on `PATH`,
    handle no credential, reference no `.env` or key env var, and carry no private absolute
    path, no npx download and no env interpolation.
  - _Requirements: R4.1–R4.4_

- [x] 4.2 Three-line install and Claude Code connection docs
  - Add to the README and the "Bring your own agent" docs the three-line install for the Power
    (`git clone … && cd`; `npm ci && npm run build && export PATH="$PWD/scripts:$PATH"`;
    `kiro-cli powers install "$PWD/power/ghost-exam"`) and a Claude Code connection procedure
    (`ghost-exam-practice claude-code --assigned`), run from a fresh external directory that
    inherits the `PATH`, with no published npm package and no credential. Do not claim a
    checkout is unnecessary.
  - _Requirements: R4.5_

## 5. Validation and guards

- [x] 5.1 Config-format validation (R5.1)
  - Assert `plugin.json`, the Power `mcp.json`, and both agent configs parse and match the
    expected shape (covered by 2.3 and this task together). Fail on any missing or malformed
    field.
  - _Requirements: R5.1_

- [x] 5.2 No-private-path guard
  - Write a guard test asserting no tracked config under `.kiro/` or `power/` contains a
    machine-specific absolute path, an `npx` call or `${VAR}` env interpolation (Portability).
    Include the examinee and proctor agents, the workspace MCP config and the Power configs.
  - _Requirements: design "Portability"; R5.1_

- [x] 5.3 Real local `start_exam` (`@slow`, R5.2)
  - Write a `@slow` test that runs a real local `start_exam` in an isolated `External_Run_Dir`
    and asserts: a memo returns; the examinee sees only the seven `Examinee_Tools` and no
    repository file; the trace lands under the `External_Run_Dir`, outside tracked `runs/`.
  - _Requirements: R5.2, R5.3_

- [x] 5.4 Verify the feature suite runs green
  - Run the mcp-server fast suite and the spec's config/guard tests green; run the `@slow`
    local-start test via `npm run test:slow`. Confirm the operator fix leaves harness mode,
    the `Examinee_Prompt` and task content unchanged, and that `Disk_Builder`,
    `exam/v1.0.lock.json` and `runs/` are untouched.
  - _Requirements: R2.4, R5.1–R5.3; Out-of-scope 2, 4_
