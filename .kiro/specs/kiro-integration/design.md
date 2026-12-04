# Design Document

## Overview

This feature (WP7 + WP10) makes Ghost Exam runnable by anyone who already has Kiro, from a built checkout with no API key. It ships two things and fixes one release blocker:

1. **Repository agents** under `.kiro/agents/`: an `examinee` config that reproduces `Runner_Launch` isolation exactly, and a separate guarded `proctor` config that drives the exam as an operator and is the only config allowed to touch the repository and build inputs.
2. **An installable Local Ghost Exam Power** under `power/ghost-exam/` (`plugin.json`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md`, `dev.kiro/steering/operating-dos.md`) that a "Bring your own agent" operator installs in three lines from a built checkout and runs from Kiro or Claude Code against a working directory outside the repo. The release ships the executable `ghost-exam-practice` on `PATH` (no published npm package); every authored config launches it.
3. **An operator task list/choice fix** so the default (unassigned) operator MCP server can actually list tasks and start a chosen one, instead of defaulting to t1 and writing to an `unknown` trace folder.

The single source of truth for runtime isolation is `packages/runner/src/harness/kiro.ts` (`buildExamineeAgentConfig`, `buildKiroLaunch`). This feature mirrors it; it never redefines it. The same `Examinee_Prompt` (`packages/runner/prompts/examinee-v1.md`) and the same seven-tool isolation stay intact. No ranked input, no MCP tool interface, no prompt and no task content changes.

### What this feature owns and what it borrows

| Borrowed (unchanged) | Used for |
|---|---|
| `packages/runner/src/harness/kiro.ts` | the verified examinee isolation this feature mirrors |
| `packages/runner/prompts/examinee-v1.md` | the identical examinee prompt text |
| `packages/mcp-server` (`bin.ts`, `server.ts`, `config.ts`, `task-resolve.ts`) | the `ghost_exam` stdio server; the operator-mode `list_tasks` registration; task-id resolution |
| `exam/v1/*.yaml`, `exam/v1.0.lock.json` | the validated task files and frozen hashes that bound the operator task list |
| `scripts/prepare-snapshots.ts` (`npm run exam:prepare`) | restoring the frozen snapshot cache so a fresh clone starts from the ranked moment |
| `@ghost-exam/exam` task loader | listing and loading tasks purely from `exam/v1` |

The `Disk_Builder` (per-task FAT12 builder) is unchanged and is documented as unchanged (R2.4).

## Architecture

```
.kiro/
  agents/
    examinee.json        # mirrors buildExamineeAgentConfig: 7 tools, ghost_exam only, fail-closed
    proctor.json         # separate guarded operator; operator ghost-exam tools, repo + build access
  settings/mcp.json      # workspace MCP: ghost_exam for the local operator (ghost-exam-practice kiro)
power/ghost-exam/
  plugin.json            # Power manifest ($schema, name/version/description/author/keywords)
  mcp.json               # ghost_exam stdio server; examinee sees only the seven Examinee_Tools
  dev.kiro/INSTRUCTIONS.md
  dev.kiro/steering/operating-dos.md
scripts/
  ghost-exam-practice    # installed local launcher on PATH (operator / assigned modes)
packages/mcp-server/src/
  session.ts             # fix: real list_tasks; no silent t1 / "unknown" default in operator mode
  server.ts              # already registers list_tasks only in operator mode (unchanged)
```

No new package. The agent configs and the Power are config + docs; the only code change is the operator task-list fix in `packages/mcp-server`.

## Components

### 1. Examinee agent (`.kiro/agents/examinee.json`) — R1

A static mirror of `buildExamineeAgentConfig`'s output, verified against it by a test rather than generated at runtime:

- `tools`: `["@ghost_exam"]` only — no built-in tool name.
- `mcpServers.ghost_exam`: the `ghost_exam` server launched by the installed Practice_Command (`ghost-exam-practice kiro --assigned`), on `PATH`, not a private absolute path, with no npx download and no env interpolation (see Portability).
- `permissions.rules`: `allow mcp ghost_exam/*`; `deny fs_read **`; `deny fs_write **`; `deny shell *` (fail closed).
- `resources: []`, `hooks: {}`, `prompt: ""` — no steering, no knowledge, no agent prompt; the examinee prompt arrives only through the chat input and the memo only through `start_exam`.
- Handles no credential; carries a comment pointer to `kiro.ts` as the source of truth.

Covers R1.1–R1.7, R5.1, R5.3.

### 2. Proctor agent (`.kiro/agents/proctor.json`) — R2

A separate config from the examinee:

- Holds the ghost-exam tools in **operator mode** (`ghost-exam-practice kiro`, without `--assigned`, so `list_tasks` is available) to explore the reference steps; it drives the exam as an operator, never as a locked ranked examinee. The examinee carries no proctor capability.
- Repository/build access is explicit and scoped: `fs_read`/`fs_write` and `shell` are granted only to the paths and commands the operator needs to build disks and run `npm run exam:prepare`, not `**`/`*`, with fail-closed deny rules after the scoped allows.
- Carries the workspace integrity guard hook (the same `scripts/hooks/guard.mjs` PreToolUse guard the builder config relies on), so publishing, non-local pushes, `.env` reads, writes under `runs/` and writes to frozen files are blocked during operator work.
- Exists so build and repository access never leaks into an attempt (R2.1–R2.3).

### 3. Workspace MCP config (`.kiro/settings/mcp.json`) — R3

Declares `ghost_exam` for local operator use by the installed Practice_Command (`ghost-exam-practice kiro`, operator mode). The wrapper mints a unique run id and an `External_Run_Dir` **outside the repository tree** on its own; the config carries no env interpolation and no npx download. It adds no task id (operator mode) and alters no ranked input or tool interface (R3.1–R3.3).

### 4. Local Ghost Exam Power (`power/ghost-exam/`) — R4

- `plugin.json`: the Power manifest with the Kiro plugin `$schema` (`.../plugin.schema.json`), `name`, `version`, `description`, `author` (`{ "name": "Ghost Exam contributors" }`) and `keywords` (`dos`, `legacy`, `terminal`, `exam`). The invented `mcp`/`steering`/`instructions` keys are dropped; Kiro discovers `mcp.json`, `dev.kiro/steering/` and `dev.kiro/INSTRUCTIONS.md` by convention.
- `mcp.json`: carries the standard MCP `$schema` (ending `mcp.schema.json`) and declares `ghost_exam` with `type: "stdio"` launched by the assigned Practice_Command (`ghost-exam-practice kiro --assigned`); the examinee sees only the seven `Examinee_Tools`. `list_tasks` is operator-only and is not an examinee tool.
- `dev.kiro/INSTRUCTIONS.md`: how an operator starts a local practice exam, reads the `start_exam` memo, and submits.
- `dev.kiro/steering/operating-dos.md`: the DOS-machine operating facts the operator needs (screen-only + keyboard, chunked typing), copied from the steering doc.
- Runs in an `External_Run_Dir` from a built checkout with `ghost-exam-practice` on `PATH`, handles no credential, and avoids secrets (no `.env`, no key env).
- README + BYO docs give the three-line install (clone+cd; `npm ci && npm run build && export PATH="$PWD/scripts:$PATH"`; `kiro-cli powers install "$PWD/power/ghost-exam"`) and a Claude Code connection procedure (`ghost-exam-practice claude-code --assigned`) (R4.5).

Covers R4.1–R4.5.

### 5. Operator task list/choice fix (`packages/mcp-server`) — release blocker

**Problem.** In operator mode `server.ts` registers `list_tasks`, but `session.ts invoke` returns `"list_tasks is not available in this mode"` for every mode, and `loadTaskFromConfig`/`createSession` silently default a missing task id to `t1` and name the trace folder `"unknown"`. So the default operator server can neither enumerate tasks nor honestly start a chosen one.

**Fix (minimal, operator-mode only; harness mode untouched).**

- **`list_tasks` returns real data in operator mode.** Enumerate `exam/v1` through the exam task loader, return each validated task's `id`, `title` and `limits`. Pure read of the already-validated task files; no new task content. In harness mode the tool stays unregistered.
- **Operator chooses the task.** A chosen task id flows through `start_exam` (operator mode) so the session builds that task's disk, restores that task's frozen snapshot, and writes the trace under that task's id. The examinee-facing shape of `start_exam` (memo + initial screen) is unchanged; only the operator path gains an explicit, validated selection instead of the silent `t1` default.
- **No silent default.** When operator mode starts without a resolvable task choice, the session errors with an actionable message naming `list_tasks`, rather than booting t1 and writing to `"unknown"`.
- **Validation only through `exam/v1`.** Task ids are validated by `task-resolve.ts` (`t` + digits, single-file match), so the list and the choice can only name real frozen task files.

Harness mode keeps its locked single-task behaviour (task id from `GHOST_EXAM_TASK`, seven tools, no `list_tasks`), so the ranked protocol is unchanged.

### 6. Frozen snapshot cache on a release build

`npm run build` runs `npm run exam:prepare`, which restores the frozen snapshot bytes from `exam/assets/snapshots` into the default local cache (`node_modules/.cache/ghost-exam/snapshots`, gitignored). A fresh clone's first operator `start_exam` restores the same ranked moment. This script is unchanged and documented here as the release prerequisite.

## Portability

Tracked files must carry **no private absolute path**. The examinee agent, the proctor agent, and the workspace/Power MCP configs reference the `ghost_exam` server by the installed Practice_Command `ghost-exam-practice`, resolved on `PATH` from a built checkout. There is no npx download of an unpublished package and no `${VAR}` env interpolation in any tracked config.

The Practice_Command (`scripts/ghost-exam-practice`) resolves the built MCP entry relative to its own location, sets the env contract (`GHOST_EXAM_EXAM_DIR`, `GHOST_EXAM_RUNS_DIR`, `GHOST_EXAM_CANDIDATE`, and a freshly minted `GHOST_EXAM_RUN_ID`) to an external practice directory on its own, and sets `GHOST_EXAM_TASK` only in assigned mode (`--assigned`, defaulting to `t1`). The runner's real ranked launch (`serverConfig.ts`) resolves `node --import <tsx loader> <bin.ts>` per attempt and is untouched; the tracked configs are a separate, portable launcher for local practice.

## Testing strategy

- **Config format (R5.1).** A test validates `plugin.json` (Kiro plugin `$schema`, `name`/`version`/`description`/`author`/`keywords`, no invented `mcp`/`steering`/`instructions` keys), the Power `mcp.json` (standard `$schema` ending `mcp.schema.json`, `type: "stdio"`, assigned Practice_Command), and both agent configs parse and match the expected shape; a test asserts `examinee.json` is structurally equivalent to `buildExamineeAgentConfig`'s output (seven tools via `@ghost_exam`, fail-closed permissions, empty resources/hooks/prompt) and launched by `ghost-exam-practice kiro --assigned`.
- **Practice command (R3, R4).** A test asserts the installed `scripts/ghost-exam-practice` admits only `kiro`/`claude-code`, rejects bad args with a usage message, sets assigned vs operator mode, and uses no npx and no env interpolation.
- **Isolation (R5.3, R1.2, R1.5).** A test asserts the examinee config lists no built-in tool and no second MCP server, and carries no resources/hooks/prompt, so the examinee sees only the `Examinee_Tools` and no repository file.
- **Operator task list/choice (release blocker).** A real acceptance test in operator mode: `list_tasks` returns the `exam/v1` tasks; starting a chosen task other than t1 (e.g. **t6**) builds that task's disk, restores that task's snapshot, and writes the trace under `t6`, not `t1`/`unknown`.
- **Harness unchanged.** A test asserts harness mode still omits `list_tasks`, exposes the seven tools, and serves the single locked task from `GHOST_EXAM_TASK`.
- **Real local start (R5.2).** A `@slow` test runs a real local `start_exam` in an isolated `External_Run_Dir` and asserts a memo returns and the trace lands outside tracked `runs/`.
- **No private paths.** A guard test asserts no tracked config under `.kiro/` or `power/` contains a machine-specific absolute path, an `npx` call or `${VAR}` env interpolation.

Property tests are not listed in the requirements for this feature, so none are added here; the seven-tool chunking and screen properties remain owned by their existing specs.

## Security and integrity

- No credential is handled or stored by any config, the Power, or the task-list fix (R4.4, Out-of-scope 1). The Power run never reads `.env` or key env vars.
- The examinee stays isolated to `@ghost_exam` with fail-closed deny rules; the proctor's repo/build grants are explicit and scoped, never inherited by the examinee (R2.2, R2.3).
- The `Examinee_Prompt` and the MCP tool interface are byte-for-byte unchanged; the operator fix touches only operator-mode behaviour, leaving the ranked protocol, prompts and task content intact (Out-of-scope 2).

## Out of scope

Credentials; any ranked-input/interface/run change; the public page narrative (site team). This phase authored this design only — no code edit, dependency install, additional phase or commit.
